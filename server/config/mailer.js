const nodemailer = require('nodemailer');
const { EMAIL_REGEX } = require('../utils/validators');
const { parseEmailAddress, sanitizeSecrets } = require('../services/sendgridProvider');

let cachedTransporter = null;
let overrideTransporter = null;
let overrideSendGridSender = null;
let overrideBrevoSender = null;

const getBrevoConfig = () => {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  const rawFrom = (process.env.EMAIL_FROM || '').trim();
  const defaultName = (process.env.EMAIL_FROM_NAME || process.env.SMTP_FROM_NAME || 'Examportal').trim();
  const parsedFrom = parseEmailAddress(rawFrom, defaultName);

  const rawReplyTo = (process.env.EMAIL_REPLY_TO || '').trim();
  const parsedReplyTo = parseEmailAddress(rawReplyTo);

  return {
    apiKey,
    rawFrom,
    fromEmail: parsedFrom.email,
    fromName: parsedFrom.name,
    rawReplyTo,
    replyTo: parsedReplyTo.email,
    replyToValid: !rawReplyTo || EMAIL_REGEX.test(parsedReplyTo.email),
  };
};

const isBrevoConfigured = () => {
  const cfg = getBrevoConfig();
  return Boolean(cfg.apiKey && cfg.fromEmail && EMAIL_REGEX.test(cfg.fromEmail));
};

const getSendGridConfig = () => {
  const apiKey = (process.env.SENDGRID_API_KEY || '').trim();
  const rawFrom = (process.env.EMAIL_FROM || '').trim();
  const defaultName = (process.env.EMAIL_FROM_NAME || process.env.SMTP_FROM_NAME || 'Examportal').trim();
  const parsedFrom = parseEmailAddress(rawFrom, defaultName);

  const rawReplyTo = (process.env.EMAIL_REPLY_TO || '').trim();
  const parsedReplyTo = parseEmailAddress(rawReplyTo);

  return {
    apiKey,
    rawFrom,
    fromEmail: parsedFrom.email,
    fromName: parsedFrom.name,
    rawReplyTo,
    replyTo: parsedReplyTo.email,
    replyToValid: !rawReplyTo || EMAIL_REGEX.test(parsedReplyTo.email),
  };
};

const isSendGridConfigured = () => {
  const cfg = getSendGridConfig();
  return Boolean(cfg.apiKey && cfg.fromEmail && EMAIL_REGEX.test(cfg.fromEmail));
};

const getSmtpConfig = () => {
  const user = (process.env.SMTP_USER || process.env.EMAIL_USER || '').trim();
  const rawPass = process.env.SMTP_PASS || process.env.EMAIL_PASS || '';
  const host = (process.env.SMTP_HOST || (user && rawPass ? 'smtp.gmail.com' : '')).trim();
  const pass = host.toLowerCase() === 'smtp.gmail.com' ? rawPass.replace(/\s+/g, '') : rawPass.trim();
  const port = Number(process.env.SMTP_PORT || (host.toLowerCase() === 'smtp.gmail.com' ? 465 : 587));
  const secure =
    process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE === 'true'
      : port === 465;

  return {
    host,
    port,
    secure,
    user,
    pass,
    fromName: process.env.SMTP_FROM_NAME || 'Examportal',
    fromEmail: process.env.SMTP_FROM_EMAIL || user || 'noreply@examportal.edu',
  };
};

const isSmtpConfigured = () => {
  const cfg = getSmtpConfig();
  return Boolean(cfg.host && cfg.port && cfg.user && cfg.pass);
};

/**
 * Determine active email provider:
 * - 'brevo': Brevo Transactional HTTPS API v3 (port 443, permanent free tier 300/day)
 * - 'sendgrid': SendGrid Mail Send HTTPS API (port 443)
 * - 'smtp': Optional local development SMTP transport
 * - 'dev': Local dev/test log-only fallback when no provider credentials are present
 */
