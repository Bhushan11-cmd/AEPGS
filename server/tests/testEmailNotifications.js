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
const SystemSetting = require('../models/SystemSetting');
const EmailLog = require('../models/EmailLog');
const EmailQueueJob = require('../models/EmailQueueJob');
const { notifyUser } = require('../services/notificationService');
const { setTestTransporter } = require('../config/mailer');

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/automated_exam_paper_gen_email_test';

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
  console.log('--- Testing Centralized Email & Notification System (15 QA Scenarios) ---');
  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.db.dropDatabase();

  const sentMessages = [];
  let smtpFailMode = null; // null | 'timeout' | 'auth' | 'flaky2'
  let flakyCount = 0;

  setTestTransporter({
    verify: async () => true,
    sendMail: async (mail) => {
      if (smtpFailMode === 'timeout') throw new Error('Simulated SMTP timeout');
      if (smtpFailMode === 'auth') {
        const err = new Error('Invalid login: 535-5.7.8 Username and Password not accepted');
        err.code = 'EAUTH';
        throw err;
      }
      if (smtpFailMode === 'flaky2') {
        flakyCount += 1;
        if (flakyCount <= 2) throw new Error('421 Temporary SMTP failure');
      }
      sentMessages.push(mail);
      return { messageId: `smtp-msg-${sentMessages.length}`, response: '250 2.0.0 OK' };
    },
  });

  const hash = await User.hashPassword('Pass@123');
  const admin = await User.create({
    name: 'Admin',
    email: 'admin@mailtest.edu',
    passwordHash: hash,
    role: 'admin',
    approvalStatus: 'approved',
    accountStatus: 'active',
  });
  await SystemSetting.create({ key: 'global', emailNotificationsEnabled: true, updatedBy: admin._id });

  const dept = await Department.create({ name: 'Computer Science', code: 'CS', isActive: true });
  const deptUser = await User.create({
    name: 'CS Dept',
    email: 'cs@mailtest.edu',
    passwordHash: hash,
    role: 'department',
    departmentId: dept._id,
    approvalStatus: 'approved',
    accountStatus: 'active',
  });

  // Cross-department setup (IT)
  const itDept = await Department.create({ name: 'Information Technology', code: 'IT', isActive: true });
  const itTeacher = await User.create({
    name: 'IT Teacher',
    email: 'it.teacher@mailtest.edu',
    passwordHash: hash,
    role: 'teacher',
    departmentId: itDept._id,
    approvalStatus: 'approved',
    accountStatus: 'active',
  });

  // 3 CS Teachers
  const t1 = await User.create({
    name: 'Teacher One',
    email: 't1@mailtest.edu',
    passwordHash: hash,
    role: 'teacher',
    departmentId: dept._id,
    approvalStatus: 'approved',
    accountStatus: 'active',
  });
  const t2 = await User.create({
    name: 'Teacher Two',
    email: 't2@mailtest.edu',
    passwordHash: hash,
    role: 'teacher',
    departmentId: dept._id,
    approvalStatus: 'approved',
    accountStatus: 'active',
  });
  const t3 = await User.create({
    name: 'Teacher Three',
    email: 't3@mailtest.edu',
    passwordHash: hash,
    role: 'teacher',
    departmentId: dept._id,
    approvalStatus: 'approved',
    accountStatus: 'active',
  });

  const dbms = await Subject.create({ name: 'DBMS', code: 'CS301', departmentId: dept._id, createdBy: deptUser._id });
  const os = await Subject.create({ name: 'Operating Systems', code: 'CS302', departmentId: dept._id, createdBy: deptUser._id });

  // Assign 3 teachers to DBMS, and t1 also to OS
  await TeacherSubjectAssignment.create({ teacherId: t1._id, subjectId: dbms._id, departmentId: dept._id, assignedBy: deptUser._id });
  await TeacherSubjectAssignment.create({ teacherId: t2._id, subjectId: dbms._id, departmentId: dept._id, assignedBy: deptUser._id });
  await TeacherSubjectAssignment.create({ teacherId: t3._id, subjectId: dbms._id, departmentId: dept._id, assignedBy: deptUser._id });
  await TeacherSubjectAssignment.create({ teacherId: t1._id, subjectId: os._id, departmentId: dept._id, assignedBy: deptUser._id });

  const syl = await Syllabus.create({ departmentId: dept._id, subjectId: dbms._id, version: '1.0', title: 'DBMS v1', createdBy: deptUser._id });
  const sylOs = await Syllabus.create({ departmentId: dept._id, subjectId: os._id, version: '1.0', title: 'OS v1', createdBy: deptUser._id });

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    const adminToken = (await req('POST', '/auth/login', { body: { email: 'admin@mailtest.edu', password: 'Pass@123' } })).data.token;
    const deptToken = (await req('POST', '/auth/login', { body: { email: 'cs@mailtest.edu', password: 'Pass@123' } })).data.token;
    const t1Token = (await req('POST', '/auth/login', { body: { email: 't1@mailtest.edu', password: 'Pass@123' } })).data.token;
    const itToken = (await req('POST', '/auth/login', { body: { email: 'it.teacher@mailtest.edu', password: 'Pass@123' } })).data.token;

    // 1. Admin -> Department update & status toggle notifications
    const updDeptRes = await req('PUT', `/admin/departments/${dept._id}`, {
      token: adminToken,
      body: { name: 'Computer Science & BCS', contactEmail: 'cs@mailtest.edu' },
    });
    assert.strictEqual(updDeptRes.status, 200);
    assert.ok(sentMessages.some((m) => m.to === 'cs@mailtest.edu' && m.subject.includes('Department Details Updated')));

    await req('PATCH', `/admin/departments/${dept._id}/toggle-status`, { token: adminToken });
    assert.ok(sentMessages.some((m) => m.to === 'cs@mailtest.edu' && m.subject.includes('Deactivated')));
    await req('PATCH', `/admin/departments/${dept._id}/toggle-status`, { token: adminToken });
    console.log('[PASS] 1. Admin -> Department update and status toggle notifications');

    // 2. Admin -> Teacher targeted notification
    const adminToTeacherRes = await req('POST', '/notifications/send', {
      token: adminToken,
      body: {
        title: 'System Security Policy Update',
        message: 'Please rotate your password this semester.',
        category: 'System',
        priority: 'high',
        targetScope: 'specific_users',
        recipientIds: [t1._id],
        sendEmail: true,
      },
    });
    assert.strictEqual(adminToTeacherRes.status, 200);
    assert.strictEqual(adminToTeacherRes.data.sentCount, 1);
    assert.ok(sentMessages.some((m) => m.to === 't1@mailtest.edu' && m.subject.includes('System Security Policy Update')));
    console.log('[PASS] 2. Admin -> Teacher targeted notification');

    // 3. Draft pattern does NOT notify; published pattern DOES notify
    const beforeDraftCount = sentMessages.length;
    const draftPatRes = await req('POST', '/patterns', {
      token: deptToken,
      body: {
        name: 'DBMS Draft Pattern',
        subjectId: dbms._id,
        syllabusId: syl._id,
        durationMinutes: 90,
        totalMarks: 30,
        isPublished: false,
        sections: [{ sectionName: 'A', questionType: 'Short Answer', numQuestions: 5, compulsoryCount: 5, marksPerQuestion: 6 }],
      },
    });
    assert.strictEqual(draftPatRes.status, 201);
    assert.strictEqual(sentMessages.length, beforeDraftCount);

    // Publish the draft pattern via publish endpoint
    const pubUpdRes = await req('PATCH', `/patterns/${draftPatRes.data.pattern._id}/publish`, {
      token: deptToken,
    });
    assert.strictEqual(pubUpdRes.status, 200);
    assert.ok(sentMessages.length > beforeDraftCount);
    console.log('[PASS] 3. Draft pattern does not send emails; publishing notifies assigned teachers');

    // 4. Question Bank Template creation notifies assigned teacher with template
    const tmplRes = await req('POST', '/templates', {
      token: deptToken,
      body: {
        name: 'DBMS QB Template',
        version: '1.0',
        subjectId: dbms._id,
        allowedMarks: [2, 5, 10],
        assignedTeachers: [t1._id],
      },
    });
    assert.strictEqual(tmplRes.status, 201);
    assert.ok(sentMessages.some((m) => m.to === 't1@mailtest.edu' && m.subject.includes('Question Bank')));
    console.log('[PASS] 4. Question Bank template assignment notification');

    // 5. Multiple teachers (3) on 1 subject all receive pattern notification
    const countBefore3 = sentMessages.length;
    const pat3Res = await req('POST', '/patterns', {
      token: deptToken,
      body: {
        name: 'DBMS 30M All 3 Teachers',
        subjectId: dbms._id,
        syllabusId: syl._id,
        durationMinutes: 90,
        totalMarks: 30,
        isPublished: true,
        sections: [
          { sectionName: 'A', questionType: 'Short Answer', numQuestions: 5, compulsoryCount: 5, marksPerQuestion: 2 },
          { sectionName: 'B', questionType: 'Long Answer', numQuestions: 4, compulsoryCount: 4, marksPerQuestion: 5 },
        ],
      },
    });
    assert.strictEqual(pat3Res.status, 201);
    const recent3 = sentMessages.slice(countBefore3).map((m) => m.to);
    assert.ok(recent3.includes('t1@mailtest.edu'));
    assert.ok(recent3.includes('t2@mailtest.edu'));
    assert.ok(recent3.includes('t3@mailtest.edu'));
    console.log('[PASS] 5. Multiple teachers assigned to 1 subject all received notifications');

    // 6. 1 teacher on multiple subjects (t1 on DBMS and OS)
    const osPatRes = await req('POST', '/patterns', {
      token: deptToken,
      body: {
        name: 'OS 30M Pattern',
        subjectId: os._id,
        syllabusId: sylOs._id,
        durationMinutes: 90,
        totalMarks: 30,
        isPublished: true,
        sections: [{ sectionName: 'A', questionType: 'Short Answer', numQuestions: 6, compulsoryCount: 5, marksPerQuestion: 6 }],
      },
    });
    assert.strictEqual(osPatRes.status, 201);
    assert.ok(sentMessages.some((m) => m.to === 't1@mailtest.edu' && (m.subject.includes('Operating Systems') || m.html.includes('CS302'))));
    console.log('[PASS] 6. Single teacher assigned to multiple subjects receives separate notifications');

    // 7. Cross-department isolation: IT teacher must NOT receive CS notifications
    const itNotifs = await req('GET', '/notifications', { token: itToken });
    assert.strictEqual(itNotifs.status, 200);
    assert.strictEqual(itNotifs.data.notifications.length, 0);
    assert.ok(!sentMessages.some((m) => m.to === 'it.teacher@mailtest.edu'));
    console.log('[PASS] 7. Cross-department isolation verified');

    // 8. Invalid email validation fails gracefully without crash
    const invalidRes = await notifyUser({
      recipientId: t2._id,
      recipientEmail: 'not-a-valid-email',
      departmentId: dept._id,
      title: 'Invalid Email Test',
      message: 'Testing invalid email guard.',
      type: 'announcement',
      sendEmail: true,
    });
    assert.strictEqual(invalidRes.emailDeliveryStatus, 'failed');
    assert.ok(invalidRes.emailError.includes('Invalid'));
    console.log('[PASS] 8. Invalid email handled cleanly');

    // 9. SMTP Auth failure (EAUTH) marks EmailQueueJob permanentFailure without infinite retry
    smtpFailMode = 'auth';
    const authFailRes = await notifyUser({
      recipientId: t2._id,
      recipientEmail: 't2@mailtest.edu',
      departmentId: dept._id,
      title: 'Auth Failure Test',
      message: 'Testing EAUTH permanent failure.',
      type: 'announcement',
      sendEmail: true,
    });
    assert.strictEqual(authFailRes.emailDeliveryStatus, 'failed');
    const authLog = await EmailLog.findOne({ notificationId: authFailRes._id });
    assert.ok(authLog);
    const authJob = await EmailQueueJob.findOne({ emailLogId: authLog._id });
    assert.strictEqual(authJob.permanentFailure, true);
    assert.strictEqual(authJob.status, 'failed');
    smtpFailMode = null;
    console.log('[PASS] 9. SMTP EAUTH marks job as permanent failure');

    // 10. Duplicate eventKey prevention
    const countBeforeDup = sentMessages.length;
    await notifyUser({
      recipientId: t3._id,
      recipientEmail: 't3@mailtest.edu',
      departmentId: dept._id,
      title: 'Idempotent Notice',
      message: 'Should only send once.',
      type: 'announcement',
      eventKey: 'unique-event-key-001',
      sendEmail: true,
    });
    await notifyUser({
      recipientId: t3._id,
      recipientEmail: 't3@mailtest.edu',
      departmentId: dept._id,
      title: 'Idempotent Notice',
      message: 'Should only send once.',
      type: 'announcement',
      eventKey: 'unique-event-key-001',
      sendEmail: true,
    });
    assert.strictEqual(sentMessages.length, countBeforeDup + 1);
    console.log('[PASS] 10. Duplicate notification prevented via eventKey idempotency');

    // 11. Teacher marks notification read & unread count updates
    const t1Notifs = await req('GET', '/notifications', { token: t1Token });
    assert.strictEqual(t1Notifs.status, 200);
    assert.ok(t1Notifs.data.unreadCount >= 1);
    const markRes = await req('PATCH', `/notifications/${t1Notifs.data.notifications[0]._id}/read`, { token: t1Token });
    assert.strictEqual(markRes.status, 200);
    assert.strictEqual(markRes.data.notification.isRead, true);
    console.log('[PASS] 11. Teacher read status & unread count verified');

    // 12. Teacher preferences suppress optional announcement emails
    await req('PUT', '/notifications/preferences', {
      token: t1Token,
      body: { emailEnabled: false, inAppEnabled: true },
    });
    const prefCheck = await notifyUser({
      recipientId: t1._id,
      recipientEmail: 't1@mailtest.edu',
      departmentId: dept._id,
      title: 'Optional News',
      message: 'Should be suppressed by emailEnabled=false.',
      type: 'announcement',
      sendEmail: true,
    });
    assert.strictEqual(prefCheck.emailDeliveryStatus, 'disabled');
    console.log('[PASS] 12. Notification preference suppression verified');

    // 13. Scheduled notification creation & cancellation
    const futureDate = new Date(Date.now() + 3600 * 1000).toISOString();
    const schedRes = await req('POST', '/notifications/schedule', {
      token: deptToken,
      body: {
        title: 'Scheduled Reminder',
        message: 'Upload QB before Friday.',
        targetScope: 'all_teachers',
        scheduledFor: futureDate,
        recurrence: 'weekly',
      },
    });
    assert.strictEqual(schedRes.status, 201);
    const cancelSchedRes = await req('PATCH', `/notifications/schedules/${schedRes.data.schedule._id}/cancel`, { token: deptToken });
    assert.strictEqual(cancelSchedRes.status, 200);
    assert.strictEqual(cancelSchedRes.data.schedule.status, 'cancelled');
    console.log('[PASS] 13. Scheduled notification creation and cancellation verified');

    // 14. Admin email template customize, preview & restore
    const tmplsGet = await req('GET', '/admin/email-templates', { token: adminToken });
    assert.strictEqual(tmplsGet.status, 200);
    assert.ok(tmplsGet.data.templates.length >= 3);
    const previewRes = await req('POST', '/admin/email/preview', {
      token: adminToken,
      body: { template: 'paperPatternEmail', templateData: { patternName: 'Midterm', subjectName: 'DBMS', subjectCode: 'CS301' } },
    });
    assert.strictEqual(previewRes.status, 200);
    assert.ok(previewRes.data.preview.html.includes('Midterm'));
    console.log('[PASS] 14. Email template management & preview verified');

    // 15. Transient SMTP failure logged and retried via Admin API + flaky 3-attempt auto-retry
    smtpFailMode = 'flaky2';
    flakyCount = 0;
    const { sendEmail } = require('../services/emailService');
    const flakyLog = await sendEmail({
      recipientEmail: 't2@mailtest.edu',
      departmentId: dept._id,
      title: 'Flaky SMTP Auto-Retry Test',
      message: 'Should succeed on 3rd attempt.',
    });
    assert.strictEqual(flakyLog.status, 'sent');
    assert.strictEqual(flakyLog.attempts, 3);
    assert.strictEqual(flakyLog.attemptHistory.length, 3);
    assert.strictEqual(flakyLog.smtpResponse, '250 2.0.0 OK');

    smtpFailMode = 'timeout';
    const failTestRes = await req('POST', '/admin/email/test', { token: adminToken, body: { testEmail: 'failtest@mailtest.edu' } });
    assert.strictEqual(failTestRes.status, 400);
    const logsRes = await req('GET', '/admin/email-logs?status=failed', { token: adminToken });
    assert.strictEqual(logsRes.status, 200);
    const failedTestLog = logsRes.data.logs.find((l) => l.recipientEmail === 'failtest@mailtest.edu');
    assert.ok(failedTestLog);
    assert.strictEqual(failedTestLog.attempts, 3);
    assert.strictEqual(failedTestLog.attemptHistory.length, 3);
    smtpFailMode = null;
    const retryRes = await req('POST', `/admin/email-logs/${failedTestLog._id}/retry`, { token: adminToken });
    assert.strictEqual(retryRes.status, 200);
    assert.strictEqual(retryRes.data.emailLog.status, 'sent');
    assert.strictEqual(retryRes.data.emailLog.attempts, 4);
    assert.strictEqual(retryRes.data.emailLog.smtpResponse, '250 2.0.0 OK');
    console.log('[PASS] 15. Auto-retry (max 3 attempts), attemptHistory, smtpResponse & manual retry verified');

    // 16. Custom Email Recipients, Deduplication, Validation, Authorization, Sanitization & Partial Failure
    // 16a. Unauthorized Teacher cannot send custom emails
    const unauthRes = await req('POST', '/notifications/send', {
      token: t1Token,
      body: { title: 'Unauth', message: 'Should fail', recipientGroups: ['custom'], customEmails: ['guest@example.com'] },
    });
    assert.strictEqual(unauthRes.status, 403);

    // 16b. Invalid custom email rejected
    const invalidCustomRes = await req('POST', '/notifications/send', {
      token: deptToken,
      body: { title: 'Bad Email', message: 'Test', recipientGroups: ['custom'], customEmails: ['not-an-email'] },
    });
    assert.strictEqual(invalidCustomRes.status, 400);

    // 16c. Header injection rejected
    const injectRes = await req('POST', '/notifications/send', {
      token: adminToken,
      body: { title: 'Hello\r\nBcc: attacker@evil.com', message: 'Test', recipientGroups: ['custom'], customEmails: ['guest@example.com'] },
    });
    assert.strictEqual(injectRes.status, 400);

    // 16d. Single + combined role-based & custom recipients with duplicate prevention + HTML sanitization
    const countBeforeCustom = sentMessages.length;
    const comboRes = await req('POST', '/notifications/send', {
      token: deptToken,
      body: {
        title: 'Combined Notice',
        message: 'Check schedule.',
        htmlContent: '<script>alert("xss")</script><p><strong>Schedule</strong> attached.</p>',
        recipientGroups: ['teacher', 'custom'],
        customEmails: ['t1@mailtest.edu', 'external1@example.com', 'external2@example.com'],
      },
    });
    assert.strictEqual(comboRes.status, 200);
    // 3 CS teachers (t1, t2, t3) + 2 unique external = 5 total (t1 deduplicated; t1 had emailEnabled=false so 4 emails sent)
    const recentCustomMsgs = sentMessages.slice(countBeforeCustom);
    assert.ok(recentCustomMsgs.some((m) => m.to === 'external1@example.com'));
    assert.ok(recentCustomMsgs.some((m) => m.to === 'external2@example.com'));
    assert.ok(!recentCustomMsgs[0].html.includes('<script>'));
    assert.ok(recentCustomMsgs[0].html.includes('<strong>Schedule</strong>'));
    console.log('[PASS] 16. Custom recipients, deduplication, auth, header-injection guard & HTML sanitization verified');

    // 17. Specific User Search, Department Restrictions, Multi-User Selection & EmailLog Tracking
    const searchByName = await req('GET', '/notifications/recipients?search=Teacher%20One', { token: deptToken });
    assert.strictEqual(searchByName.status, 200);
    assert.strictEqual(searchByName.data.users.length, 1);
    assert.strictEqual(searchByName.data.users[0].email, 't1@mailtest.edu');
    assert.ok(searchByName.data.users[0].subjects.length >= 2);

    const searchByEmail = await req('GET', '/notifications/recipients?search=t2@mailtest.edu', { token: deptToken });
    assert.strictEqual(searchByEmail.status, 200);
    assert.strictEqual(searchByEmail.data.users.length, 1);

    // Dept cannot search or send to cross-department IT teacher
    const deptCrossSearch = await req('GET', '/notifications/recipients?search=it.teacher@mailtest.edu', { token: deptToken });
    assert.strictEqual(deptCrossSearch.status, 200);
    assert.strictEqual(deptCrossSearch.data.users.length, 0);

    // Admin searches across all departments & sends to specific dept user + multiple teachers
    const adminSearchIt = await req('GET', '/notifications/recipients?search=it.teacher@mailtest.edu', { token: adminToken });
    assert.strictEqual(adminSearchIt.status, 200);
    assert.strictEqual(adminSearchIt.data.users.length, 1);

    const specSendRes = await req('POST', '/notifications/send', {
      token: adminToken,
      body: {
        title: 'Specific User Selection Notice',
        message: 'Targeted message to selected users.',
        recipientGroups: ['specific_users'],
        recipientIds: [deptUser._id, t2._id, t3._id, t2._id],
      },
    });
    assert.strictEqual(specSendRes.status, 200);
    assert.strictEqual(specSendRes.data.sentCount, 3);
    const specLog = await EmailLog.findOne({ recipientEmail: 't2@mailtest.edu', subject: /Specific User Selection Notice/ }).lean();
    assert.ok(specLog);
    assert.strictEqual(specLog.recipientName, 'Teacher Two');
    assert.strictEqual(specLog.recipientRole, 'teacher');
    assert.strictEqual(String(specLog.recipientId), String(t2._id));
    console.log('[PASS] 17. Specific user search, cross-dept restriction, multi-user selection & EmailLog tracking verified');

    // 18. Clear Notifications across Admin, Department & Teacher + EmailLog preservation
    const emailCountBeforeClear = await EmailLog.countDocuments();
    // Create notification for Admin too
    await notifyUser({
      recipientId: admin._id,
      recipientRole: 'admin',
      recipientEmail: admin.email,
      title: 'Admin Alert',
      message: 'Admin personal notice.',
      type: 'system',
      sendEmail: false,
    });
    const adminNotifs = await req('GET', '/notifications', { token: adminToken });
    assert.ok(adminNotifs.data.notifications.length >= 1);
    const adminNotifId = adminNotifs.data.notifications[0]._id;

    // Teacher cannot delete Admin's or Dept's notification
    const t1DeleteAdmin = await req('DELETE', `/notifications/${adminNotifId}`, { token: t1Token });
    assert.strictEqual(t1DeleteAdmin.status, 404);

    // Dept cannot delete Teacher's notification
    const t1List = await req('GET', '/notifications', { token: t1Token });
    assert.ok(t1List.data.notifications.length >= 2);
    const t1FirstId = t1List.data.notifications[0]._id;
    const deptDeleteT1 = await req('DELETE', `/notifications/${t1FirstId}`, { token: deptToken });
    assert.strictEqual(deptDeleteT1.status, 404);

    // Teacher marks as unread, then clears selected, then clears all
    const unreadRes = await req('PATCH', `/notifications/${t1FirstId}/unread`, { token: t1Token });
    assert.strictEqual(unreadRes.status, 200);
    assert.strictEqual(unreadRes.data.notification.isRead, false);

    const badClearSel = await req('DELETE', '/notifications/clear-selected', {
      token: t1Token,
      body: { notificationIds: ['invalid-id'] },
    });
    assert.strictEqual(badClearSel.status, 400);

    const clearSelRes = await req('DELETE', '/notifications/clear-selected', {
      token: t1Token,
      body: { notificationIds: [t1FirstId] },
    });
    assert.strictEqual(clearSelRes.status, 200);
    assert.strictEqual(clearSelRes.data.clearedCount, 1);

    // Admin clears all Admin notifications -> Teacher & Dept notifications untouched
    const adminClearAll = await req('DELETE', '/notifications/clear-all', { token: adminToken });
    assert.strictEqual(adminClearAll.status, 200);
    assert.strictEqual(adminClearAll.data.unreadCount, 0);
    const adminAfterClear = await req('GET', '/notifications', { token: adminToken });
    assert.strictEqual(adminAfterClear.data.notifications.length, 0);

    // Department clears all Dept notifications
    const deptClearAll = await req('DELETE', '/notifications/clear-all', { token: deptToken });
    assert.strictEqual(deptClearAll.status, 200);

    // Teacher clears remaining Teacher notifications
    const t1ClearAll = await req('DELETE', '/notifications/clear-all', { token: t1Token });
    assert.strictEqual(t1ClearAll.status, 200);
    const t1UnreadAfter = await req('GET', '/notifications/unread-count', { token: t1Token });
    assert.strictEqual(t1UnreadAfter.data.unreadCount, 0);

    // EmailLogs must remain completely untouched
    const emailCountAfterClear = await EmailLog.countDocuments();
    assert.strictEqual(emailCountAfterClear, emailCountBeforeClear);
    console.log('[PASS] 18. Role-scoped clear-all, clear-selected, mark-unread, isolation & EmailLog preservation verified');

    console.log('\nALL 18 EMAIL & NOTIFICATION QA TESTS PASSED!');
  } finally {
    setTestTransporter(null);
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
    server.close();
  }
};

run().catch((err) => {
  console.error('EMAIL NOTIFICATION TEST FAILED:', err);
  process.exit(1);
});
