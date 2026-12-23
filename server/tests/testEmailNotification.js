require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const assert = require('assert');
const http = require('http');
const mongoose = require('mongoose');
const app = require('../app');
const User = require('../models/User');
const EmailLog = require('../models/EmailLog');
const Notification = require('../models/Notification');
const SystemSetting = require('../models/SystemSetting');
const { setTestTransporter } = require('../config/mailer');
const { sendEmail } = require('../services/emailService');
const { notifyUser } = require('../services/notificationService');

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/automated_exam_paper_gen_email_test';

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
  console.log('--- Starting Complete Email & Notification System Tests ---');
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

  const sentMails = [];
  const workingMockTransporter = {
    verify: async () => true,
    sendMail: async (mail) => {
      sentMails.push(mail);
      return { messageId: `mock-${sentMails.length}` };
    },
  };

  try {
    const adminLogin = await request('POST', '/auth/login', {
      body: { email: 'admin@examgen.edu', password: 'Admin@123456', expectedRole: 'admin' },
    });
    const adminToken = adminLogin.data.token;

    // 1. Successful email delivery using mocked SMTP transporter
    setTestTransporter(workingMockTransporter);
    const testEmailRes = await request('POST', '/admin/email/test', {
      token: adminToken,
      body: { testEmail: 'admin@examgen.edu' },
    });
    assert.strictEqual(testEmailRes.status, 200);
    assert.strictEqual(testEmailRes.data.emailLog.status, 'sent');
    assert.strictEqual(sentMails.length, 1);
    console.log('[PASS] 1. Successful email delivery with mocked SMTP transporter');

    // 2. SMTP connection failure handled gracefully & recorded
    setTestTransporter({
      verify: async () => {
        throw new Error('ECONNREFUSED smtp.test:587');
      },
      sendMail: async () => {
        throw new Error('ECONNREFUSED smtp.test:587');
      },
    });
    const failLog = await sendEmail({
      recipientEmail: 'admin@examgen.edu',
      title: 'Failure Test',
      message: 'Should fail gracefully',
      maxAttempts: 2,
    });
    assert.strictEqual(failLog.status, 'failed');
    assert.strictEqual(failLog.attempts, 2);
    console.log('[PASS] 2. SMTP connection failure recorded without crashing');

    // 12. Email retry functionality once SMTP recovers
    setTestTransporter(workingMockTransporter);
    const retryRes = await request('POST', `/admin/email-logs/${failLog._id}/retry`, { token: adminToken });
    assert.strictEqual(retryRes.status, 200);
    assert.strictEqual(retryRes.data.emailLog.status, 'sent');
    assert.strictEqual(retryRes.data.emailLog.attempts, 3);
    console.log('[PASS] 12. Email retry functionality verified');

    // Create 2 Departments (CS & IT)
    const d1 = await request('POST', '/admin/departments', {
      token: adminToken,
      body: { name: 'Computer Science', code: 'CS', accountEmail: 'cs@examgen.edu', accountPassword: 'Dept@123456' },
    });
    const csDeptId = d1.data.department._id;

    const d2 = await request('POST', '/admin/departments', {
      token: adminToken,
      body: { name: 'Information Tech', code: 'IT', accountEmail: 'it@examgen.edu', accountPassword: 'Dept@123456' },
    });
    assert.strictEqual(d2.status, 201);

    const csToken = (await request('POST', '/auth/login', { body: { email: 'cs@examgen.edu', password: 'Dept@123456' } })).data.token;
    const itToken = (await request('POST', '/auth/login', { body: { email: 'it@examgen.edu', password: 'Dept@123456' } })).data.token;

    // 3. Teacher registration notification
    const regRes = await request('POST', '/auth/register-teacher', {
      body: { name: 'Prof. Anita', email: 'anita@examgen.edu', password: 'Teacher@123', departmentId: csDeptId },
    });
    assert.strictEqual(regRes.status, 201);
    assert.ok(sentMails.some((m) => m.to === 'cs@examgen.edu' && m.subject.includes('Registration')));
    console.log('[PASS] 3. Teacher registration notification sent');

    // 4. Teacher approval notification
    const approvals = await request('GET', '/department/teacher-approvals', { token: csToken });
    const appRes = await request('PATCH', `/department/teacher-approvals/${approvals.data.approvals[0]._id}`, {
      token: csToken,
      body: { status: 'approved', remarks: 'Approved' },
    });
    assert.strictEqual(appRes.status, 200);
    assert.ok(sentMails.some((m) => m.to === 'anita@examgen.edu' && m.subject.includes('Approved')));
    console.log('[PASS] 4. Teacher approval notification sent');

    const tLogin = await request('POST', '/auth/login', {
      body: { email: 'anita@examgen.edu', password: 'Teacher@123', expectedRole: 'teacher' },
    });
    const tToken = tLogin.data.token;

    // Setup subject, syllabus, pattern, and question
    const subRes = await request('POST', '/department/subjects', {
      token: csToken,
      body: { name: 'DBMS', code: 'CS301', semester: 'Sem V', credits: 4 },
    });
    const subjectId = subRes.data.subject._id;
    await request('POST', '/department/assignments', {
      token: csToken,
      body: { teacherId: tLogin.data.user.id, subjectId },
    });
    const sylRes = await request('POST', '/syllabi', {
      token: csToken,
      body: { subjectId, version: '1.0', title: 'DBMS v1', units: [{ unitNumber: 1, title: 'ER', topics: [{ title: 'ER' }] }] },
    });
    const syllabusId = sylRes.data.syllabus._id;
    const patRes = await request('POST', '/patterns', {
      token: csToken,
      body: {
        name: 'Pattern 10M',
        subjectId,
        syllabusId,
        durationMinutes: 60,
        totalMarks: 10,
        sections: [{ sectionName: 'A', questionType: 'Short Answer', numQuestions: 2, compulsoryCount: 2, marksPerQuestion: 5 }],
        status: 'approved',
      },
    });
    const patternId = patRes.data.pattern._id;

    // 5. Question approval/rejection notification (without leaking question text)
    const qIds = [];
    for (let i = 1; i <= 6; i++) {
      const qRes = await request('POST', '/questions', {
        token: tToken,
        body: {
          subjectId,
          syllabusId,
          syllabusVersion: '1.0',
          unitNumber: 1,
          topic: `Topic ${i}`,
          questionText: `CONFIDENTIAL_QUESTION_TEXT_${i} explain normalization.`,
          questionType: 'Short Answer',
          marks: 5,
          difficulty: 'Medium',
          bloomLevel: 'Understand',
        },
      });
      qIds.push(qRes.data.question._id);
    }

    const revQ = await request('PATCH', `/questions/${qIds[0]}/review`, {
      token: csToken,
      body: { approvalStatus: 'Approved', reviewComment: 'Good question' },
    });
    assert.strictEqual(revQ.status, 200);
    const qEmail = sentMails.find((m) => m.to === 'anita@examgen.edu' && m.subject.includes('Question Approved'));
    assert.ok(qEmail, 'Question approval email should be sent');
    assert.ok(!qEmail.html.includes('CONFIDENTIAL_QUESTION_TEXT_1'), 'Confidential question text must never be emailed');
    await request('POST', '/questions/bulk-review', { token: csToken, body: { questionIds: qIds, approvalStatus: 'Approved' } });
    console.log('[PASS] 5. Question approval notification sent without leaking question content');

    // 6. Paper batch generation & submission notification (no PDF attachment)
    const genRes = await request('POST', '/papers/generate', {
      token: tToken,
      body: { subjectId, syllabusId, patternId, language: 'English', numSets: 3 },
    });
    assert.strictEqual(genRes.status, 201);
    const batchId = genRes.data.batch._id;

    const subBatch = await request('POST', `/papers/${batchId}/submit`, { token: tToken });
    assert.strictEqual(subBatch.status, 200);
    const subEmail = sentMails.find((m) => m.to === 'cs@examgen.edu' && m.subject.includes('Submitted'));
    assert.ok(subEmail && (!subEmail.attachments || subEmail.attachments.length === 0));
    console.log('[PASS] 6. Paper batch submission notification sent without PDF attachment');

    // 7. Paper batch approval/revision notification
    const revBatch = await request('PATCH', `/papers/${batchId}/review`, {
      token: csToken,
      body: { status: 'Approved', revisionComments: 'Verified' },
    });
    assert.strictEqual(revBatch.status, 200);
    assert.ok(sentMails.some((m) => m.to === 'anita@examgen.edu' && m.subject.includes('Paper Batch Approved')));
    console.log('[PASS] 7. Paper batch approval notification sent');

    // 8. Password reset email
    const fpRes = await request('POST', '/auth/forgot-password', { body: { email: 'anita@examgen.edu' } });
    assert.strictEqual(fpRes.status, 200);
    assert.ok(sentMails.some((m) => m.to === 'anita@examgen.edu' && m.subject.includes('Password Reset')));
    console.log('[PASS] 8. Password reset email sent');

    // 9. Unauthorized notification access
    const unauth = await request('GET', '/notifications');
    assert.strictEqual(unauth.status, 401);
    const nonAdminTest = await request('POST', '/admin/email/test', { token: tToken });
    assert.strictEqual(nonAdminTest.status, 403);
    console.log('[PASS] 9. Unauthorized notification & email-test access blocked');

    // 10. Cross-department notification isolation
    const itLogs = await request('GET', '/email-logs', { token: itToken });
    assert.strictEqual(itLogs.status, 200);
    assert.ok(!itLogs.data.logs.some((l) => l.recipientEmail === 'anita@examgen.edu'), 'IT dept must not see CS dept email logs');
    const tNotifs = await request('GET', '/notifications', { token: tToken });
    const firstNotifId = tNotifs.data.notifications[0]._id;
    const crossRead = await request('PATCH', `/notifications/${firstNotifId}/read`, { token: itToken });
    assert.strictEqual(crossRead.status, 404);
    console.log('[PASS] 10. Cross-department notification & email-log isolation verified');

    // 11. Duplicate notification/email prevention via eventKey
    const beforeCount = sentMails.length;
    await notifyUser({
      recipientId: tLogin.data.user.id,
      recipientEmail: 'anita@examgen.edu',
      departmentId: csDeptId,
      title: 'Dedup Check',
      message: 'Should only send once',
      eventKey: 'unique_event_123',
      sendEmail: true,
    });
    await notifyUser({
      recipientId: tLogin.data.user.id,
      recipientEmail: 'anita@examgen.edu',
      departmentId: csDeptId,
      title: 'Dedup Check',
      message: 'Should only send once',
      eventKey: 'unique_event_123',
      sendEmail: true,
    });
    assert.strictEqual(sentMails.length, beforeCount + 1, 'Duplicate email with same eventKey must be prevented');
    const dedupNotifs = await Notification.countDocuments({ recipientId: tLogin.data.user.id, eventKey: 'unique_event_123' });
    assert.strictEqual(dedupNotifs, 1, 'Duplicate in-app notification with same eventKey must be prevented');
    console.log('[PASS] 11. Duplicate notification & email prevention verified');

    console.log('\nALL 12 EMAIL & NOTIFICATION SYSTEM TESTS PASSED!');
  } finally {
    setTestTransporter(null);
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    server.close();
  }
};

run().catch((err) => {
  console.error('EMAIL NOTIFICATION TEST FAILED:', err);
  process.exit(1);
});
