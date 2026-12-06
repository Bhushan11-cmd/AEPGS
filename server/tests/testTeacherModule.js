require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const assert = require('assert');
const http = require('http');
const mongoose = require('mongoose');
const app = require('../app');
const User = require('../models/User');
const Subject = require('../models/Subject');
const TeacherQualification = require('../models/TeacherQualification');
const TeacherSubjectAssignment = require('../models/TeacherSubjectAssignment');
const SystemSetting = require('../models/SystemSetting');
const { setTestSendGridSender } = require('../config/mailer');

setTestSendGridSender(async () => ({
  accepted: true,
  provider: 'sendgrid',
  messageId: `mock-teacher-${Date.now()}`,
  providerResponse: '202 Accepted (Mock Test)',
}));

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/automated_exam_paper_gen_teacher_test';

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
  console.log('--- Starting Create Teacher Account Module Tests ---');
  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.db.dropDatabase();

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
    // Setup Admin & 2 Departments
    const adminLogin = await request('POST', '/auth/login', {
      body: { email: 'admin@examgen.edu', password: 'Admin@123456', expectedRole: 'admin' },
    });
    const adminToken = adminLogin.data.token;

    const dept1Res = await request('POST', '/admin/departments', {
      token: adminToken,
      body: {
        name: 'Computer Science',
        code: 'CS',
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

    const csLogin = await request('POST', '/auth/login', {
      body: { email: 'cs@examgen.edu', password: 'Dept@123456', expectedRole: 'department' },
    });
    const csToken = csLogin.data.token;

    const itLogin = await request('POST', '/auth/login', {
      body: { email: 'it@examgen.edu', password: 'Dept@123456', expectedRole: 'department' },
    });
    const itToken = itLogin.data.token;

    // Create an existing subject in CS (Option A)
    const existingSubRes = await request('POST', '/department/subjects', {
      token: csToken,
      body: { name: 'Operating Systems', code: 'CS301', semester: 'Sem V', credits: 4 },
    });
    assert.strictEqual(existingSubRes.status, 201);
    const existingSubId = existingSubRes.data.subject._id;

    // 1. Validation: password mismatch & invalid qualification should not leave orphaned subjects
    const badQualRes = await request('POST', '/department/teachers', {
      token: csToken,
      body: {
        name: 'Invalid Qual Teacher',
        email: 'badqual@examgen.edu',
        password: 'Password@123',
        confirmPassword: 'Password@123',
        qualifications: [{ highestQualification: 'MCA', degreeName: 'MCA', university: 'SPPU', passingYear: 1900 }],
        manualSubjects: [{ code: 'CS999', name: 'Should Not Persist' }],
      },
    });
    assert.strictEqual(badQualRes.status, 400);
    const orphanSubject = await Subject.findOne({ departmentId: csDeptId, code: 'CS999' });
    assert.strictEqual(orphanSubject, null, 'Orphan subject should not be created when qualification validation fails');
    console.log('[PASS] 1. Validation prevents orphaned records on invalid input');

    // 2. Create Teacher 1 with full Personal, Educational (multiple), Professional, Option A + Option B subjects, and Credentials
    const t1Res = await request('POST', '/department/teachers', {
      token: csToken,
      body: {
        name: 'Prof. Anita Sharma',
        employeeId: 'CS-1001',
        email: 'anita.sharma@examgen.edu',
        phone: '9876543210',
        dateOfBirth: '1988-05-15',
        gender: 'Female',
        residentialAddress: '123 Faculty Quarters, Pune',
        designation: 'Associate Professor',
        teachingExperienceYears: 8.5,
        previousInstitution: 'MIT Pune',
        areasOfExpertise: 'DBMS, Machine Learning',
        employmentType: 'Permanent',
        qualifications: [
          {
            highestQualification: 'MCA',
            degreeName: 'Master of Computer Applications',
            specialization: 'Computer Science',
            university: 'Savitribai Phule Pune University',
            passingYear: 2012,
            additionalQualifications: 'SET Qualified',
            certifications: 'AWS Certified Solutions Architect',
          },
          {
            highestQualification: 'PhD',
            degreeName: 'Doctor of Philosophy',
            specialization: 'Machine Learning',
            university: 'IIT Bombay',
            passingYear: 2019,
          },
        ],
        subjectIds: [existingSubId],
        manualSubjects: [
          {
            code: 'CS306',
            name: 'Artificial Intelligence',
            courseProgram: 'BCS',
            semester: 'Sem VI',
            subjectType: 'Theory',
            credits: 4,
          },
          {
            code: 'CS307',
            name: 'AI Lab',
            courseProgram: 'BCS',
            semester: 'Sem VI',
            subjectType: 'Practical',
            credits: 2,
          },
        ],
        password: 'Teacher@123',
        confirmPassword: 'Teacher@123',
        accountStatus: 'active',
      },
    });
    assert.strictEqual(t1Res.status, 201);
    const t1Id = t1Res.data.teacher._id;

    // Verify password is hashed and never stored in plain text
    const t1Db = await User.findById(t1Id).select('+passwordHash');
    assert.ok(t1Db.passwordHash && t1Db.passwordHash !== 'Teacher@123');

    // Verify Teacher 1 can log in
    const t1Login = await request('POST', '/auth/login', {
      body: { email: 'anita.sharma@examgen.edu', password: 'Teacher@123', expectedRole: 'teacher' },
    });
    assert.strictEqual(t1Login.status, 200);
    console.log('[PASS] 2. Teacher creation with 5-section data, hashed password, and login');

    // 3. Verify manually created subjects are saved to department's subject database & duplicate code is blocked
    const dupSubRes = await request('POST', '/department/teachers', {
      token: csToken,
      body: {
        name: 'Prof. Duplicate',
        email: 'dup@examgen.edu',
        password: 'Teacher@123',
        confirmPassword: 'Teacher@123',
        manualSubjects: [{ code: 'CS306', name: 'Duplicate AI' }],
      },
    });
    assert.strictEqual(dupSubRes.status, 409);

    // Same subject code in a DIFFERENT department (IT) should succeed
    const itTeacherRes = await request('POST', '/department/teachers', {
      token: itToken,
      body: {
        name: 'Prof. IT Faculty',
        email: 'it.faculty@examgen.edu',
        password: 'Teacher@123',
        confirmPassword: 'Teacher@123',
        manualSubjects: [{ code: 'CS306', name: 'AI for IT' }],
      },
    });
    assert.strictEqual(itTeacherRes.status, 201);
    console.log('[PASS] 3. Manual subjects saved to department DB; duplicate codes blocked per-department');

    // 4. Assign the same manually created subject (CS306) to Teacher 2 (M:N relationship)
    const aiSubject = await Subject.findOne({ departmentId: csDeptId, code: 'CS306' });
    assert.ok(aiSubject);

    const t2Res = await request('POST', '/department/teachers', {
      token: csToken,
      body: {
        name: 'Prof. Rahul Verma',
        email: 'rahul.verma@examgen.edu',
        password: 'Teacher@123',
        confirmPassword: 'Teacher@123',
        subjectIds: [String(aiSubject._id)],
      },
    });
    assert.strictEqual(t2Res.status, 201);
    const t2Id = t2Res.data.teacher._id;

    const cs306Assignments = await TeacherSubjectAssignment.find({ subjectId: aiSubject._id, status: 'active' });
    assert.strictEqual(cs306Assignments.length, 2, 'Same subject should be assigned to multiple teachers');
    console.log('[PASS] 4. Same manual subject assigned to multiple teachers');

    // 5. Edit Teacher 1 qualifications and subject assignments
    const updateRes = await request('PUT', `/department/teachers/${t1Id}`, {
      token: csToken,
      body: {
        name: 'Dr. Anita Sharma',
        designation: 'Professor',
        qualifications: [
          {
            highestQualification: 'PhD',
            degreeName: 'Doctor of Philosophy',
            specialization: 'Deep Learning',
            university: 'IIT Bombay',
            passingYear: 2019,
          },
        ],
        subjectIds: [String(aiSubject._id)],
      },
    });
    assert.strictEqual(updateRes.status, 200);

    const t1Details = await request('GET', `/department/teachers/${t1Id}`, { token: csToken });
    assert.strictEqual(t1Details.status, 200);
    assert.strictEqual(t1Details.data.teacher.name, 'Dr. Anita Sharma');
    assert.strictEqual(t1Details.data.teacher.qualifications.length, 1);
    assert.strictEqual(t1Details.data.teacher.assignedSubjects.length, 1);
    assert.strictEqual(t1Details.data.teacher.assignedSubjects[0].code, 'CS306');
    console.log('[PASS] 5. Teacher qualifications and subject assignments updated cleanly');

    // 6. Deactivate teacher blocks login; Reset password works
    const toggleOff = await request('PATCH', `/department/teachers/${t2Id}/toggle-status`, { token: csToken });
    assert.strictEqual(toggleOff.status, 200);
    assert.strictEqual(toggleOff.data.teacher.accountStatus, 'inactive');

    const blockedLogin = await request('POST', '/auth/login', {
      body: { email: 'rahul.verma@examgen.edu', password: 'Teacher@123', expectedRole: 'teacher' },
    });
    assert.strictEqual(blockedLogin.status, 403);

    const toggleOn = await request('PATCH', `/department/teachers/${t2Id}/toggle-status`, { token: csToken });
    assert.strictEqual(toggleOn.status, 200);

    const resetRes = await request('POST', `/department/teachers/${t2Id}/reset-password`, {
      token: csToken,
      body: { newPassword: 'NewPassword@456' },
    });
    assert.strictEqual(resetRes.status, 200);

    const newPwdLogin = await request('POST', '/auth/login', {
      body: { email: 'rahul.verma@examgen.edu', password: 'NewPassword@456', expectedRole: 'teacher' },
    });
    assert.strictEqual(newPwdLogin.status, 200);
    console.log('[PASS] 6. Deactivate/Activate & Password Reset verified');

    console.log('\nALL CREATE TEACHER ACCOUNT MODULE TESTS PASSED!');
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    server.close();
  }
};

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
