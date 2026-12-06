require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const assert = require('assert');
const http = require('http');
const mongoose = require('mongoose');
const app = require('../app');
const User = require('../models/User');
const EmailLog = require('../models/EmailLog');
const EmailQueueJob = require('../models/EmailQueueJob');
const SystemSetting = require('../models/SystemSetting');
const { setTestTransporter, setTestSendGridSender, verifyEmailConfiguration } = require('../config/mailer');
const { sendEmail } = require('../services/emailService');
const { SENDGRID_API_URL } = require('../services/sendgridProvider');

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/automated_exam_paper_gen_sendgrid_test';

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
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
};

const makeMockResponse = ({ status = 202, headers = {}, body = '' }) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: {
    get(key) {
      const lower = String(key).toLowerCase();
      for (const [k, v] of Object.entries(headers)) {
        if (k.toLowerCase() === lower) return v;
      }
      return null;
    },
  },
  async text() {
    return typeof body === 'string' ? body : JSON.stringify(body);
  },
});

const run = async () => {
  console.log('--- Starting SendGrid HTTPS Email Provider Tests ---');

  const originalEnv = {
    NODE_ENV: process.env.NODE_ENV,
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    SENDGRID_API_KEY: process.env.SENDGRID_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
    EMAIL_REPLY_TO: process.env.EMAIL_REPLY_TO,
    EMAIL_REQUEST_TIMEOUT_MS: process.env.EMAIL_REQUEST_TIMEOUT_MS,
    EMAIL_RETRY_BASE_MS: process.env.EMAIL_RETRY_BASE_MS,
  };
  const originalFetch = global.fetch;

  const FAKE_API_KEY = 'SG.fake-test-key-value.secret12345';
  const VERIFIED_SENDER = 'Examportal <noreply@verified-school.edu>';
  const REPLY_TO = 'support@verified-school.edu';

  process.env.EMAIL_PROVIDER = 'sendgrid';
  process.env.SENDGRID_API_KEY = FAKE_API_KEY;
  process.env.EMAIL_FROM = VERIFIED_SENDER;
  process.env.EMAIL_REPLY_TO = REPLY_TO;
  process.env.EMAIL_RETRY_BASE_MS = '10';
  process.env.EMAIL_REQUEST_TIMEOUT_MS = '120';

  setTestTransporter(null);
  setTestSendGridSender(null);

  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.db.dropDatabase();

  const passHash = await User.hashPassword('Admin@123456');
  const admin = await User.create({
    name: 'Admin User',
    email: 'admin@sgtest.edu',
    passwordHash: passHash,
    role: 'admin',
    approvalStatus: 'approved',
    accountStatus: 'active',
  });
  await SystemSetting.create({ key: 'global', emailNotificationsEnabled: true, updatedBy: admin._id });

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}/api`;

  let sgMode = 'ok'; // ok | 401 | 403 | 400_unverified | 429_flaky2 | 500_always | timeout
  let sgCallCount = 0;
  const capturedPayloads = [];

  global.fetch = async (url, options = {}) => {
    // Pass local Express API test HTTP calls directly to native fetch
    if (String(url).startsWith(baseUrl)) {
      return originalFetch(url, options);
    }

    assert.strictEqual(url, SENDGRID_API_URL);
    assert.strictEqual(options.method, 'POST');
    assert.strictEqual(options.headers.Authorization, `Bearer ${FAKE_API_KEY}`);
    assert.strictEqual(options.headers['Content-Type'], 'application/json');

    sgCallCount += 1;
    const parsedBody = JSON.parse(options.body);
    capturedPayloads.push(parsedBody);

    if (sgMode === 'timeout') {
      return new Promise((_resolve, reject) => {
        if (options.signal) {
          options.signal.addEventListener('abort', () => {
            const err = new Error('The operation was aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }
      });
    }

    if (sgMode === '401') {
      return makeMockResponse({
        status: 401,
        body: { errors: [{ message: `Invalid authorization token ${FAKE_API_KEY}` }] },
      });
    }

    if (sgMode === '403') {
      return makeMockResponse({
        status: 403,
        body: { errors: [{ message: 'API key lacks mail.send permission' }] },
      });
    }

    if (sgMode === '400_unverified') {
      return makeMockResponse({
        status: 400,
        body: {
          errors: [
            {
              message: 'The from address does not match a verified Sender Identity.',
              field: 'from.email',
            },
          ],
        },
      });
    }

    if (sgMode === '429_flaky2') {
      if (sgCallCount <= 2) {
        return makeMockResponse({
          status: 429,
          body: { errors: [{ message: 'Too many requests' }] },
        });
      }
      return makeMockResponse({
        status: 202,
        headers: { 'x-message-id': `sg-msg-retry-${sgCallCount}` },
      });
    }

    if (sgMode === '500_always') {
      return makeMockResponse({
        status: 500,
        body: { errors: [{ message: 'Internal SendGrid error' }] },
      });
    }

    return makeMockResponse({
      status: 202,
      headers: { 'x-message-id': `sg-msg-${sgCallCount}` },
    });
  };

  try {
    const adminToken = (await req('POST', '/auth/login', { body: { email: 'admin@sgtest.edu', password: 'Admin@123456' } })).data.token;

    // 1. Successful HTTP 202 acceptance + payload + reply_to + x-message-id
    sgMode = 'ok';
    sgCallCount = 0;
    const logOk = await sendEmail({
      senderId: admin._id,
      recipientEmail: 'teacher.one@example.com',
      recipientName: 'Teacher One',
      title: 'SendGrid 202 Test',
      message: 'Testing HTTPS delivery over port 443.',
      template: 'welcomeEmail',
    });
    assert.strictEqual(logOk.status, 'sent');
    assert.strictEqual(logOk.attempts, 1);
    assert.ok(logOk.smtpResponse.includes('202 Accepted by SendGrid API'));
    assert.strictEqual(logOk.messageId, 'sg-msg-1');
    const lastPayload = capturedPayloads[capturedPayloads.length - 1];
    assert.strictEqual(lastPayload.from.email, 'noreply@verified-school.edu');
    assert.strictEqual(lastPayload.from.name, 'Examportal');
    assert.strictEqual(lastPayload.reply_to.email, REPLY_TO);
    assert.strictEqual(lastPayload.personalizations[0].to[0].email, 'teacher.one@example.com');
    assert.strictEqual(lastPayload.content[0].type, 'text/plain');
    assert.strictEqual(lastPayload.content[1].type, 'text/html');
    console.log('[PASS] 1. SendGrid HTTP 202 acceptance, payload, reply_to & EmailLog verified');

    // 2. Invalid API key (401 & 403): no repeated retries, secret scrubbed from logs/messages
    sgMode = '401';
    sgCallCount = 0;
    const log401 = await sendEmail({
      recipientEmail: 'auth401@example.com',
      title: 'Auth 401 Test',
      message: 'Invalid key test.',
    });
    assert.strictEqual(log401.status, 'failed');
    assert.strictEqual(log401.attempts, 1, '401 should NOT retry repeatedly');
    assert.strictEqual(log401.errorCode, 'SENDGRID_AUTH_ERROR');
    assert.ok(!log401.errorMessage.includes(FAKE_API_KEY), 'API key must NEVER appear in errorMessage');
    const job401 = await EmailQueueJob.findOne({ emailLogId: log401._id }).lean();
    assert.strictEqual(job401.permanentFailure, true);

    sgMode = '403';
    sgCallCount = 0;
    const testRes403 = await req('POST', '/admin/email/test', {
      token: adminToken,
      body: { testEmail: 'check403@example.com' },
    });
    assert.strictEqual(testRes403.status, 400);
    assert.ok(!JSON.stringify(testRes403.data).includes(FAKE_API_KEY));
    assert.strictEqual(testRes403.data.emailLog.errorCode, 'SENDGRID_AUTH_ERROR');
    console.log('[PASS] 2. HTTP 401/403 permanent failure handling & secret redaction verified');

    // 3. Unverified sender / HTTP 400 handling
    sgMode = '400_unverified';
    sgCallCount = 0;
    const log400 = await sendEmail({
      recipientEmail: 'sender400@example.com',
      title: 'Unverified Sender Test',
      message: 'Sender check.',
    });
    assert.strictEqual(log400.status, 'failed');
    assert.strictEqual(log400.attempts, 1, '400 should NOT retry');
    assert.strictEqual(log400.errorCode, 'SENDGRID_UNVERIFIED_SENDER');
    assert.ok(log400.errorMessage.toLowerCase().includes('verified'));
    console.log('[PASS] 3. Unverified sender (HTTP 400) error handling verified');

    // 4. Rate limit (429) retries and recovers on attempt 3
    sgMode = '429_flaky2';
    sgCallCount = 0;
    const log429 = await sendEmail({
      recipientEmail: 'ratelimit@example.com',
      title: 'Rate Limit Retry Test',
      message: 'Should succeed after 2 429 responses.',
    });
    assert.strictEqual(log429.status, 'sent');
    assert.strictEqual(log429.attempts, 3);
    assert.strictEqual(log429.attemptHistory.length, 3);
    assert.strictEqual(log429.attemptHistory[0].errorCode, 'SENDGRID_RATE_LIMIT');

    // 500 exhausts retries -> failed after 3 attempts
    sgMode = '500_always';
    sgCallCount = 0;
    const log500 = await sendEmail({
      recipientEmail: 'server500@example.com',
      title: 'Provider 500 Test',
      message: 'Provider unavailable.',
    });
    assert.strictEqual(log500.status, 'failed');
    assert.strictEqual(log500.attempts, 3);
    assert.strictEqual(log500.errorCode, 'SENDGRID_SERVER_ERROR');
    console.log('[PASS] 4. HTTP 429 retry recovery & HTTP 500 max-attempt failure verified');

    // 5. Timeout handling via AbortController + manual Admin Retry API
    sgMode = 'timeout';
    sgCallCount = 0;
    const logTimeout = await sendEmail({
      recipientEmail: 'timeout@example.com',
      title: 'Timeout Test',
      message: 'Simulate slow SendGrid API.',
    });
    assert.strictEqual(logTimeout.status, 'failed');
    assert.strictEqual(logTimeout.attempts, 3);
    assert.strictEqual(logTimeout.errorCode, 'ETIMEDOUT');

    sgMode = 'ok';
    const retryRes = await req('POST', `/admin/email-logs/${logTimeout._id}/retry`, { token: adminToken });
    assert.strictEqual(retryRes.status, 200);
    assert.strictEqual(retryRes.data.emailLog.status, 'sent');
    assert.strictEqual(retryRes.data.emailLog.attempts, 4);
    assert.ok(retryRes.data.emailLog.smtpResponse.includes('202 Accepted by SendGrid API'));
    console.log('[PASS] 5. Timeout AbortController handling & Admin manual retry verified');

    // 6. Missing config & production SMTP blocking (no silent SMTP fallback)
    process.env.SENDGRID_API_KEY = '';
    const missingCfgStatus = await verifyEmailConfiguration();
    assert.strictEqual(missingCfgStatus.configured, false);
    assert.strictEqual(missingCfgStatus.errorCode, 'EMAIL_CONFIG_MISSING');
    const missingLog = await sendEmail({
      recipientEmail: 'missing@example.com',
      title: 'Missing API Key Test',
      message: 'Should fail cleanly.',
    });
    assert.strictEqual(missingLog.status, 'failed');
    assert.strictEqual(missingLog.errorCode, 'SENDGRID_NOT_CONFIGURED');

    process.env.NODE_ENV = 'production';
    process.env.EMAIL_PROVIDER = 'smtp';
    const prodSmtpStatus = await verifyEmailConfiguration();
    assert.strictEqual(prodSmtpStatus.configured, false);
    assert.strictEqual(prodSmtpStatus.errorCode, 'SMTP_DISABLED_IN_PRODUCTION');

    // Restore SendGrid test env for workflow tests
    process.env.NODE_ENV = 'test';
    process.env.EMAIL_PROVIDER = 'sendgrid';
    process.env.SENDGRID_API_KEY = FAKE_API_KEY;
    console.log('[PASS] 6. Missing config error & production SMTP block verified');

    // 7. Admin Test Email Configuration endpoint returns provider acceptance message
    sgMode = 'ok';
    const testOkRes = await req('POST', '/admin/email/test', {
      token: adminToken,
      body: { testEmail: 'verify-admin@example.com' },
    });
    assert.strictEqual(testOkRes.status, 200);
    assert.strictEqual(testOkRes.data.provider.provider, 'sendgrid');
    assert.ok(testOkRes.data.message.includes('accepted by provider'));
    console.log('[PASS] 7. Admin Test Email Configuration endpoint verified');

    // 8. Department account creation workflow sends email via SendGrid
    const deptCreateRes = await req('POST', '/admin/departments', {
      token: adminToken,
      body: {
        name: 'Information Technology',
        code: 'IT',
        accountName: 'IT Coordinator',
        accountEmail: 'it.dept@sgtest.edu',
        accountPassword: 'DeptPass@123',
      },
    });
    assert.strictEqual(deptCreateRes.status, 201);
    const deptEmailLog = await EmailLog.findOne({ recipientEmail: 'it.dept@sgtest.edu' }).lean();
    assert.ok(deptEmailLog, 'Department creation email log should exist');
    assert.strictEqual(deptEmailLog.status, 'sent');
    assert.ok(deptEmailLog.smtpResponse.includes('202 Accepted by SendGrid API'));
    console.log('[PASS] 8. Department account creation email workflow via SendGrid verified');

    // 9. Teacher account creation workflow sends email via SendGrid
    const deptToken = (await req('POST', '/auth/login', { body: { email: 'it.dept@sgtest.edu', password: 'DeptPass@123' } })).data.token;
    const teacherCreateRes = await req('POST', '/department/teachers', {
      token: deptToken,
      body: {
        name: 'Prof. SendGrid',
        email: 'prof.sg@sgtest.edu',
        password: 'Teacher@123',
        employeeId: 'EMP-SG-01',
        designation: 'Assistant Professor',
      },
    });
    assert.strictEqual(teacherCreateRes.status, 201);
    const teacherEmailLog = await EmailLog.findOne({ recipientEmail: 'prof.sg@sgtest.edu' }).lean();
    assert.ok(teacherEmailLog, 'Teacher creation email log should exist');
    assert.strictEqual(teacherEmailLog.status, 'sent');
    assert.ok(teacherEmailLog.smtpResponse.includes('202 Accepted by SendGrid API'));
    console.log('[PASS] 9. Teacher account creation email workflow via SendGrid verified');

    // 10. Password reset email workflow sends email via SendGrid
    const forgotRes = await req('POST', '/auth/forgot-password', {
      body: { email: 'prof.sg@sgtest.edu' },
    });
    assert.strictEqual(forgotRes.status, 200);
    const resetLogs = await EmailLog.find({ recipientEmail: 'prof.sg@sgtest.edu', subject: /Password Reset Request/i }).lean();
    assert.strictEqual(resetLogs.length, 1);
    assert.strictEqual(resetLogs[0].status, 'sent');
    console.log('[PASS] 10. Password reset email workflow via SendGrid verified');

    console.log('--- ALL 10 SENDGRID EMAIL TESTS PASSED ---');
  } finally {
    global.fetch = originalFetch;
    setTestTransporter(null);
    setTestSendGridSender(null);
    for (const [k, v] of Object.entries(originalEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
};

run().catch(async (err) => {
  console.error('SENDGRID EMAIL TESTS FAILED:', err);
  try {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  } catch {
    // ignore cleanup errors
  }
  process.exit(1);
});
