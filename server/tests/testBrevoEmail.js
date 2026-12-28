const assert = require('assert');
const {
  BREVO_API_URL,
  buildBrevoPayload,
  sanitizeSecrets,
  classifyBrevoHttpError,
  sendViaBrevo,
} = require('../services/brevoProvider');
const {
  getEmailProvider,
  getEmailMode,
  verifyEmailConfiguration,
  setTestBrevoSender,
} = require('../config/mailer');

async function run() {
  let passed = 0;
  const test = async (name, fn) => {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  // 1. Payload construction with HTML, text fallback, reply-to, and attachment
  await test('buildBrevoPayload includes sender, to, htmlContent, textContent, replyTo, attachment', async () => {
    const payload = buildBrevoPayload({
      to: 'Teacher1@Example.com',
      toName: 'Prof. One',
      fromEmail: 'examportal@example.com',
      fromName: 'Examportal',
      replyTo: 'My Gmail <admin@gmail.com>',
      subject: 'Question Bank Uploaded',
      html: '<h1>Hello</h1><p>World</p>',
      attachments: [{ filename: 'paper.pdf', content: Buffer.from('PDFDATA') }],
    });
    assert.strictEqual(payload.sender.email, 'examportal@example.com');
    assert.strictEqual(payload.sender.name, 'Examportal');
    assert.strictEqual(payload.to[0].email, 'teacher1@example.com');
    assert.strictEqual(payload.to[0].name, 'Prof. One');
    assert.strictEqual(payload.textContent, 'Hello World');
    assert.strictEqual(payload.htmlContent, '<h1>Hello</h1><p>World</p>');
    assert.deepStrictEqual(payload.replyTo, { email: 'admin@gmail.com', name: 'My Gmail' });
    assert.strictEqual(payload.attachment.length, 1);
    assert.strictEqual(payload.attachment[0].name, 'paper.pdf');
    assert.strictEqual(payload.attachment[0].content, Buffer.from('PDFDATA').toString('base64'));
  });

  // 2. Secret sanitization never leaks Brevo keys
  await test('sanitizeSecrets redacts BREVO_API_KEY and xkeysib- tokens', async () => {
    const prev = process.env.BREVO_API_KEY;
    process.env.BREVO_API_KEY = 'xkeysib-supersecretkey12345';
    try {
      const cleaned = sanitizeSecrets('Error calling API with xkeysib-supersecretkey12345 and xkeysib-other999');
      assert.ok(!cleaned.includes('supersecretkey12345'));
      assert.ok(!cleaned.includes('other999'));
      assert.ok(cleaned.includes('[REDACTED]'));
    } finally {
      if (prev === undefined) delete process.env.BREVO_API_KEY;
      else process.env.BREVO_API_KEY = prev;
    }
  });

  // 3. Successful 201 Created response returns messageId
  await test('sendViaBrevo parses HTTP 201 messageId and sends correct headers', async () => {
    let capturedUrl = '';
    let capturedOptions = null;
    const mockFetch = async (url, opts) => {
      capturedUrl = url;
      capturedOptions = opts;
      return {
        status: 201,
        ok: true,
        text: async () => JSON.stringify({ messageId: '<20261228.abc@smtp-relay.mailin.fr>' }),
      };
    };

    const result = await sendViaBrevo({
      apiKey: 'xkeysib-mock',
      fromEmail: 'sender@example.com',
      fromName: 'Examportal',
      to: 'teacher@example.com',
      subject: 'Test',
      html: '<p>Hi</p>',
      fetchImpl: mockFetch,
    });

    assert.strictEqual(capturedUrl, BREVO_API_URL);
    assert.strictEqual(capturedOptions.headers['api-key'], 'xkeysib-mock');
    assert.strictEqual(result.accepted, true);
    assert.strictEqual(result.provider, 'brevo');
    assert.strictEqual(result.messageId, '<20261228.abc@smtp-relay.mailin.fr>');
  });

  // 4. Error classification
  await test('classifyBrevoHttpError maps 401, 400 sender, 429, 500 accurately', async () => {
    const authErr = classifyBrevoHttpError(401, JSON.stringify({ code: 'unauthorized', message: 'Key not found' }), 'a@b.com');
    assert.strictEqual(authErr.code, 'BREVO_AUTH_ERROR');
    assert.strictEqual(authErr.isPermanent, true);

    const senderErr = classifyBrevoHttpError(400, JSON.stringify({ message: 'Sender email not verified' }), 'a@b.com');
    assert.strictEqual(senderErr.code, 'BREVO_UNVERIFIED_SENDER');
    assert.strictEqual(senderErr.isPermanent, true);

    const rateErr = classifyBrevoHttpError(429, JSON.stringify({ message: 'Too many requests' }), 'a@b.com');
    assert.strictEqual(rateErr.code, 'BREVO_RATE_LIMIT');
    assert.strictEqual(rateErr.isPermanent, false);

    const srvErr = classifyBrevoHttpError(503, 'Service unavailable', 'a@b.com');
    assert.strictEqual(srvErr.code, 'BREVO_SERVER_ERROR');
    assert.strictEqual(srvErr.isPermanent, false);
  });

  // 5. Timeout handling returns retryable ETIMEDOUT
  await test('sendViaBrevo aborts on timeout and throws retryable ETIMEDOUT', async () => {
    const mockFetch = async (_url, { signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });

    let caught = null;
    try {
      await sendViaBrevo({
        apiKey: 'xkeysib-mock',
        fromEmail: 'sender@example.com',
        to: 'teacher@example.com',
        subject: 'Timeout test',
        text: 'Hello',
        timeoutMs: 30,
        fetchImpl: mockFetch,
      });
    } catch (err) {
      caught = err;
    }

    assert.ok(caught);
    assert.strictEqual(caught.code, 'ETIMEDOUT');
    assert.strictEqual(caught.isPermanent, false);
  });

  // 6. Mailer config routing for Brevo
  await test('mailer detects brevo mode and verifies configuration cleanly', async () => {
    const prevEnv = {
      EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
      BREVO_API_KEY: process.env.BREVO_API_KEY,
      EMAIL_FROM: process.env.EMAIL_FROM,
      NODE_ENV: process.env.NODE_ENV,
    };

    try {
      process.env.EMAIL_PROVIDER = 'brevo';
      delete process.env.BREVO_API_KEY;
      delete process.env.EMAIL_FROM;
      process.env.NODE_ENV = 'production';
      assert.strictEqual(getEmailProvider(), 'brevo');
      assert.strictEqual(getEmailMode(), 'brevo_required');
      const missingStatus = await verifyEmailConfiguration();
      assert.strictEqual(missingStatus.configured, false);
      assert.strictEqual(missingStatus.errorCode, 'EMAIL_CONFIG_MISSING');

      process.env.BREVO_API_KEY = 'xkeysib-configured-test';
      process.env.EMAIL_FROM = 'Examportal <verified@example.com>';
      assert.strictEqual(getEmailMode(), 'brevo');
      const okStatus = await verifyEmailConfiguration();
      assert.strictEqual(okStatus.configured, true);
      assert.strictEqual(okStatus.verified, true);
      assert.strictEqual(okStatus.provider, 'brevo');
      assert.strictEqual(okStatus.port, 443);

      // SMTP blocked in production
      process.env.EMAIL_PROVIDER = 'smtp';
      assert.strictEqual(getEmailMode(), 'smtp_disabled_production');

      // Test sender hook works
      setTestBrevoSender(async () => ({ accepted: true, provider: 'brevo', messageId: 'mock-id' }));
      assert.strictEqual(getEmailMode(), 'brevo');
      setTestBrevoSender(null);
    } finally {
      Object.entries(prevEnv).forEach(([k, v]) => {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      });
    }
  });

  console.log(`\nAll ${passed}/6 Brevo HTTPS email tests passed.`);
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
