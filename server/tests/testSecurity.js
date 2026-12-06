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
  messageId: `mock-sec-${Date.now()}`,
  providerResponse: '202 Accepted (Mock Test)',
}));

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/automated_exam_paper_gen_security_test';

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
  return { status: res.status, headers: res.headers, data };
};

const run = async () => {
  console.log('--- Starting System-Wide Security & Data Protection Tests ---');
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

  let backupFileName = null;

  try {
    // 1. Security Headers check
    const health = await request('GET', '/health');
    assert.strictEqual(health.status, 200);
    assert.strictEqual(health.headers.get('x-powered-by'), null, 'x-powered-by must be disabled');
    assert.strictEqual(health.headers.get('x-content-type-options'), 'nosniff');
    console.log('[PASS] 1. HTTP security headers verified');

    // 2. Admin login & NoSQL injection blocked on login
    const nosqlLogin = await request('POST', '/auth/login', {
      body: { email: { $gt: '' }, password: { $ne: '' } },
    });
    assert.strictEqual(nosqlLogin.status, 400);

    const adminLogin = await request('POST', '/auth/login', {
      body: { email: 'admin@examgen.edu', password: 'Admin@123456', expectedRole: 'admin' },
    });
    assert.strictEqual(adminLogin.status, 200);
    const adminToken = adminLogin.data.token;
    console.log('[PASS] 2. NoSQL injection blocked on auth');

    // 3. Create 2 Departments & test input validation
    const d1Res = await request('POST', '/admin/departments', {
      token: adminToken,
      body: { name: 'Computer Science', code: 'CS', accountEmail: 'cs@examgen.edu', accountPassword: 'Dept@123456' },
    });
    assert.strictEqual(d1Res.status, 201);

    const d2Res = await request('POST', '/admin/departments', {
      token: adminToken,
      body: { name: 'Mechanical', code: 'ME', accountEmail: 'me@examgen.edu', accountPassword: 'Dept@123456' },
    });
    assert.strictEqual(d2Res.status, 201);

    const csToken = (await request('POST', '/auth/login', { body: { email: 'cs@examgen.edu', password: 'Dept@123456' } })).data.token;
    const meToken = (await request('POST', '/auth/login', { body: { email: 'me@examgen.edu', password: 'Dept@123456' } })).data.token;

    // Invalid name, weak password, invalid mobile
    const badName = await request('POST', '/department/teachers', {
      token: csToken,
      body: { name: 'Anita123<script>', email: 't@examgen.edu', password: 'Teacher@123' },
    });
    assert.strictEqual(badName.status, 400);

    const weakPwd = await request('POST', '/department/teachers', {
      token: csToken,
      body: { name: 'Prof. Valid Name', email: 't@examgen.edu', password: 'weak' },
    });
    assert.strictEqual(weakPwd.status, 400);

    const tRes = await request('POST', '/department/teachers', {
      token: csToken,
      body: {
        name: 'Prof. Valid Name',
        email: 'valid.teacher@examgen.edu',
        phone: '9876543210',
        password: 'Teacher@123',
        confirmPassword: 'Teacher@123',
      },
    });
    assert.strictEqual(tRes.status, 201);
    assert.strictEqual(tRes.data.teacher.passwordHash, undefined, 'passwordHash must never be exposed');
    const teacherId = tRes.data.teacher._id;
    console.log('[PASS] 3. Input validation & passwordHash exclusion verified');

    // 4. Token revocation on logout & brute-force lockout
    const tLogin = await request('POST', '/auth/login', {
      body: { email: 'valid.teacher@examgen.edu', password: 'Teacher@123', expectedRole: 'teacher' },
    });
    assert.strictEqual(tLogin.status, 200);
    const tToken = tLogin.data.token;

    const logoutRes = await request('POST', '/auth/logout', { token: tToken });
    assert.strictEqual(logoutRes.status, 200);

    const reuseRes = await request('GET', '/auth/me', { token: tToken });
    assert.strictEqual(reuseRes.status, 401, 'Revoked token after logout must be rejected');

    for (let i = 0; i < 5; i++) {
      await request('POST', '/auth/login', { body: { email: 'valid.teacher@examgen.edu', password: 'Wrong@123' } });
    }
    const lockedRes = await request('POST', '/auth/login', {
      body: { email: 'valid.teacher@examgen.edu', password: 'Teacher@123' },
    });
    assert.strictEqual(lockedRes.status, 429, 'Account should be locked after 5 failed attempts');
    console.log('[PASS] 4. Token revocation on logout & brute-force lockout verified');

    // 5. RBAC & cross-department isolation
    const freshTLogin = await request('POST', '/auth/login', {
      body: { email: 'me@examgen.edu', password: 'Dept@123456' },
    });
    assert.strictEqual(freshTLogin.status, 200);

    // ME department cannot read CS teacher
    const crossDept = await request('GET', `/department/teachers/${teacherId}`, { token: meToken });
    assert.strictEqual(crossDept.status, 404);

    // CS department cannot access admin routes
    const deptToAdmin = await request('GET', '/admin/departments', { token: csToken });
    assert.strictEqual(deptToAdmin.status, 403);
    console.log('[PASS] 5. RBAC & cross-department isolation verified');

    // 6. File upload magic-byte verification (spoofed .xlsx & executable .csv)
    const subRes = await request('POST', '/department/subjects', {
      token: csToken,
      body: { name: 'Cyber Security', code: 'CS401', semester: 'Sem VII', credits: 4 },
    });
    assert.strictEqual(subRes.status, 201);
    const subjectId = subRes.data.subject._id;

    const fdSpoof = new FormData();
    fdSpoof.append('subjectId', subjectId);
    fdSpoof.append('file', new Blob(['NOT_A_REAL_ZIP_XLSX'], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'spoof.xlsx');
    const spoofRes = await fetch(`${baseUrl}/questions/upload-preview`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${csToken}` },
      body: fdSpoof,
    });
    assert.strictEqual(spoofRes.status, 400);

    const fdExe = new FormData();
    fdExe.append('subjectId', subjectId);
    fdExe.append('file', new Blob(['MZ\x90\x00executable'], { type: 'text/csv' }), 'malware.csv');
    const exeRes = await fetch(`${baseUrl}/questions/upload-preview`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${csToken}` },
      body: fdExe,
    });
    assert.strictEqual(exeRes.status, 400);
    console.log('[PASS] 6. File upload magic-byte & content verification verified');

    // 7. Database Backup & Recovery
    const nonAdminBackup = await request('POST', '/admin/backup', { token: csToken });
    assert.strictEqual(nonAdminBackup.status, 403);

    const backupRes = await request('POST', '/admin/backup', { token: adminToken });
    assert.strictEqual(backupRes.status, 201);
    backupFileName = backupRes.data.backup.fileName;

    // Delete subject, then restore from backup
    await mongoose.models.Subject.deleteMany({});
    assert.strictEqual(await mongoose.models.Subject.countDocuments(), 0);

    const restoreRes = await request('POST', '/admin/restore', {
      token: adminToken,
      body: { fileName: backupFileName },
    });
    assert.strictEqual(restoreRes.status, 200);
    assert.strictEqual(await mongoose.models.Subject.countDocuments(), 1, 'Subject should be restored from backup');
    console.log('[PASS] 7. Database backup & recovery verified');

    console.log('\nALL SYSTEM-WIDE SECURITY & DATA PROTECTION TESTS PASSED!');
  } finally {
    if (backupFileName) {
      const bp = path.join(__dirname, '..', 'backups', backupFileName);
      if (fs.existsSync(bp)) fs.unlinkSync(bp);
    }
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    server.close();
  }
};

run().catch((err) => {
  console.error('SECURITY TEST FAILED:', err);
  process.exit(1);
});
