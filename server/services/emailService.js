const EmailLog = require('../models/EmailLog');
const EmailQueueJob = require('../models/EmailQueueJob');
const { getTransporter, getFromAddress, getEmailMode } = require('../config/mailer');
const { renderEmailTemplate } = require('./emailTemplateService');
const { EMAIL_REGEX } = require('../utils/validators');

const sanitizeErrorMessage = (err) => {
  if (!err) return 'Email delivery failed.';
  const msg = String(err.message || 'Email delivery failed.');
  return msg.replace(/password|pass|secret|token/gi, '***').slice(0, 250);
};

const isPermanentAuthError = (err) => {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  return code === 'EAUTH' || /535|invalid login|username and password not accepted/i.test(msg);
};

/**
 * Send an email with validation, idempotency deduplication, persistent queue job tracking,
 * attempt-level logging, exponential backoff retries (max 3), and EmailLog persistence.
 */
const sendEmail = async ({
  notificationId = null,
  senderId = null,
  recipientEmail,
  recipientId = null,
  recipientName = 'User',
  recipientRole = '',
  departmentId = null,
  template = 'welcomeEmail',
  templateData = {},
  title,
  message,
  ctaUrl = '/login',
  relatedEntityType = '',
  relatedEntityId = null,
  eventKey = '',
  idempotencyKey = '',
  attachments = [],
  maxAttempts = 3,
}) => {
  const email = String(recipientEmail || '').toLowerCase().trim();
  const dedupKey = idempotencyKey || eventKey;

  if (!email || !EMAIL_REGEX.test(email)) {
    return EmailLog.create({
      notificationId,
      senderId,
      recipientEmail: email || 'invalid@unknown',
      recipientId,
      departmentId,
      subject: title || 'Notification',
      template,
      relatedEntityType,
      relatedEntityId,
      eventKey,
      idempotencyKey: dedupKey,
      bodySummary: String(message || '').slice(0, 300),
      status: 'failed',
      attempts: 1,
      attemptHistory: [
        {
          attempt: 1,
          status: 'failed',
          errorCode: 'INVALID_EMAIL',
          errorMessage: 'Invalid recipient email address.',
          timestamp: new Date(),
        },
      ],
      errorCode: 'INVALID_EMAIL',
      errorMessage: 'Invalid recipient email address.',
    });
  }

  // Duplicate email prevention via idempotencyKey / eventKey
  if (dedupKey) {
    const existing = await EmailLog.findOne({
      recipientEmail: email,
      $or: [{ eventKey: dedupKey }, { idempotencyKey: dedupKey }],
      status: { $in: ['sent', 'logged_dev'] },
    }).lean();
    if (existing) {
      return existing;
    }
  }

  const rendered = await renderEmailTemplate(template, {
    recipientName,
    teacherName: recipientName,
    title,
    message,
    description: message,
    ctaUrl,
    ...templateData,
  });

  const hasAttachment = Array.isArray(attachments) && attachments.length > 0;
  const attachmentPath = hasAttachment ? attachments[0].path || '' : '';
  const mode = getEmailMode();
  const transporter = getTransporter();
  const totalAttempts = Math.min(3, Math.max(1, Number(maxAttempts) || 3));

  const queueJob = await EmailQueueJob.create({
    idempotencyKey: dedupKey,
    payload: {
      recipientEmail: email,
      subject: rendered.subject,
      template,
      relatedEntityType,
      relatedEntityId,
    },
    status: 'pending',
    maxAttempts: totalAttempts,
  });

  // Explicit development fallback only when in dev mode without SMTP credentials
  if (!transporter && mode === 'dev') {
    const log = await EmailLog.create({
      notificationId,
      senderId,
      recipientEmail: email,
      recipientName,
      recipientRole,
      recipientId,
      departmentId,
      subject: rendered.subject,
      template,
      relatedEntityType,
      relatedEntityId,
      eventKey,
      idempotencyKey: dedupKey,
      bodySummary: String(message || '').slice(0, 300),
      hasAttachment,
      attachmentPath,
      status: 'logged_dev',
      attempts: 1,
      attemptHistory: [
        {
          attempt: 1,
          status: 'logged_dev',
          smtpResponse: 'Development mock mode (SMTP not configured)',
          timestamp: new Date(),
        },
      ],
      smtpResponse: 'Development mock mode (SMTP not configured)',
      messageId: `dev-${Date.now()}-${Math.round(Math.random() * 1e4)}`,
    });
    queueJob.emailLogId = log._id;
    queueJob.status = 'completed';
    queueJob.attempts = 1;
    await queueJob.save();
    return log;
  }

  // Production (or explicit EMAIL_MODE=smtp) without SMTP configured must fail clearly
  if (!transporter) {
    const errMsg = 'SMTP is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS in server/.env.';
    const log = await EmailLog.create({
      notificationId,
      senderId,
      recipientEmail: email,
      recipientName,
      recipientRole,
      recipientId,
      departmentId,
      subject: rendered.subject,
      template,
      relatedEntityType,
      relatedEntityId,
      eventKey,
      idempotencyKey: dedupKey,
      bodySummary: String(message || '').slice(0, 300),
      hasAttachment,
      attachmentPath,
      status: 'failed',
      attempts: 1,
      attemptHistory: [
        {
          attempt: 1,
          status: 'failed',
          errorCode: 'SMTP_NOT_CONFIGURED',
          errorMessage: errMsg,
          timestamp: new Date(),
        },
      ],
      errorCode: 'SMTP_NOT_CONFIGURED',
      errorMessage: errMsg,
    });
    queueJob.emailLogId = log._id;
    queueJob.status = 'failed';
    queueJob.permanentFailure = true;
    queueJob.attempts = 1;
    queueJob.lastError = errMsg;
    await queueJob.save();
    return log;
  }

  // Create queued log entry before attempting SMTP delivery
  const log = await EmailLog.create({
    notificationId,
    senderId,
    recipientEmail: email,
    recipientName,
    recipientRole,
    recipientId,
    departmentId,
    subject: rendered.subject,
    template,
    relatedEntityType,
    relatedEntityId,
    eventKey,
    idempotencyKey: dedupKey,
    bodySummary: String(message || '').slice(0, 300),
    hasAttachment,
    attachmentPath,
    status: 'queued',
    attempts: 0,
  });

  queueJob.emailLogId = log._id;
  queueJob.status = 'processing';
  await queueJob.save();

  let lastError = null;

  for (let attempt = 1; attempt <= totalAttempts; attempt++) {
    log.status = attempt === 1 ? 'sending' : 'retrying';
    log.attempts = attempt;
    await log.save();

    try {
      const info = await transporter.sendMail({
        from: getFromAddress(),
        to: email,
        subject: rendered.subject,
        text: rendered.text,
        html: rendered.html,
        attachments,
      });

      const smtpResponse = String(info?.response || '250 Accepted').slice(0, 250);
      log.status = 'sent';
      log.smtpResponse = smtpResponse;
      log.messageId = info?.messageId || '';
      log.errorCode = '';
      log.errorMessage = '';
      log.nextRetryAt = null;
      log.sentAt = new Date();
      log.attemptHistory.push({
        attempt,
        status: 'sent',
        smtpResponse,
        timestamp: new Date(),
      });
      await log.save();

      queueJob.status = 'completed';
      queueJob.attempts = attempt;
      queueJob.lastError = '';
      await queueJob.save();
      return log;
    } catch (err) {
      lastError = err;
      const errCode = String(err?.code || 'SMTP_ERROR');
      const errMsg = sanitizeErrorMessage(err);
      log.attemptHistory.push({
        attempt,
        status: 'failed',
        errorCode: errCode,
        errorMessage: errMsg,
        timestamp: new Date(),
      });

      if (isPermanentAuthError(err)) {
        queueJob.permanentFailure = true;
        break;
      }

      if (attempt < totalAttempts) {
        const backoffMs = 50 * Math.pow(2, attempt - 1);
        log.status = 'retrying';
        log.nextRetryAt = new Date(Date.now() + backoffMs);
        await log.save();
        await new Promise((r) => setTimeout(r, backoffMs));
      }
    }
  }

  log.status = 'failed';
  log.nextRetryAt = null;
  log.errorCode = String(lastError?.code || 'SMTP_ERROR');
  log.errorMessage = sanitizeErrorMessage(lastError);
  await log.save();

  queueJob.status = 'failed';
  queueJob.attempts = log.attempts;
  queueJob.lastError = log.errorMessage;
  await queueJob.save();

  return log;
};

