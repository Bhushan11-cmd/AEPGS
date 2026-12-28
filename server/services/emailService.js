const EmailLog = require('../models/EmailLog');
const EmailQueueJob = require('../models/EmailQueueJob');
const {
  getBrevoConfig,
  getSendGridConfig,
  getTransporter,
  getFromAddress,
  getReplyToAddress,
  getEmailMode,
  getEmailProvider,
  getTestSendGridSender,
  getTestBrevoSender,
} = require('../config/mailer');
const { sendViaBrevo } = require('./brevoProvider');
const { sendViaSendGrid, sanitizeSecrets } = require('./sendgridProvider');
const { renderEmailTemplate } = require('./emailTemplateService');
const { EMAIL_REGEX } = require('../utils/validators');

const sanitizeErrorMessage = (err) => {
  if (!err) return 'Email delivery failed.';
  const cleaned = sanitizeSecrets(err.message || 'Email delivery failed.');
  return cleaned.slice(0, 250) || 'Email delivery failed.';
};

const isPermanentAuthError = (err) => {
  if (err?.isPermanent === true) return true;
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  return (
    code === 'EAUTH' ||
    code === 'BREVO_AUTH_ERROR' ||
    code === 'BREVO_UNVERIFIED_SENDER' ||
    code === 'BREVO_BAD_REQUEST' ||
    code === 'BREVO_INVALID_RECIPIENT' ||
    code === 'SENDGRID_AUTH_ERROR' ||
    code === 'SENDGRID_UNVERIFIED_SENDER' ||
    code === 'SENDGRID_BAD_REQUEST' ||
    code === 'SENDGRID_INVALID_RECIPIENT' ||
    /535|invalid login|username and password not accepted/i.test(msg)
  );
};

const buildConfigErrorForMode = (mode) => {
  if (mode === 'brevo_required') {
    const br = getBrevoConfig();
    const missing = [];
    if (!br.apiKey) missing.push('BREVO_API_KEY');
    if (!br.fromEmail || !EMAIL_REGEX.test(br.fromEmail)) missing.push('EMAIL_FROM');
    return {
      errorCode: 'BREVO_NOT_CONFIGURED',
      message: `Brevo is not configured. Set ${missing.join(' and ')} in backend environment variables.`,
    };
  }

  if (mode === 'sendgrid_required') {
    const sg = getSendGridConfig();
    const missing = [];
    if (!sg.apiKey) missing.push('SENDGRID_API_KEY');
    if (!sg.fromEmail || !EMAIL_REGEX.test(sg.fromEmail)) missing.push('EMAIL_FROM');
    return {
      errorCode: 'SENDGRID_NOT_CONFIGURED',
      message: `SendGrid is not configured. Set ${missing.join(' and ')} in backend environment variables.`,
    };
  }

  if (mode === 'smtp_disabled_production') {
    return {
      errorCode: 'SMTP_DISABLED_IN_PRODUCTION',
      message:
        'SMTP delivery is disabled in production on Render Free. Configure EMAIL_PROVIDER=sendgrid with SENDGRID_API_KEY and a verified EMAIL_FROM.',
    };
  }

  if (mode === 'invalid_provider') {
    return {
      errorCode: 'INVALID_EMAIL_PROVIDER',
      message: `Unsupported EMAIL_PROVIDER "${getEmailProvider()}". Supported providers: sendgrid, smtp.`,
    };
  }

  return {
    errorCode: 'SMTP_NOT_CONFIGURED',
    message: 'SMTP is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS for local development, or switch to EMAIL_PROVIDER=sendgrid.',
  };
};

