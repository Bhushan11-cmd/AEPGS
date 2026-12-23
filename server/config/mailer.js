const nodemailer = require('nodemailer');

let cachedTransporter = null;
let overrideTransporter = null;

const getSmtpConfig = () => {
  const user = (process.env.SMTP_USER || process.env.EMAIL_USER || '').trim();
  const rawPass = process.env.SMTP_PASS || process.env.EMAIL_PASS || '';
  const host = (process.env.SMTP_HOST || (user && rawPass ? 'smtp.gmail.com' : '')).trim();
  // Gmail App Passwords are often copied with spaces ("abcd efgh ijkl mnop"); strip whitespace for Gmail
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
    baseUrl: process.env.APP_BASE_URL || process.env.CLIENT_URL || 'http://localhost:5173',
  };
};

const isSmtpConfigured = () => {
  const cfg = getSmtpConfig();
  return Boolean(cfg.host && cfg.user && cfg.pass);
};

/**
 * Resolve effective email delivery mode:
 * - 'smtp': real SMTP configured (or test transporter injected)
 * - 'smtp_required': production mode without SMTP credentials (must fail, never mock)
 * - 'dev': development mode without SMTP credentials (logs locally as logged_dev)
 */
const getEmailMode = () => {
  if (overrideTransporter) return 'smtp';
  const explicit = (process.env.EMAIL_MODE || '').toLowerCase().trim();
  if (explicit === 'dev' && process.env.NODE_ENV !== 'production') return 'dev';
  if (isSmtpConfigured()) return 'smtp';
  if (process.env.NODE_ENV === 'production' || explicit === 'smtp') return 'smtp_required';
  return 'dev';
};

const getFromAddress = () => {
  if (process.env.SMTP_FROM) return process.env.SMTP_FROM;
  if (process.env.EMAIL_FROM) return process.env.EMAIL_FROM;
  const cfg = getSmtpConfig();
  return `"${cfg.fromName}" <${cfg.fromEmail}>`;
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
    auth: { user: cfg.user, pass: cfg.pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
  });
  return cachedTransporter;
};

/**
 * Allow injecting a mocked or Ethereal transporter in automated tests without modifying production code paths.
 */
const setTestTransporter = (customTransporter) => {
  overrideTransporter = customTransporter;
  if (!customTransporter) cachedTransporter = null;
};

const verifySmtpConnection = async () => {
  const mode = getEmailMode();
  const cfg = getSmtpConfig();
  const transporter = getTransporter();

  if (!transporter) {
    return {
      configured: false,
      verified: false,
      mode,
      host: cfg.host || null,
      port: cfg.port || null,
      errorCode: 'SMTP_NOT_CONFIGURED',
      message:
        'SMTP is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS (Gmail App Password), and SMTP_FROM in server/.env.',
    };
  }

  try {
    await transporter.verify();
    return {
      configured: true,
      verified: true,
      mode: 'smtp',
      host: cfg.host,
      port: cfg.port,
      user: cfg.user ? cfg.user.replace(/(^.).*(@.*$)/, '$1***$2') : null,
      message: `SMTP connection verified (${cfg.host}:${cfg.port}).`,
    };
  } catch (err) {
    return {
      configured: true,
      verified: false,
      mode: 'smtp',
      host: cfg.host,
      port: cfg.port,
      errorCode: String(err?.code || 'SMTP_VERIFY_FAILED'),
      message: `SMTP verification failed: ${String(err?.message || 'Unknown SMTP error').slice(0, 220)}`,
    };
  }
};

module.exports = {
  getSmtpConfig,
  isSmtpConfigured,
  getEmailMode,
  getFromAddress,
  getTransporter,
  setTestTransporter,
  verifySmtpConnection,
};