/**
 * Retry a previously failed EmailLog entry.
 */
const retryFailedEmailLog = async (logId) => {
  const log = await EmailLog.findById(logId);
  if (!log) return null;
  if (log.status === 'sent') return log;

  const mode = getEmailMode();
  const transporter = getTransporter();
  if (!transporter && mode === 'dev') {
    const nextAttempt = (log.attempts || 0) + 1;
    log.attempts = nextAttempt;
    log.status = 'logged_dev';
    log.errorCode = '';
    log.errorMessage = '';
    log.smtpResponse = 'Development mock mode (SMTP not configured)';
    log.messageId = `dev-retry-${Date.now()}`;
    log.sentAt = new Date();
    log.attemptHistory.push({
      attempt: nextAttempt,
      status: 'logged_dev',
      smtpResponse: log.smtpResponse,
      timestamp: new Date(),
    });
    await log.save();
    return log;
  }

  if (!transporter) {
    const nextAttempt = (log.attempts || 0) + 1;
    log.attempts = nextAttempt;
    log.status = 'failed';
    log.errorCode = 'SMTP_NOT_CONFIGURED';
    log.errorMessage = 'SMTP is not configured in server/.env.';
    log.attemptHistory.push({
      attempt: nextAttempt,
      status: 'failed',
      errorCode: 'SMTP_NOT_CONFIGURED',
      errorMessage: log.errorMessage,
      timestamp: new Date(),
    });
    await log.save();
    return log;
  }

  const rendered = await renderEmailTemplate(log.template || 'welcomeEmail', {
    recipientName: 'User',
    title: log.subject,
    message: log.bodySummary || log.subject,
  });

  const nextAttempt = (log.attempts || 0) + 1;
  log.attempts = nextAttempt;
  log.status = 'retrying';
  await log.save();

  try {
    const info = await transporter.sendMail({
      from: getFromAddress(),
      to: log.recipientEmail,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
    });
    const smtpResponse = String(info?.response || '250 Accepted').slice(0, 250);
    log.status = 'sent';
    log.smtpResponse = smtpResponse;
    log.errorCode = '';
    log.errorMessage = '';
    log.messageId = info?.messageId || '';
    log.sentAt = new Date();
    log.attemptHistory.push({
      attempt: nextAttempt,
      status: 'sent',
      smtpResponse,
      timestamp: new Date(),
    });
    await log.save();
  } catch (err) {
    log.status = 'failed';
    log.errorCode = String(err?.code || 'SMTP_ERROR');
    log.errorMessage = sanitizeErrorMessage(err);
    log.attemptHistory.push({
      attempt: nextAttempt,
      status: 'failed',
      errorCode: log.errorCode,
      errorMessage: log.errorMessage,
      timestamp: new Date(),
    });
    await log.save();
  }
  return log;
};

module.exports = { sendEmail, retryFailedEmailLog };
