require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const app = require('../app');
const User = require('../models/User');
const SystemSetting = require('../models/SystemSetting');
const { setTestSendGridSender } = require('../config/mailer');

setTestSendGridSender(async () => ({
  accepted: true,
  provider: 'sendgrid',
  messageId: `mock-e2e-${Date.now()}`,
  providerResponse: '202 Accepted (Mock Test)',
}));

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/automated_exam_paper_gen_test';

let server;
let baseUrl;

const request = async (method, urlPath, { token = null, body = null } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
};

const run = async () => {
  console.log('--- Starting Automated Exam Paper Generation System E2E Tests ---');
  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.db.dropDatabase();

  // Seed Admin
  const adminHash = await User.hashPassword('Admin@123456');
  const admin = await User.create({
    name: 'System Admin',
    email: 'admin@examgen.edu',
    passwordHash: adminHash,
    role: 'admin',
    approvalStatus: 'approved',
    accountStatus: 'active',
  });
  await SystemSetting.create({ key: 'global', updatedBy: admin._id });

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    // 1. Admin Login
    const adminLogin = await request('POST', '/auth/login', {
      body: { email: 'admin@examgen.edu', password: 'Admin@123456', expectedRole: 'admin' },
    });
    assert.strictEqual(adminLogin.status, 200);
    const adminToken = adminLogin.data.token;
    console.log('[PASS] 1. Admin login');

    // 2. Admin creates 2 Departments
    const dept1Res = await request('POST', '/admin/departments', {
      token: adminToken,
      body: {
        name: 'Computer Science',
        code: 'CS',
        headName: 'Dr. Patil',
        accountEmail: 'cs@examgen.edu',
        accountPassword: 'Dept@123456',
      },
    });
    assert.strictEqual(dept1Res.status, 201);
    const csDeptId = dept1Res.data.department._id;

    const dept2Res = await request('POST', '/admin/departments', {
      token: adminToken,
      body: {
        name: 'Information Technology',
        code: 'IT',
        accountEmail: 'it@examgen.edu',
        accountPassword: 'Dept@123456',
      },
    });
    assert.strictEqual(dept2Res.status, 201);
    console.log('[PASS] 2. Admin creates multiple departments');

    // 3. Department Login
    const deptLogin = await request('POST', '/auth/login', {
      body: { email: 'cs@examgen.edu', password: 'Dept@123456', expectedRole: 'department' },
    });
    assert.strictEqual(deptLogin.status, 200);
    const deptToken = deptLogin.data.token;
    console.log('[PASS] 3. Department login');

    // 4. Teacher 1 self-registers & blocked while pending
    const regRes = await request('POST', '/auth/register-teacher', {
      body: {
        name: 'Prof. Anita',
        email: 'anita@examgen.edu',
        password: 'Teacher@123',
        departmentId: csDeptId,
      },
    });
    assert.strictEqual(regRes.status, 201);

    const pendingLogin = await request('POST', '/auth/login', {
      body: { email: 'anita@examgen.edu', password: 'Teacher@123', expectedRole: 'teacher' },
    });
    assert.strictEqual(pendingLogin.status, 403);

    // Department approves Teacher 1
    const approvals = await request('GET', '/department/teacher-approvals', { token: deptToken });
    assert.strictEqual(approvals.data.approvals.length, 1);
    const approveRes = await request('PATCH', `/department/teacher-approvals/${approvals.data.approvals[0]._id}`, {
      token: deptToken,
      body: { status: 'approved', remarks: 'Welcome' },
    });
    assert.strictEqual(approveRes.status, 200);

    // Department creates Teacher 2 directly
    const t2Create = await request('POST', '/department/teachers', {
      token: deptToken,
      body: { name: 'Prof. Rahul', email: 'rahul@examgen.edu', password: 'Teacher@123' },
    });
    assert.strictEqual(t2Create.status, 201);
    console.log('[PASS] 4. Teacher registration, approval gating, and direct creation');

    // 5. Department creates Subject & assigns both Teacher 1 and Teacher 2 (M:N)
    const subRes = await request('POST', '/department/subjects', {
      token: deptToken,
      body: { name: 'Database Management Systems', code: 'CS301', semester: 'Sem V', credits: 4 },
    });
    assert.strictEqual(subRes.status, 201);
    const subjectId = subRes.data.subject._id;

    const t1Login = await request('POST', '/auth/login', {
      body: { email: 'anita@examgen.edu', password: 'Teacher@123', expectedRole: 'teacher' },
    });
    assert.strictEqual(t1Login.status, 200);
    const t1Token = t1Login.data.token;
    const t1Id = t1Login.data.user.id;

    const t2Login = await request('POST', '/auth/login', {
      body: { email: 'rahul@examgen.edu', password: 'Teacher@123', expectedRole: 'teacher' },
    });
    assert.strictEqual(t2Login.status, 200);
    const t2Token = t2Login.data.token;
    const t2Id = t2Login.data.user.id;

    await request('POST', '/department/assignments', { token: deptToken, body: { teacherId: t1Id, subjectId } });
    await request('POST', '/department/assignments', { token: deptToken, body: { teacherId: t2Id, subjectId } });
    console.log('[PASS] 5. Subject creation & multiple-teacher assignment');

    // 6. Syllabus & Paper Pattern (30 Marks: Sec A 3x2m=6, Sec B 2x5m=10, Sec C 2x7m=14 => 30m)
    const sylRes = await request('POST', '/syllabi', {
      token: deptToken,
      body: {
        subjectId,
        version: '1.0',
        title: 'DBMS 2026',
        units: [
          { unitNumber: 1, title: 'ER Model', topics: [{ topicNumber: '1.1', title: 'ER Diagrams' }] },
          { unitNumber: 2, title: 'SQL & Normalization', topics: [{ topicNumber: '2.1', title: 'BCNF' }] },
          { unitNumber: 3, title: 'Transactions', topics: [{ topicNumber: '3.1', title: 'ACID' }] },
        ],
      },
    });
    assert.strictEqual(sylRes.status, 201);
    const syllabusId = sylRes.data.syllabus._id;

    const patRes = await request('POST', '/patterns', {
      token: deptToken,
      body: {
        name: 'BCS 30M Pattern',
        subjectId,
        syllabusId,
        durationMinutes: 90,
        totalMarks: 30,
        preventRepeatAcrossSets: true,
        status: 'approved',
        sections: [
          { sectionName: 'A', title: 'Section A', questionType: 'Short Answer', numQuestions: 3, compulsoryCount: 3, marksPerQuestion: 2 },
          { sectionName: 'B', title: 'Section B', questionType: 'Short Answer', numQuestions: 2, compulsoryCount: 2, marksPerQuestion: 5 },
          { sectionName: 'C', title: 'Section C', questionType: 'Long Answer', numQuestions: 2, compulsoryCount: 2, marksPerQuestion: 7 },
        ],
      },
    });
    assert.strictEqual(patRes.status, 201);
    const patternId = patRes.data.pattern._id;
    console.log('[PASS] 6. Syllabus & Paper Pattern validation');

    // 6b. Question Bank Template create & guarded delete (department isolation + teacher RBAC)
    const tplCreateRes = await request('POST', '/templates', {
      token: deptToken,
      body: { name: 'Temp Delete Template', version: '1.0', subjectId, allowedMarks: [2, 5] },
    });
    assert.strictEqual(tplCreateRes.status, 201);
    const tempTplId = tplCreateRes.data.template._id;

    const teacherDelTpl = await request('DELETE', `/templates/${tempTplId}`, { token: t1Token });
    assert.strictEqual(teacherDelTpl.status, 403);

    const itDeptLogin = await request('POST', '/auth/login', {
      body: { email: 'it@examgen.edu', password: 'Dept@123456', expectedRole: 'department' },
    });
    const crossDeptDelTpl = await request('DELETE', `/templates/${tempTplId}`, { token: itDeptLogin.data.token });
    assert.strictEqual(crossDeptDelTpl.status, 404);

    const delTplRes = await request('DELETE', `/templates/${tempTplId}`, { token: deptToken });
    assert.strictEqual(delTplRes.status, 200);
    const missingDelTpl = await request('DELETE', `/templates/${tempTplId}`, { token: deptToken });
    assert.strictEqual(missingDelTpl.status, 404);
    console.log('[PASS] 6b. Question Bank Template guarded delete & RBAC verified');

    // 7. Insufficient question bank check
    const failGen = await request('POST', '/papers/generate', {
      token: t1Token,
      body: { subjectId, syllabusId, patternId, language: 'English', numSets: 3 },
    });
    assert.strictEqual(failGen.status, 400);
    console.log('[PASS] 7. Insufficient question bank safely blocks invalid generation');

    // 8. Teacher 1 & Teacher 2 add questions + Similarity detection check
    const createdIds = [];
    // Need for 3 sets without repeats:
    // Sec A (Short Answer, 2m): 3 * 3 = 9
    // Sec B (Short Answer, 5m): 2 * 3 = 6
    // Sec C (Long Answer, 7m): 2 * 3 = 6
    const topics2m = [
      'Data Independence', 'Weak Entity Sets', 'DBMS File System', 'Relational Algebra', 'Primary Keys',
      'SQL Commands', 'Referential Integrity', 'Functional Dependency', 'Second Normal Form', 'ACID Properties',
    ];
    for (let i = 1; i <= 10; i++) {
      const token = i <= 5 ? t1Token : t2Token;
      const qRes = await request('POST', '/questions', {
        token,
        body: {
          subjectId,
          syllabusId,
          syllabusVersion: '1.0',
          unitNumber: (i % 3) + 1,
          topic: topics2m[i - 1],
          questionText: `Define ${topics2m[i - 1]} and explain its significance in relational database systems.`,
          questionType: 'Short Answer',
          marks: 2,
          difficulty: 'Easy',
          bloomLevel: 'Remember',
        },
      });
      assert.strictEqual(qRes.status, 201);
      createdIds.push(qRes.data.question._id);
    }

    const topics5m = [
      'Three Schema Architecture', 'Extended ER Modeling', 'Outer Joins', 'Group By Having',
      'Database Views', 'Lossless Decomposition', 'Conflict Serializability',
    ];
    for (let i = 1; i <= 7; i++) {
      const token = i <= 4 ? t1Token : t2Token;
      const qRes = await request('POST', '/questions', {
        token,
        body: {
          subjectId,
          syllabusId,
          syllabusVersion: '1.0',
          unitNumber: (i % 3) + 1,
          topic: topics5m[i - 1],
          questionText: `Illustrate ${topics5m[i - 1]} with a neat example and practical use case.`,
          questionType: 'Short Answer',
          marks: 5,
          difficulty: 'Medium',
          bloomLevel: 'Understand',
        },
      });
      assert.strictEqual(qRes.status, 201);
      createdIds.push(qRes.data.question._id);
    }

    const topics10m = [
      'Enterprise ER Diagram', 'Nested SQL Queries', 'BCNF Normalization', 'Canonical Cover',
      'Timestamp Ordering', 'Deadlock Wait Die', 'ARIES Recovery Algorithm',
    ];
    for (let i = 1; i <= 7; i++) {
      const token = i <= 4 ? t1Token : t2Token;
      const qRes = await request('POST', '/questions', {
        token,
        body: {
          subjectId,
          syllabusId,
          syllabusVersion: '1.0',
          unitNumber: (i % 3) + 1,
          topic: topics10m[i - 1],
          questionText: `Analyze ${topics10m[i - 1]} in detail with step by step formal derivation.`,
          questionType: 'Long Answer',
          marks: 7,
          difficulty: 'Hard',
          bloomLevel: 'Analyze',
        },
      });
      assert.strictEqual(qRes.status, 201);
      createdIds.push(qRes.data.question._id);
    }

    // Department bulk-approves all 24 questions from both teachers
    const bulkApp = await request('POST', '/questions/bulk-review', {
      token: deptToken,
      body: { questionIds: createdIds, approvalStatus: 'Approved' },
    });
    assert.strictEqual(bulkApp.status, 200);
    console.log('[PASS] 8. Multi-teacher question submission & Department approval');

    // 9. Generate 3 distinct sets (Set A, Set B, Set C)
    const genRes = await request('POST', '/papers/generate', {
      token: t1Token,
      body: {
        title: 'BCS End Semester DBMS Exam',
        subjectId,
        syllabusId,
        patternId,
        language: 'English',
        numSets: 3,
      },
    });
    assert.strictEqual(genRes.status, 201);
    assert.strictEqual(genRes.data.sets.length, 3);
    assert.strictEqual(genRes.data.validation.allValid, true);
    const batchId = genRes.data.batch._id;

    // Verify PDFs exist on disk
    for (const s of genRes.data.sets) {
      assert.ok(s.pdfPath && fs.existsSync(s.pdfPath), `PDF missing for ${s.setName}`);
    }
    console.log('[PASS] 9. Automated 3-set paper generation, strict validation & PDF generation');

    // 10. Submit batch & Department approval
    const subBatch = await request('POST', `/papers/${batchId}/submit`, { token: t1Token });
    assert.strictEqual(subBatch.status, 200);

    const appBatch = await request('PATCH', `/papers/${batchId}/review`, {
      token: deptToken,
      body: { status: 'Approved', revisionComments: 'All 3 sets verified.' },
    });
    assert.strictEqual(appBatch.status, 200);
    assert.strictEqual(appBatch.data.batch.status, 'Approved');
    console.log('[PASS] 10. Paper submission, Department approval & final versioned PDFs');

    // 10b. Clear Question Bank endpoints for Teacher and Department (preserving paper-used/approved)
    const extraPendingRes = await request('POST', '/questions', {
      token: t1Token,
      body: {
        subjectId,
        syllabusId,
        syllabusVersion: '1.0',
        unitNumber: 1,
        topic: 'Temporary Pending Question',
        questionText: 'Temporary pending question added to test teacher clear question bank.',
        questionType: 'Short Answer',
        marks: 2,
        difficulty: 'Easy',
        bloomLevel: 'Remember',
      },
    });
    assert.strictEqual(extraPendingRes.status, 201);

    const teacherClearRes = await request('POST', '/questions/clear', {
      token: t1Token,
      body: { subjectId },
    });
    assert.strictEqual(teacherClearRes.status, 200);
    assert.strictEqual(teacherClearRes.data.deletedCount, 1);
    assert.ok(teacherClearRes.data.skippedCount > 0);

    const deptClearRes = await request('POST', '/questions/clear', {
      token: deptToken,
      body: { subjectId },
    });
    assert.strictEqual(deptClearRes.status, 200);
    assert.strictEqual(deptClearRes.data.deletedCount, 3);
    assert.strictEqual(deptClearRes.data.skippedCount, 21);
    console.log('[PASS] 10b. Clear Question Bank verified for Teacher and Department roles');

    console.log('\nALL 10 E2E ACCEPTANCE TESTS PASSED SUCCESSFULLY!');
  } finally {
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
    server.close();
  }
};

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