const deliverWithActiveProvider = async ({
  mode,
  recipientEmail,
  recipientName = '',
  subject,
  text,
  html,
  attachments = [],
}) => {
  if (mode === 'brevo') {
    const customSender = getTestBrevoSender();
    if (customSender) {
      return customSender({
        to: recipientEmail,
        toName: recipientName,
        from: getFromAddress(),
        replyTo: getReplyToAddress(),
        subject,
        text,
        html,
        attachments,
      });
    }

    const br = getBrevoConfig();
    return sendViaBrevo({
      apiKey: br.apiKey,
      fromEmail: br.fromEmail,
      fromName: br.fromName,
      replyTo: br.replyTo,
      to: recipientEmail,
      toName: recipientName,
      subject,
      text,
      html,
      attachments,
    });
  }

  if (mode === 'sendgrid') {
    const customSender = getTestSendGridSender();
    if (customSender) {
      return customSender({
        to: recipientEmail,
        toName: recipientName,
        from: getFromAddress(),
        replyTo: getReplyToAddress(),
        subject,
        text,
        html,
        attachments,
      });
    }

    const sg = getSendGridConfig();
    return sendViaSendGrid({
      apiKey: sg.apiKey,
      fromEmail: sg.fromEmail,
      fromName: sg.fromName,
      replyTo: sg.replyTo,
      to: recipientEmail,
      toName: recipientName,
      subject,
      text,
      html,
      attachments,
    });
  }

  const transporter = getTransporter();
  if (!transporter) {
    const err = new Error('Email transport is not initialized.');
    err.code = 'EMAIL_TRANSPORT_UNAVAILABLE';
    err.isPermanent = true;
    throw err;
  }

  const replyTo = getReplyToAddress();
  const info = await transporter.sendMail({
    from: getFromAddress(),
    ...(replyTo ? { replyTo } : {}),
    to: recipientEmail,
    subject,
    text,
    html,
    attachments,
  });

  return {
    accepted: true,
    provider: 'smtp',
    messageId: info?.messageId || '',
    providerResponse: String(info?.response || '250 Accepted').slice(0, 250),
  };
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

  // Explicit development fallback only when in local dev mode without email credentials
  if (mode === 'dev') {
    const devResponse = 'Development mock mode (Email provider not configured)';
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
          smtpResponse: devResponse,
          timestamp: new Date(),
        },
      ],
      smtpResponse: devResponse,
      messageId: `dev-${Date.now()}-${Math.round(Math.random() * 1e4)}`,
    });
    queueJob.emailLogId = log._id;
    queueJob.status = 'completed';
    queueJob.attempts = 1;
    await queueJob.save();
    return log;
  }

  // Missing configuration, invalid provider, or blocked SMTP in production must fail clearly
  if (mode !== 'brevo' && mode !== 'sendgrid' && mode !== 'smtp') {
    const cfgErr = buildConfigErrorForMode(mode);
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
          errorCode: cfgErr.errorCode,
          errorMessage: cfgErr.message,
          timestamp: new Date(),
        },
      ],
      errorCode: cfgErr.errorCode,
      errorMessage: cfgErr.message,
    });
    queueJob.emailLogId = log._id;
    queueJob.status = 'failed';
    queueJob.permanentFailure = true;
    queueJob.attempts = 1;
    queueJob.lastError = cfgErr.message;
    await queueJob.save();
    return log;
  }

  // Create queued log entry before attempting provider delivery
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

  const defaultErrorCode = mode === 'sendgrid' ? 'SENDGRID_ERROR' : 'SMTP_ERROR';
  const retryBaseMs = Number(process.env.EMAIL_RETRY_BASE_MS || 50);
  let lastError = null;

  for (let attempt = 1; attempt <= totalAttempts; attempt++) {
    log.status = attempt === 1 ? 'sending' : 'retrying';
    log.attempts = attempt;
    await log.save();

    try {
      const result = await deliverWithActiveProvider({
        mode,
        recipientEmail: email,
        recipientName,
        subject: rendered.subject,
        text: rendered.text,
        html: rendered.html,
        attachments,
      });

      const providerResponse = String(result?.providerResponse || result?.response || '202 Accepted').slice(0, 250);
      log.status = 'sent';
      log.smtpResponse = providerResponse;
      log.messageId = result?.messageId || '';
      log.errorCode = '';
      log.errorMessage = '';
      log.nextRetryAt = null;
      log.sentAt = new Date();
      log.attemptHistory.push({
        attempt,
        status: 'sent',
        smtpResponse: providerResponse,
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
      const errCode = String(err?.code || defaultErrorCode);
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
        const backoffMs = retryBaseMs * Math.pow(2, attempt - 1);
        log.status = 'retrying';
        log.nextRetryAt = new Date(Date.now() + backoffMs);
        await log.save();
        await new Promise((r) => setTimeout(r, backoffMs));
      }
    }
  }

  log.status = 'failed';
  log.nextRetryAt = null;
  log.errorCode = String(lastError?.code || defaultErrorCode);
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
  if (mode === 'dev') {
    const devResponse = 'Development mock mode (Email provider not configured)';
    const nextAttempt = (log.attempts || 0) + 1;
    log.attempts = nextAttempt;
    log.status = 'logged_dev';
    log.errorCode = '';
    log.errorMessage = '';
    log.smtpResponse = devResponse;
    log.messageId = `dev-retry-${Date.now()}`;
    log.sentAt = new Date();
    log.attemptHistory.push({
      attempt: nextAttempt,
      status: 'logged_dev',
      smtpResponse: devResponse,
      timestamp: new Date(),
    });
    await log.save();
    return log;
  }

  if (mode !== 'sendgrid' && mode !== 'smtp') {
    const cfgErr = buildConfigErrorForMode(mode);
    const nextAttempt = (log.attempts || 0) + 1;
    log.attempts = nextAttempt;
    log.status = 'failed';
    log.errorCode = cfgErr.errorCode;
    log.errorMessage = cfgErr.message;
    log.attemptHistory.push({
      attempt: nextAttempt,
      status: 'failed',
      errorCode: cfgErr.errorCode,
      errorMessage: cfgErr.message,
      timestamp: new Date(),
    });
    await log.save();
    return log;
  }

  const rendered = await renderEmailTemplate(log.template || 'welcomeEmail', {
    recipientName: log.recipientName || 'User',
    teacherName: log.recipientName || 'User',
    title: log.subject,
    message: log.bodySummary || log.subject,
  });

  const nextAttempt = (log.attempts || 0) + 1;
  log.attempts = nextAttempt;
  log.status = 'retrying';
  await log.save();

  const defaultErrorCode = mode === 'sendgrid' ? 'SENDGRID_ERROR' : 'SMTP_ERROR';

  try {
    const result = await deliverWithActiveProvider({
      mode,
      recipientEmail: log.recipientEmail,
      recipientName: log.recipientName || 'User',
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
    });
    const providerResponse = String(result?.providerResponse || result?.response || '202 Accepted').slice(0, 250);
    log.status = 'sent';
    log.smtpResponse = providerResponse;
    log.errorCode = '';
    log.errorMessage = '';
    log.messageId = result?.messageId || '';
    log.sentAt = new Date();
    log.attemptHistory.push({
      attempt: nextAttempt,
      status: 'sent',
      smtpResponse: providerResponse,
      timestamp: new Date(),
    });
    await log.save();
  } catch (err) {
    log.status = 'failed';
    log.errorCode = String(err?.code || defaultErrorCode);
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