const getEmailProvider = () => {
  if (overrideBrevoSender) return 'brevo';
  if (overrideSendGridSender) return 'sendgrid';
  if (overrideTransporter) return 'smtp';

  const explicit = (process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
  if (explicit) return explicit;

  const legacyMode = (process.env.EMAIL_MODE || '').trim().toLowerCase();
  if (legacyMode === 'smtp') return 'smtp';

  if (process.env.NODE_ENV === 'production') {
    if (isBrevoConfigured()) return 'brevo';
    if (isSendGridConfigured()) return 'sendgrid';
    return 'brevo';
  }

  if (isBrevoConfigured()) return 'brevo';
  if (isSendGridConfigured()) return 'sendgrid';
  if (isSmtpConfigured()) return 'smtp';
  return 'dev';
};

/**
 * Determine active email delivery mode:
 * - 'brevo': Brevo HTTPS API configured (or test Brevo sender injected)
 * - 'brevo_required': Brevo selected or production mode, missing BREVO_API_KEY / EMAIL_FROM
 * - 'sendgrid': SendGrid configured (or test SendGrid sender injected)
 * - 'sendgrid_required': SendGrid selected, missing SENDGRID_API_KEY / EMAIL_FROM
 * - 'smtp': Local dev SMTP configured (or test transporter injected)
 * - 'smtp_required': Explicit EMAIL_PROVIDER=smtp locally without SMTP credentials
 * - 'smtp_disabled_production': SMTP is blocked in production; must use HTTPS API (brevo/sendgrid)
 * - 'invalid_provider': Unsupported EMAIL_PROVIDER value
 * - 'dev': Local development mode without provider credentials (logs locally as logged_dev)
 */
const getEmailMode = () => {
  if (overrideBrevoSender) return 'brevo';
  if (overrideSendGridSender) return 'sendgrid';
  if (overrideTransporter) return 'smtp';

  const provider = getEmailProvider();

  if (provider === 'brevo') {
    return isBrevoConfigured() ? 'brevo' : 'brevo_required';
  }

  if (provider === 'sendgrid') {
    return isSendGridConfigured() ? 'sendgrid' : 'sendgrid_required';
  }

  if (provider === 'smtp') {
    if (process.env.NODE_ENV === 'production') {
      return 'smtp_disabled_production';
    }
    return isSmtpConfigured() ? 'smtp' : 'smtp_required';
  }

  if (provider === 'dev') {
    if (process.env.NODE_ENV === 'production') {
      return 'brevo_required';
    }
    return 'dev';
  }

  return 'invalid_provider';
};

const getFromAddress = () => {
  if (process.env.EMAIL_FROM && process.env.EMAIL_FROM.trim()) {
    const sg = getSendGridConfig();
    return sg.fromName && sg.rawFrom.includes('<') ? sg.rawFrom : sg.fromName ? `${sg.fromName} <${sg.fromEmail}>` : sg.fromEmail;
  }
  if (process.env.SMTP_FROM && process.env.SMTP_FROM.trim()) {
    return process.env.SMTP_FROM.trim();
  }
  const cfg = getSmtpConfig();
  return `${cfg.fromName} <${cfg.fromEmail}>`;
};

const getReplyToAddress = () => {
  const sg = getSendGridConfig();
  return sg.replyTo && EMAIL_REGEX.test(sg.replyTo) ? sg.rawReplyTo : '';
};

const getTransporter = () => {
  if (overrideTransporter) return overrideTransporter;
  if (getEmailMode() !== 'smtp') return null;
  if (cachedTransporter) return cachedTransporter;

  const cfg = getSmtpConfig();
  cachedTransporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    connectionTimeout: Number(process.env.SMTP_CONNECTION_TIMEOUT_MS || 15000),
    greetingTimeout: Number(process.env.SMTP_GREETING_TIMEOUT_MS || 15000),
    socketTimeout: Number(process.env.SMTP_SOCKET_TIMEOUT_MS || 20000),
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
  });

  return cachedTransporter;
};

const setTestTransporter = (customTransporter) => {
  overrideTransporter = customTransporter;
};

const setTestSendGridSender = (customSender) => {
  overrideSendGridSender = customSender;
};

const getTestSendGridSender = () => overrideSendGridSender;

const setTestBrevoSender = (customSender) => {
  overrideBrevoSender = customSender;
};

const getTestBrevoSender = () => overrideBrevoSender;

