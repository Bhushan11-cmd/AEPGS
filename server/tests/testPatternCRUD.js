require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const assert = require('assert');
const http = require('http');
const mongoose = require('mongoose');
const app = require('../app');
const User = require('../models/User');
const Department = require('../models/Department');
const Subject = require('../models/Subject');
const Syllabus = require('../models/Syllabus');
const PaperPattern = require('../models/PaperPattern');
const PaperBatch = require('../models/PaperBatch');
const { setTestSendGridSender } = require('../config/mailer');

setTestSendGridSender(async () => ({
  accepted: true,
  provider: 'sendgrid',
  messageId: `mock-pat-${Date.now()}`,
  providerResponse: '202 Accepted (Mock Test)',
}));

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/automated_exam_paper_gen_pattern_test';

let server;
let baseUrl;

const req = async (method, urlPath, { token = null, body = null } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
};

const run = async () => {
  console.log('--- Testing Complete Edit, Update, Duplicate & Delete for Paper Patterns ---');
  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.db.dropDatabase();

  const dept = await Department.create({ name: 'Computer Science', code: 'CS', isActive: true });
  const deptHash = await User.hashPassword('Dept@123456');
  const deptUser = await User.create({
    name: 'CS Dept',
    email: 'cs@test.edu',
    passwordHash: deptHash,
    role: 'department',
    departmentId: dept._id,
    approvalStatus: 'approved',
    accountStatus: 'active',
  });
  const subj = await Subject.create({ name: 'DBMS', code: 'CS301', departmentId: dept._id, createdBy: deptUser._id });
  const syl = await Syllabus.create({
    departmentId: dept._id,
    subjectId: subj._id,
    version: '1.0',
    title: 'DBMS v1.0',
    createdBy: deptUser._id,
  });

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    const login = await req('POST', '/auth/login', {
      body: { email: 'cs@test.edu', password: 'Dept@123456', expectedRole: 'department' },
    });
    const token = login.data.token;

    // 1. Create initial pattern (60 Marks)
    const createRes = await req('POST', '/patterns', {
      token,
      body: {
        name: 'DBMS Mid-Term',
        subjectId: subj._id,
        syllabusId: syl._id,
        durationMinutes: 120,
        totalMarks: 60,
        status: 'approved',
        sections: [
          { sectionName: 'A', questionType: 'Short Answer', selectionType: 'Compulsory', numQuestions: 5, compulsoryCount: 5, marksPerQuestion: 2 },
          { sectionName: 'B', questionType: 'Short Answer', selectionType: 'Optional', numQuestions: 5, compulsoryCount: 3, marksPerQuestion: 5, instructions: 'Attempt any 3 out of 5' },
          { sectionName: 'C', questionType: 'Long Answer', selectionType: 'Compulsory', numQuestions: 3, compulsoryCount: 3, marksPerQuestion: 10 },
        ],
      },
    });
    // 5*2 + 3*5 + 3*10 = 10 + 15 + 30 = 55 != 60 -> must fail validation!
    assert.strictEqual(createRes.status, 400);

    // Fix totalMarks to 55
    const createOk = await req('POST', '/patterns', {
      token,
      body: {
        name: 'DBMS Mid-Term',
        subjectId: subj._id,
        syllabusId: syl._id,
        durationMinutes: 120,
        totalMarks: 55,
        status: 'approved',
        sections: [
          { sectionName: 'A', questionType: 'Short Answer', selectionType: 'Compulsory', numQuestions: 5, compulsoryCount: 5, marksPerQuestion: 2 },
          { sectionName: 'B', questionType: 'Short Answer', selectionType: 'Optional', numQuestions: 5, compulsoryCount: 3, marksPerQuestion: 5, instructions: 'Attempt any 3 out of 5' },
          { sectionName: 'C', questionType: 'Long Answer', selectionType: 'Compulsory', numQuestions: 3, compulsoryCount: 3, marksPerQuestion: 10 },
        ],
      },
    });
    assert.strictEqual(createOk.status, 201);
    const patternId = createOk.data.pattern._id;
    console.log('[PASS] 1. Dynamic marks validation uses Attempted Qs * Marks (5*2 + 3*5 + 3*10 = 55)');

    // 2. Fetch pattern by ID & Edit: rename, change duration, reorder sections, change Attempt 3/5 -> 4/6, add internal choice, add section D (Total = 40 + 20 + 10 + 10 = 80? Let's compute: Sec B 4*5=20, Sec A 5*2=10, Sec C 3*10=30, Sec D 1*10=10 => 70)
    const fetchOne = await req('GET', `/patterns/${patternId}`, { token });
    assert.strictEqual(fetchOne.status, 200);

    const updateRes = await req('PUT', `/patterns/${patternId}`, {
      token,
      body: {
        name: 'DBMS End-Term Updated',
        subjectId: subj._id,
        syllabusId: syl._id,
        durationMinutes: 180,
        totalMarks: 70,
        status: 'approved',
        sections: [
          { sectionName: 'B', questionType: 'Short Answer', selectionType: 'Optional', numQuestions: 6, compulsoryCount: 4, marksPerQuestion: 5, instructions: 'Attempt any 4 out of 6', internalChoices: 'Q1 OR Q2' },
          { sectionName: 'A', questionType: 'Short Answer', selectionType: 'Compulsory', numQuestions: 5, compulsoryCount: 5, marksPerQuestion: 2 },
          { sectionName: 'C', questionType: 'Long Answer', selectionType: 'Internal Choice', numQuestions: 4, compulsoryCount: 3, marksPerQuestion: 10, internalChoices: 'Attempt any 3' },
          { sectionName: 'D', questionType: 'Numerical', selectionType: 'Compulsory', numQuestions: 1, compulsoryCount: 1, marksPerQuestion: 10 },
        ],
      },
    });
    assert.strictEqual(updateRes.status, 200);
    assert.strictEqual(updateRes.data.pattern._id, patternId); // Same ID preserved!
    assert.strictEqual(updateRes.data.pattern.sections.length, 4);
    assert.strictEqual(updateRes.data.pattern.sections[0].sectionName, 'B');
    assert.strictEqual(updateRes.data.pattern.sections[0].compulsoryCount, 4);
    assert.strictEqual(updateRes.data.pattern.sections[0].numQuestions, 6);
    assert.strictEqual(updateRes.data.pattern.sections[0].totalSectionMarks, 20);
    assert.strictEqual(updateRes.data.pattern.sections[0].internalChoices, 'Q1 OR Q2');
    console.log('[PASS] 2. Edit/Update preserves ID, reorders sections, updates optional 4/6 & internal choices');

    // 3. Duplicate Pattern (rejects same name with 409, accepts unique name)
    const dupFail = await req('POST', '/patterns', {
      token,
      body: {
        name: 'DBMS End-Term Updated',
        subjectId: subj._id,
        syllabusId: syl._id,
        durationMinutes: 180,
        totalMarks: 70,
        sections: updateRes.data.pattern.sections,
      },
    });
    assert.strictEqual(dupFail.status, 409);

    const dupOk = await req('POST', '/patterns', {
      token,
      body: {
        name: 'DBMS End-Term Updated (Copy)',
        subjectId: subj._id,
        syllabusId: syl._id,
        durationMinutes: 180,
        totalMarks: 70,
        sections: updateRes.data.pattern.sections,
      },
    });
    assert.strictEqual(dupOk.status, 201);
    const dupId = dupOk.data.pattern._id;
    assert.notStrictEqual(dupId, patternId);
    console.log('[PASS] 3. Duplicate requires unique name and creates independent record');

    // 4. Delete unused duplicate -> permanently deleted
    const delUnused = await req('DELETE', `/patterns/${dupId}`, { token });
    assert.strictEqual(delUnused.status, 200);
    assert.strictEqual(delUnused.data.archived, false);
    const checkGone = await PaperPattern.findById(dupId);
    assert.strictEqual(checkGone, null);
    console.log('[PASS] 4. Unused pattern deleted permanently');

    // 5. Delete pattern referenced by a generated PaperBatch -> safely archived, paper preserved
    const batch = await PaperBatch.create({
      batchCode: 'CS301-REF1',
      title: 'Existing Exam',
      departmentId: dept._id,
      subjectId: subj._id,
      syllabusId: syl._id,
      syllabusVersion: '1.0',
      patternId,
      generatedBy: deptUser._id,
    });

    const delUsed = await req('DELETE', `/patterns/${patternId}`, { token });
    assert.strictEqual(delUsed.status, 200);
    assert.strictEqual(delUsed.data.archived, true);

    const checkArchived = await PaperPattern.findById(patternId);
    assert.strictEqual(checkArchived.status, 'archived');
    const checkBatch = await PaperBatch.findById(batch._id);
    assert.ok(checkBatch);
    console.log('[PASS] 5. Referenced pattern safely archived on delete; generated paper preserved');

    console.log('\nALL PATTERN EDIT, DUPLICATE & DELETE TESTS PASSED!');
  } finally {
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
    server.close();
  }
};

run().catch((err) => {
  console.error('PATTERN TEST FAILED:', err);
  process.exit(1);
});
