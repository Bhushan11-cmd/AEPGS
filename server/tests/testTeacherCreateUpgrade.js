require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const assert = require('assert');
const http = require('http');
const mongoose = require('mongoose');
const app = require('../app');
const User = require('../models/User');
const Department = require('../models/Department');
const Subject = require('../models/Subject');
const TeacherQualification = require('../models/TeacherQualification');
const { setTestSendGridSender } = require('../config/mailer');

setTestSendGridSender(async () => ({
  accepted: true,
  provider: 'sendgrid',
  messageId: `mock-tcu-${Date.now()}`,
  providerResponse: '202 Accepted (Mock Test)',
}));

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/automated_exam_paper_gen_teacher_test';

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
  console.log('--- Testing Upgraded Create/Edit Teacher & Manual Subject Assignment ---');
  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.db.dropDatabase();

  const dept = await Department.create({ name: 'Computer Science', code: 'CS', isActive: true });
  const hash = await User.hashPassword('Dept@123');
  const deptUser = await User.create({
    name: 'CS Dept',
    email: 'cs@teachertest.edu',
    passwordHash: hash,
    role: 'department',
    departmentId: dept._id,
    approvalStatus: 'approved',
    accountStatus: 'active',
  });
  const existingSub = await Subject.create({
    name: 'DBMS',
    code: 'CS301',
    departmentId: dept._id,
    createdBy: deptUser._id,
  });

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    const deptToken = (await req('POST', '/auth/login', { body: { email: 'cs@teachertest.edu', password: 'Dept@123' } })).data.token;

    // 1. Password mismatch rejected
    const pwdMismatch = await req('POST', '/department/teachers', {
      token: deptToken,
      body: {
        name: 'Prof. Test',
        email: 't1@teachertest.edu',
        password: 'Password@1',
        confirmPassword: 'Password@2',
      },
    });
    assert.strictEqual(pwdMismatch.status, 400);

    // 2. Duplicate manual subject code rejected (CS301 already exists)
    const dupSub = await req('POST', '/department/teachers', {
      token: deptToken,
      body: {
        name: 'Prof. Test',
        email: 't1@teachertest.edu',
        password: 'Password@1',
        confirmPassword: 'Password@1',
        manualSubjects: [{ code: 'CS301', name: 'Duplicate DBMS' }],
      },
    });
    assert.strictEqual(dupSub.status, 409);
    console.log('[PASS] 1. Password confirmation & duplicate manual subject code validation work');

    // 3. Create Teacher with Personal, 2 Qualifications, Professional Info, Option A + Option B manual subject
    const createRes = await req('POST', '/department/teachers', {
      token: deptToken,
      body: {
        name: 'Prof. Kavita Deshmukh',
        email: 'kavita@teachertest.edu',
        phone: '9876543210',
        gender: 'Female',
        residentialAddress: 'Pune, MH',
        designation: 'Associate Professor',
        teachingExperienceYears: 8,
        previousInstitution: 'COEP',
        areasOfExpertise: 'AI, DBMS, Cloud',
        employmentType: 'Permanent',
        password: 'Teacher@123',
        confirmPassword: 'Teacher@123',
        accountStatus: 'active',
        qualifications: [
          { highestQualification: 'MCA', degreeName: 'Master of Computer Applications', specialization: 'Systems', university: 'SPPU', passingYear: 2016 },
          { highestQualification: 'PhD', degreeName: 'PhD Computer Science', specialization: 'AI', university: 'SPPU', passingYear: 2022 },
        ],
        subjectIds: [existingSub._id],
        manualSubjects: [
          { code: 'CS306', name: 'Artificial Intelligence', courseProgram: 'BCS', semester: 'Sem VI', subjectType: 'Theory', credits: 4 },
        ],
      },
    });
    assert.strictEqual(createRes.status, 201);
    const teacherId = createRes.data.teacher._id;
    assert.ok(createRes.data.teacher.employeeId.startsWith('CS-'));
    console.log('[PASS] 2. Teacher created with auto Employee ID, 2 qualifications, Option A + Option B subject');

    // 4. New teacher logs in & sees both CS301 and manually created CS306
    const tLogin = await req('POST', '/auth/login', {
      body: { email: 'kavita@teachertest.edu', password: 'Teacher@123', expectedRole: 'teacher' },
    });
    assert.strictEqual(tLogin.status, 200);
    const tSubs = await req('GET', '/teacher/subjects', { token: tLogin.data.token });
    const codes = tSubs.data.subjects.map((s) => s.code).sort();
    assert.deepStrictEqual(codes, ['CS301', 'CS306']);
    console.log('[PASS] 3. New teacher logs in and sees both existing & manually added subjects');

    // 5. Department edits teacher qualifications and adds another manual subject
    const updRes = await req('PUT', `/department/teachers/${teacherId}`, {
      token: deptToken,
      body: {
        name: 'Dr. Kavita Deshmukh',
        teachingExperienceYears: 9,
        qualifications: [
          { highestQualification: 'PhD', degreeName: 'PhD Computer Science', specialization: 'AI', university: 'SPPU', passingYear: 2022 },
        ],
        subjectIds: [existingSub._id],
        manualSubjects: [
          { code: 'CS307', name: 'Cloud Computing', courseProgram: 'BCS', semester: 'Sem VI', subjectType: 'Elective', credits: 3 },
        ],
      },
    });
    assert.strictEqual(updRes.status, 200);

    const qualCount = await TeacherQualification.countDocuments({ teacherId });
    assert.strictEqual(qualCount, 1);
    const tSubsAfter = await req('GET', '/teacher/subjects', { token: tLogin.data.token });
    assert.deepStrictEqual(tSubsAfter.data.subjects.map((s) => s.code).sort(), ['CS301', 'CS307']);
    console.log('[PASS] 4. Teacher edit updated qualifications & subject assignments in MongoDB');

    console.log('\nALL UPGRADED TEACHER MODULE TESTS PASSED!');
  } finally {
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
    server.close();
  }
};

run().catch((err) => {
  console.error('TEACHER UPGRADE TEST FAILED:', err);
  process.exit(1);
});