const verifyEmailConfiguration = async () => {
  const mode = getEmailMode();
  const provider = getEmailProvider();
  const brevoCfg = getBrevoConfig();
  const sgCfg = getSendGridConfig();
  const smtpCfg = getSmtpConfig();

  if (mode === 'brevo') {
    if (!brevoCfg.replyToValid) {
      return {
        configured: false,
        verified: false,
        provider: 'brevo',
        mode,
        errorCode: 'EMAIL_REPLY_TO_INVALID',
        message: 'EMAIL_REPLY_TO is not a valid email address.',
      };
    }

    return {
      configured: true,
      verified: true,
      provider: 'brevo',
      mode: 'brevo',
      endpoint: 'https://api.brevo.com/v3/smtp/email',
      port: 443,
      fromEmail: brevoCfg.fromEmail || 'mocked-test-sender',
      replyTo: brevoCfg.replyTo || null,
      message: `Brevo HTTPS API v3 configured on port 443 (from: ${brevoCfg.fromEmail || 'test sender'}).`,
    };
  }

  if (mode === 'brevo_required') {
    const missing = [];
    if (!brevoCfg.apiKey) missing.push('BREVO_API_KEY');
    if (!brevoCfg.fromEmail) missing.push('EMAIL_FROM');
    else if (!EMAIL_REGEX.test(brevoCfg.fromEmail)) missing.push('valid EMAIL_FROM address');

    return {
      configured: false,
      verified: false,
      provider: 'brevo',
      mode,
      errorCode: 'EMAIL_CONFIG_MISSING',
      message: `Brevo email delivery is not configured. Missing or invalid: ${missing.join(', ')}. Ensure EMAIL_FROM is a verified sender in Brevo.`,
    };
  }

  if (mode === 'sendgrid') {
    if (!sgCfg.replyToValid) {
      return {
        configured: false,
        verified: false,
        provider: 'sendgrid',
        mode,
        errorCode: 'EMAIL_REPLY_TO_INVALID',
        message: 'EMAIL_REPLY_TO is not a valid email address.',
      };
    }

    return {
      configured: true,
      verified: true,
      provider: 'sendgrid',
      mode: 'sendgrid',
      endpoint: 'https://api.sendgrid.com/v3/mail/send',
      port: 443,
      fromEmail: sgCfg.fromEmail || 'mocked-test-sender',
      replyTo: sgCfg.replyTo || null,
      message: `SendGrid HTTPS API configured on port 443 (from: ${sgCfg.fromEmail || 'test sender'}).`,
    };
  }

  if (mode === 'sendgrid_required') {
    const missing = [];
    if (!sgCfg.apiKey) missing.push('SENDGRID_API_KEY');
    if (!sgCfg.fromEmail) missing.push('EMAIL_FROM');
    else if (!EMAIL_REGEX.test(sgCfg.fromEmail)) missing.push('valid EMAIL_FROM address');

    return {
      configured: false,
      verified: false,
      provider: 'sendgrid',
      mode,
      errorCode: 'EMAIL_CONFIG_MISSING',
      message: `SendGrid email delivery is not properly configured. Missing or invalid: ${missing.join(', ')}. Ensure EMAIL_FROM is a verified sender in SendGrid.`,
    };
  }

  if (mode === 'smtp_disabled_production') {
    return {
      configured: false,
      verified: false,
      provider: 'smtp',
      mode,
      errorCode: 'SMTP_DISABLED_IN_PRODUCTION',
      message:
        'SMTP is disabled in production because Render Free blocks outbound SMTP ports 465 and 587. Set EMAIL_PROVIDER=brevo, BREVO_API_KEY, and EMAIL_FROM.',
    };
  }

  if (mode === 'invalid_provider') {
    return {
      configured: false,
      verified: false,
      provider,
      mode,
      errorCode: 'INVALID_EMAIL_PROVIDER',
      message: `Unsupported EMAIL_PROVIDER "${provider}". Supported values: brevo, sendgrid, smtp.`,
    };
  }

  if (mode !== 'smtp') {
    return {
      configured: false,
      verified: false,
      provider,
      mode,
      errorCode: 'EMAIL_NOT_CONFIGURED',
      message:
        'Email provider is not configured. Set EMAIL_PROVIDER=sendgrid, SENDGRID_API_KEY, and EMAIL_FROM (recommended), or configure SMTP_* for local development.',
    };
  }

  const transporter = getTransporter();
  if (!transporter) {
    return {
      configured: false,
      verified: false,
      provider: 'smtp',
      mode,
      errorCode: 'SMTP_TRANSPORTER_UNAVAILABLE',
      message: 'SMTP transporter could not be initialized.',
    };
  }

  try {
    await transporter.verify();
    return {
      configured: true,
      verified: true,
      provider: 'smtp',
      mode: 'smtp',
      host: smtpCfg.host,
      port: smtpCfg.port,
      secure: smtpCfg.secure,
      user: smtpCfg.user,
      message: `SMTP connection verified (${smtpCfg.host}:${smtpCfg.port}).`,
    };
  } catch (err) {
    return {
      configured: true,
      verified: false,
      provider: 'smtp',
      mode: 'smtp',
      host: smtpCfg.host,
      port: smtpCfg.port,
      errorCode: String(err?.code || 'SMTP_VERIFY_FAILED'),
      message: `SMTP verification failed: ${sanitizeSecrets(err?.message || 'Unknown SMTP error').slice(0, 220)}`,
    };
  }
};

// Backward-compatible alias for existing callers and tests
const verifySmtpConnection = verifyEmailConfiguration;

module.exports = {
  getBrevoConfig,
  isBrevoConfigured,
  getSendGridConfig,
  isSendGridConfigured,
  getSmtpConfig,
  isSmtpConfigured,
  getEmailProvider,
  getEmailMode,
  getFromAddress,
  getReplyToAddress,
  getTransporter,
  setTestTransporter,
  setTestSendGridSender,
  getTestSendGridSender,
  setTestBrevoSender,
  getTestBrevoSender,
  verifyEmailConfiguration,
  verifySmtpConnection,
};
