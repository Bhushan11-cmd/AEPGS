require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const assert = require('assert');
const http = require('http');
const mongoose = require('mongoose');
const app = require('../app');
const Question = require('../models/Question');
const PaperBatch = require('../models/PaperBatch');
const PaperSet = require('../models/PaperSet');

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Demo@123456';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@examgen.edu';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@123456';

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
  console.log('--- Testing All 3 Roles & Permissions Against Seeded Demo Data ---');
  await mongoose.connect(process.env.MONGO_URI);

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    // 1. Admin Role & Permissions
    const adminLogin = await req('POST', '/auth/login', {
      body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD, expectedRole: 'admin' },
    });
    assert.strictEqual(adminLogin.status, 200);
    const adminToken = adminLogin.data.token;

    const adminStats = await req('GET', '/admin/dashboard', { token: adminToken });
    assert.strictEqual(adminStats.status, 200);
    assert.ok(adminStats.data.stats.totalDepartments >= 1);
    assert.ok(adminStats.data.stats.totalTeachers >= 5);
    assert.ok(adminStats.data.stats.totalSubjects >= 5);

    // Admin cannot access Department-only route
    const adminDenied = await req('GET', '/department/dashboard', { token: adminToken });
    assert.strictEqual(adminDenied.status, 403);
    console.log('[PASS] 1. Admin login, dashboard stats & role isolation verified');

    // 2. Pending Teacher Blocked
    const pendingLogin = await req('POST', '/auth/login', {
      body: { email: 'pending.teacher@examgen.edu', password: DEMO_PASSWORD, expectedRole: 'teacher' },
    });
    assert.strictEqual(pendingLogin.status, 403);
    console.log('[PASS] 2. Pending teacher login blocked (403)');

    // 3. Approved Teacher 1 & Subject Isolation
    const t1Login = await req('POST', '/auth/login', {
      body: { email: 'teacher1@examgen.edu', password: DEMO_PASSWORD, expectedRole: 'teacher' },
    });
    assert.strictEqual(t1Login.status, 200);
    const t1Token = t1Login.data.token;

    const t1Subjects = await req('GET', '/teacher/subjects', { token: t1Token });
    assert.strictEqual(t1Subjects.status, 200);
    const t1Names = t1Subjects.data.subjects.map((s) => s.name).sort();
    assert.deepStrictEqual(t1Names, ['DBMS', 'Java']);

    // Teacher 1 cannot access Admin or Department routes
    const t1DeniedAdmin = await req('GET', '/admin/dashboard', { token: t1Token });
    assert.strictEqual(t1DeniedAdmin.status, 403);
    const t1DeniedDept = await req('GET', '/department/dashboard', { token: t1Token });
    assert.strictEqual(t1DeniedDept.status, 403);

    // Verify Teacher 2, Teacher 3, Teacher 4 subject assignments
    const t2Login = await req('POST', '/auth/login', { body: { email: 'teacher2@examgen.edu', password: DEMO_PASSWORD, expectedRole: 'teacher' } });
    const t2Subjects = await req('GET', '/teacher/subjects', { token: t2Login.data.token });
    assert.deepStrictEqual(t2Subjects.data.subjects.map((s) => s.name).sort(), ['Data Structures', 'Python']);

    const t3Login = await req('POST', '/auth/login', { body: { email: 'teacher3@examgen.edu', password: DEMO_PASSWORD, expectedRole: 'teacher' } });
    const t3Subjects = await req('GET', '/teacher/subjects', { token: t3Login.data.token });
    assert.deepStrictEqual(t3Subjects.data.subjects.map((s) => s.name).sort(), ['Computer Networks', 'DBMS']);

    const t4Login = await req('POST', '/auth/login', { body: { email: 'teacher4@examgen.edu', password: DEMO_PASSWORD, expectedRole: 'teacher' } });
    const t4Subjects = await req('GET', '/teacher/subjects', { token: t4Login.data.token });
    assert.deepStrictEqual(t4Subjects.data.subjects.map((s) => s.name).sort(), ['Java', 'Python']);
    console.log('[PASS] 3. All 4 approved teachers have exact subject assignments & role boundaries');

    // 4. Unapproved (Pending) Questions Cannot Generate Papers
    const dbmsSubj = t1Subjects.data.subjects.find((s) => s.name === 'DBMS');
    const syllabiRes = await req('GET', `/syllabi?subjectId=${dbmsSubj._id}`, { token: t1Token });
    const patternsRes = await req('GET', `/patterns?subjectId=${dbmsSubj._id}`, { token: t1Token });
    const syllabusId = syllabiRes.data.syllabi[0]._id;
    const patternId = patternsRes.data.patterns[0]._id;

    // Ensure DBMS questions are Pending right now
    const pendingBefore = await Question.countDocuments({ subjectId: dbmsSubj._id, approvalStatus: 'Pending' });
    assert.ok(pendingBefore >= 39, `Expected >= 39 Pending DBMS questions, got ${pendingBefore}`);

    const blockedGen = await req('POST', '/papers/generate', {
      token: t1Token,
      body: { subjectId: dbmsSubj._id, syllabusId, patternId, language: 'English', numSets: 3 },
    });
    assert.strictEqual(blockedGen.status, 400);
    console.log('[PASS] 4. Pending DBMS questions cannot be used for paper generation (400)');

    // 5. Department Role Reviews & Approves Pending Questions, then Teacher 1 Generates 3 Sets
    const deptLogin = await req('POST', '/auth/login', {
      body: { email: 'cs.dept@examgen.edu', password: DEMO_PASSWORD, expectedRole: 'department' },
    });
    assert.strictEqual(deptLogin.status, 200);
    const deptToken = deptLogin.data.token;

    const deptQuestions = await req('GET', `/questions?subjectId=${dbmsSubj._id}&approvalStatus=Pending`, { token: deptToken });
    const pendingIds = deptQuestions.data.questions.map((q) => q._id);
    assert.ok(pendingIds.length >= 39);

    const bulkApp = await req('POST', '/questions/bulk-review', {
      token: deptToken,
      body: { questionIds: pendingIds, approvalStatus: 'Approved' },
    });
    assert.strictEqual(bulkApp.status, 200);

    // Now Teacher 1 generates 3 distinct sets (60 Marks)
    const genRes = await req('POST', '/papers/generate', {
      token: t1Token,
      body: {
        title: 'Demo DBMS End-Semester Exam',
        subjectId: dbmsSubj._id,
        syllabusId,
        patternId,
        language: 'English',
        numSets: 3,
      },
    });
    assert.strictEqual(genRes.status, 201);
    assert.strictEqual(genRes.data.sets.length, 3);
    assert.strictEqual(genRes.data.validation.allValid, true);
    console.log('[PASS] 5. Department approved questions -> Teacher generated 3 validated 60-mark sets');

    // Restore demo questions back to Pending and clean up the test-generated PaperBatch/PaperSets
    // so the seeded demo database remains in its clean initial Pending state!
    await PaperSet.deleteMany({ batchId: genRes.data.batch._id });
    await PaperBatch.deleteOne({ _id: genRes.data.batch._id });
    await Question.updateMany({ _id: { $in: pendingIds } }, { approvalStatus: 'Pending' });

    console.log('\nALL DEMO ROLE & PERMISSION TESTS PASSED! (Demo DB restored to clean Pending state)');
  } finally {
    await mongoose.disconnect();
    server.close();
  }
};

run().catch((err) => {
  console.error('DEMO TEST FAILED:', err);
  process.exit(1);
});
