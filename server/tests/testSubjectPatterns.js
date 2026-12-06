require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const assert = require('assert');
const http = require('http');
const mongoose = require('mongoose');
const app = require('../app');
const User = require('../models/User');
const Department = require('../models/Department');
const Subject = require('../models/Subject');
const Syllabus = require('../models/Syllabus');
const TeacherSubjectAssignment = require('../models/TeacherSubjectAssignment');
const Question = require('../models/Question');
const Notification = require('../models/Notification');
const PaperBatch = require('../models/PaperBatch');
const { normalizeText } = require('../services/similarityService');
const { setTestSendGridSender } = require('../config/mailer');

setTestSendGridSender(async () => ({
  accepted: true,
  provider: 'sendgrid',
  messageId: `mock-subjpat-${Date.now()}`,
  providerResponse: '202 Accepted (Mock Test)',
}));

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/automated_exam_paper_gen_subj_pat_test';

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
  console.log('--- Testing Department-Controlled Subject-Wise Paper Patterns ---');
  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.db.dropDatabase();

  const dept = await Department.create({ name: 'Computer Science', code: 'CS', isActive: true });
  const hash = await User.hashPassword('Pass@123');
  const deptUser = await User.create({
    name: 'CS Dept',
    email: 'cs@pat.edu',
    passwordHash: hash,
    role: 'department',
    departmentId: dept._id,
    approvalStatus: 'approved',
    accountStatus: 'active',
  });
  const t1 = await User.create({ name: 'Teacher 1', email: 't1@pat.edu', passwordHash: hash, role: 'teacher', departmentId: dept._id, approvalStatus: 'approved', accountStatus: 'active' });
  const t2 = await User.create({ name: 'Teacher 2', email: 't2@pat.edu', passwordHash: hash, role: 'teacher', departmentId: dept._id, approvalStatus: 'approved', accountStatus: 'active' });
  const t3 = await User.create({ name: 'Teacher 3', email: 't3@pat.edu', passwordHash: hash, role: 'teacher', departmentId: dept._id, approvalStatus: 'approved', accountStatus: 'active' });

  const dbms = await Subject.create({ name: 'DBMS', code: 'CS301', departmentId: dept._id, semester: 'Sem V', createdBy: deptUser._id });
  const java = await Subject.create({ name: 'Java', code: 'CS302', departmentId: dept._id, semester: 'Sem V', createdBy: deptUser._id });
  const python = await Subject.create({ name: 'Python', code: 'CS303', departmentId: dept._id, semester: 'Sem V', createdBy: deptUser._id });

  // T1 -> DBMS, Java | T2 -> Python | T3 -> DBMS
  await TeacherSubjectAssignment.create([
    { teacherId: t1._id, subjectId: dbms._id, departmentId: dept._id, assignedBy: deptUser._id },
    { teacherId: t1._id, subjectId: java._id, departmentId: dept._id, assignedBy: deptUser._id },
    { teacherId: t2._id, subjectId: python._id, departmentId: dept._id, assignedBy: deptUser._id },
    { teacherId: t3._id, subjectId: dbms._id, departmentId: dept._id, assignedBy: deptUser._id },
  ]);

  const sylDbms = await Syllabus.create({ departmentId: dept._id, subjectId: dbms._id, version: '1.0', title: 'DBMS Syl', createdBy: deptUser._id });
  const sylJava = await Syllabus.create({ departmentId: dept._id, subjectId: java._id, version: '1.0', title: 'Java Syl', createdBy: deptUser._id });

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    const deptToken = (await req('POST', '/auth/login', { body: { email: 'cs@pat.edu', password: 'Pass@123' } })).data.token;
    const t1Token = (await req('POST', '/auth/login', { body: { email: 't1@pat.edu', password: 'Pass@123' } })).data.token;
    const t2Token = (await req('POST', '/auth/login', { body: { email: 't2@pat.edu', password: 'Pass@123' } })).data.token;
    const t3Token = (await req('POST', '/auth/login', { body: { email: 't3@pat.edu', password: 'Pass@123' } })).data.token;

    // 1. Create DBMS pattern as DRAFT first (not published -> teachers should NOT see it!)
    const dbmsDraft = await req('POST', '/patterns', {
      token: deptToken,
      body: {
        name: 'DBMS 30M Pattern',
        subjectId: dbms._id,
        syllabusId: sylDbms._id,
        academicYear: '2025-26',
        semester: 'Sem V',
        examType: 'End Semester',
        durationMinutes: 90,
        totalMarks: 30,
        status: 'draft',
        isPublished: false,
        sections: [
          { sectionName: 'A', questionType: 'MCQ', numQuestions: 6, compulsoryCount: 6, marksPerQuestion: 1 },
          { sectionName: 'B', questionType: 'Short Answer', numQuestions: 4, compulsoryCount: 3, marksPerQuestion: 2 },
          { sectionName: 'C', questionType: 'Long Answer', numQuestions: 3, compulsoryCount: 2, marksPerQuestion: 3 },
          { sectionName: 'D', questionType: 'Descriptive', numQuestions: 5, compulsoryCount: 3, marksPerQuestion: 4 },
        ],
      },
    });
    assert.strictEqual(dbmsDraft.status, 201);
    const dbmsPatId = dbmsDraft.data.pattern._id;

    const t1Before = await req('GET', '/patterns/my-patterns', { token: t1Token });
    assert.strictEqual(t1Before.data.patterns.length, 0);
    console.log('[PASS] 1. Unpublished draft pattern hidden from teachers');

    // 2. Publish DBMS pattern -> Teacher 1 & Teacher 3 see it, Teacher 2 does NOT
    const pubRes = await req('PATCH', `/patterns/${dbmsPatId}/publish`, { token: deptToken });
    assert.strictEqual(pubRes.status, 200);

    // Create & publish Java pattern (different subject, different structure: 20M)
    const javaPat = await req('POST', '/patterns', {
      token: deptToken,
      body: {
        name: 'Java 20M Pattern',
        subjectId: java._id,
        syllabusId: sylJava._id,
        durationMinutes: 60,
        totalMarks: 20,
        isPublished: true,
        sections: [
          { sectionName: 'A', questionType: 'Short Answer', numQuestions: 5, compulsoryCount: 5, marksPerQuestion: 2 },
          { sectionName: 'B', questionType: 'Long Answer', numQuestions: 2, compulsoryCount: 2, marksPerQuestion: 5 },
        ],
      },
    });
    assert.strictEqual(javaPat.status, 201);

    const t1After = await req('GET', '/patterns/my-patterns', { token: t1Token });
    assert.strictEqual(t1After.data.patterns.length, 2); // DBMS & Java
    const t3After = await req('GET', '/patterns/my-patterns', { token: t3Token });
    assert.strictEqual(t3After.data.patterns.length, 1); // DBMS
    const t2After = await req('GET', '/patterns/my-patterns', { token: t2Token });
    assert.strictEqual(t2After.data.patterns.length, 0); // Python only

    // Unauthorized direct access check
    const t2Denied = await req('GET', `/patterns/${dbmsPatId}`, { token: t2Token });
    assert.strictEqual(t2Denied.status, 403);
    console.log('[PASS] 2. Multi-teacher & multi-subject visibility + unauthorized access blocked (403)');

    // 3. Seed approved questions for Java 20M (need 15 x 2m Short Answer, 6 x 5m Long Answer for 3 sets)
    for (let i = 1; i <= 15; i++) {
      await Question.create({
        questionCode: `JAVA-2M-${i}`,
        departmentId: dept._id,
        subjectId: java._id,
        syllabusId: sylJava._id,
        syllabusVersion: '1.0',
        unitNumber: (i % 3) + 1,
        topic: `Java Topic ${i}`,
        questionText: `Explain Java OOP feature ${i} with syntax.`,
        normalizedText: normalizeText(`Explain Java OOP feature ${i} with syntax.`),
        questionType: 'Short Answer',
        marks: 2,
        difficulty: 'Easy',
        bloomLevel: 'Understand',
        createdBy: t1._id,
        approvalStatus: 'Approved',
      });
    }
    for (let i = 1; i <= 6; i++) {
      await Question.create({
        questionCode: `JAVA-5M-${i}`,
        departmentId: dept._id,
        subjectId: java._id,
        syllabusId: sylJava._id,
        syllabusVersion: '1.0',
        unitNumber: (i % 3) + 1,
        topic: `Java Adv ${i}`,
        questionText: `Write a Java program demonstrating concept ${i}.`,
        normalizedText: normalizeText(`Write a Java program demonstrating concept ${i}.`),
        questionType: 'Long Answer',
        marks: 5,
        difficulty: 'Medium',
        bloomLevel: 'Apply',
        createdBy: t1._id,
        approvalStatus: 'Approved',
      });
    }

    // Teacher 1 generates 3 sets using Java pattern (version 1)
    const genRes = await req('POST', '/papers/generate', {
      token: t1Token,
      body: { subjectId: java._id, syllabusId: sylJava._id, patternId: javaPat.data.pattern._id, numSets: 3 },
    });
    assert.strictEqual(genRes.status, 201);
    const batchId = genRes.data.batch._id;
    assert.strictEqual(genRes.data.batch.patternVersionNumber, 1);
    console.log('[PASS] 3. Teacher generated 3 sets using published pattern (v1 snapshot saved)');

    // 4. Department updates Java pattern -> creates v2.0, notifies T1, preserves old PaperBatch v1 snapshot!
    const updRes = await req('PUT', `/patterns/${javaPat.data.pattern._id}`, {
      token: deptToken,
      body: {
        name: 'Java 20M Pattern',
        subjectId: java._id,
        syllabusId: sylJava._id,
        durationMinutes: 75,
        totalMarks: 20,
        sections: [
          { sectionName: 'A', questionType: 'Short Answer', numQuestions: 5, compulsoryCount: 5, marksPerQuestion: 2 },
          { sectionName: 'B', questionType: 'Long Answer', numQuestions: 2, compulsoryCount: 2, marksPerQuestion: 5 },
        ],
      },
    });
    assert.strictEqual(updRes.status, 200);
    assert.strictEqual(updRes.data.pattern.versionNumber, 2);

    const versRes = await req('GET', `/patterns/${javaPat.data.pattern._id}/versions`, { token: deptToken });
    assert.strictEqual(versRes.data.versions.length, 2);

    const oldBatch = await PaperBatch.findById(batchId).lean();
    assert.strictEqual(oldBatch.patternVersionNumber, 1);
    assert.strictEqual(oldBatch.patternSnapshot.durationMinutes, 60);

    const t1Notifs = await Notification.countDocuments({ recipientId: t1._id, type: 'pattern_updated' });
    assert.ok(t1Notifs >= 1);
    console.log('[PASS] 4. Pattern update created v2.0, notified teacher, and preserved old generated paper snapshot');

    // 5. Deactivate pattern -> hidden from teacher and blocked from generation
    const deactRes = await req('PATCH', `/patterns/${javaPat.data.pattern._id}/toggle-active`, { token: deptToken });
    assert.strictEqual(deactRes.status, 200);
    assert.strictEqual(deactRes.data.pattern.isActive, false);

    const blockedGen = await req('POST', '/papers/generate', {
      token: t1Token,
      body: { subjectId: java._id, syllabusId: sylJava._id, patternId: javaPat.data.pattern._id, numSets: 3 },
    });
    assert.strictEqual(blockedGen.status, 404);
    console.log('[PASS] 5. Deactivated pattern cannot be used for generation');

    console.log('\nALL SUBJECT-WISE PAPER PATTERN TESTS PASSED!');
  } finally {
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
    server.close();
  }
};

run().catch((err) => {
  console.error('SUBJECT PATTERN TEST FAILED:', err);
  process.exit(1);
});
