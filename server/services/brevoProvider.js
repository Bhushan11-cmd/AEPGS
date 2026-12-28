const fs = require('fs');
const path = require('path');

const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';
const DEFAULT_TIMEOUT_MS = 15000;

const parseEmailAddress = (raw = '', fallbackName = '') => {
  const input = String(raw || '').trim();
  if (!input) return { email: '', name: fallbackName || '' };

  const match = input.match(/^(.*?)\s*<([^<>@\s]+@[^<>@\s]+\.[^<>@\s]+)>$/);
  if (match) {
    const cleanName = match[1].trim().replace(/^["']|["']$/g, '');
    return {
      email: match[2].trim().toLowerCase(),
      name: cleanName || fallbackName || '',
    };
  }

  return {
    email: input.toLowerCase(),
    name: fallbackName || '',
  };
};

const sanitizeSecrets = (raw = '') => {
  let msg = String(raw || '');
  const brevoKey = (process.env.BREVO_API_KEY || '').trim();
  const sgKey = (process.env.SENDGRID_API_KEY || '').trim();
  const smtpPass = (process.env.SMTP_PASS || process.env.EMAIL_PASS || '').trim();
  if (brevoKey) msg = msg.split(brevoKey).join('[REDACTED]');
  if (sgKey) msg = msg.split(sgKey).join('[REDACTED]');
  if (smtpPass) msg = msg.split(smtpPass).join('[REDACTED]');
  msg = msg
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/xkeysib-[A-Za-z0-9._-]+/gi, '[REDACTED_BREVO_KEY]')
    .replace(/SG\.[A-Za-z0-9._-]+/g, '[REDACTED_SENDGRID_KEY]')
    .replace(/(password|pass|api[-_]?key|token|secret)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]');
  return msg;
};

const stripHtmlFallback = (html = '') =>
  String(html || '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const encodeBrevoAttachments = (attachments = []) => {
  if (!Array.isArray(attachments) || attachments.length === 0) return [];
  const encoded = [];

  for (const item of attachments) {
    if (!item) continue;
    try {
      let base64Content = '';
      if (Buffer.isBuffer(item.content)) {
        base64Content = item.content.toString('base64');
      } else if (typeof item.content === 'string' && item.content.length > 0) {
        base64Content = item.encoding === 'base64' ? item.content : Buffer.from(item.content).toString('base64');
      } else if (item.path && fs.existsSync(item.path)) {
        base64Content = fs.readFileSync(item.path).toString('base64');
      }

      if (!base64Content) continue;

      encoded.push({
        content: base64Content,
        name: String(item.filename || (item.path ? path.basename(item.path) : 'attachment')).slice(0, 255),
      });
    } catch {
      // Skip unreadable attachment without crashing email construction
    }
  }

  return encoded;
};

const buildBrevoPayload = ({
  to,
  toName = '',
  fromEmail,
  fromName = '',
  replyTo = '',
  subject,
  text = '',
  html = '',
  attachments = [],
}) => {
  const cleanTo = String(to || '').trim().toLowerCase();
  const cleanSubject = String(subject || '').trim();
  const plainText = String(text || '').trim() || stripHtmlFallback(html) || cleanSubject;

  const toEntry = { email: cleanTo };
  if (toName && String(toName).trim()) {
    toEntry.name = String(toName).trim().slice(0, 120);
  }

  const sender = { email: String(fromEmail || '').trim().toLowerCase() };
  if (fromName && String(fromName).trim()) {
    sender.name = String(fromName).trim().slice(0, 120);
  }

  const payload = {
    sender,
    to: [toEntry],
    subject: cleanSubject,
    textContent: plainText,
  };

  if (html && String(html).trim()) {
    payload.htmlContent = String(html);
  }

  if (replyTo && String(replyTo).trim()) {
    const parsedReplyTo = parseEmailAddress(replyTo);
    if (parsedReplyTo.email) {
      payload.replyTo = parsedReplyTo.name
        ? { email: parsedReplyTo.email, name: parsedReplyTo.name }
        : { email: parsedReplyTo.email };
    }
  }

  const brevoAttachments = encodeBrevoAttachments(attachments);
  if (brevoAttachments.length > 0) {
    payload.attachment = brevoAttachments;
  }

  return payload;
};

const classifyBrevoHttpError = (status, responseText = '', fromEmail = '') => {
  let detail = '';
  let code = '';
  if (responseText) {
    try {
      const parsed = JSON.parse(responseText);
      detail = String(parsed?.message || '');
      code = String(parsed?.code || '');
    } catch {
      detail = String(responseText).slice(0, 220);
    }
  }
  detail = sanitizeSecrets(detail).slice(0, 240);

  if (status === 401 || status === 403 || code === 'unauthorized') {
    return {
      code: 'BREVO_AUTH_ERROR',
      statusCode: status,
      isPermanent: true,
      message: `Brevo authentication failed (HTTP ${status}). Verify BREVO_API_KEY (use a v3 API key starting with xkeysib-).${detail ? ` ${detail}` : ''}`,
    };
  }

  if (status === 400) {
    const isUnverifiedSender = /sender|verified|not\s*valid.*sender|from/i.test(detail);
    if (isUnverifiedSender) {
      return {
        code: 'BREVO_UNVERIFIED_SENDER',
        statusCode: 400,
        isPermanent: true,
        message: `Brevo rejected sender "${fromEmail}": ${detail || 'Sender email is not verified in Brevo Senders.'}`,
      };
    }

    const isRecipientIssue = /invalid.*email|recipient|to/i.test(detail);
    return {
      code: isRecipientIssue ? 'BREVO_INVALID_RECIPIENT' : 'BREVO_BAD_REQUEST',
      statusCode: 400,
      isPermanent: true,
      message: `Brevo rejected email request (HTTP 400)${detail ? `: ${detail}` : '.'}`,
    };
  }

  if (status === 429) {
    return {
      code: 'BREVO_RATE_LIMIT',
      statusCode: 429,
      isPermanent: false,
      message: `Brevo rate limit or daily free quota exceeded (HTTP 429).${detail ? ` ${detail}` : ' Retry scheduled.'}`,
    };
  }

  if (status >= 500) {
    return {
      code: 'BREVO_SERVER_ERROR',
      statusCode: status,
      isPermanent: false,
      message: `Brevo service unavailable (HTTP ${status}).${detail ? ` ${detail}` : ' Retry scheduled.'}`,
    };
  }

  return {
    code: `BREVO_HTTP_${status}`,
    statusCode: status,
    isPermanent: status >= 400 && status < 500,
    message: `Brevo request failed (HTTP ${status})${detail ? `: ${detail}` : '.'}`,
  };
};

const sendViaBrevo = async ({
  apiKey,
  fromEmail,
  fromName = '',
  replyTo = '',
  to,
  toName = '',
  subject,
  text = '',
  html = '',
  attachments = [],
  timeoutMs,
  fetchImpl = global.fetch,
}) => {
  if (typeof fetchImpl !== 'function') {
    const err = new Error('Fetch API is not available in this Node.js runtime.');
    err.code = 'FETCH_UNAVAILABLE';
    err.isPermanent = true;
    throw err;
  }

  const effectiveTimeoutMs = Number(timeoutMs || process.env.EMAIL_REQUEST_TIMEOUT_MS || DEFAULT_TIMEOUT_MS);
  const payload = buildBrevoPayload({
    to,
    toName,
    fromEmail,
    fromName,
    replyTo,
    subject,
    text,
    html,
    attachments,
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), effectiveTimeoutMs);

  let response;
  try {
    response = await fetchImpl(BREVO_API_URL, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': apiKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError' || err?.code === 'ABORT_ERR') {
      const timeoutErr = new Error(`Brevo HTTPS request timed out after ${effectiveTimeoutMs}ms.`);
      timeoutErr.code = 'ETIMEDOUT';
      timeoutErr.isPermanent = false;
      throw timeoutErr;
    }

    const netCode = String(err?.cause?.code || err?.code || 'BREVO_NETWORK_ERROR');
    const netErr = new Error(sanitizeSecrets(err?.message || 'Network error while contacting Brevo API.'));
    netErr.code = netCode;
    netErr.isPermanent = false;
    throw netErr;
  } finally {
    clearTimeout(timer);
  }

  let bodyText = '';
  try {
    bodyText = typeof response.text === 'function' ? await response.text() : '';
  } catch {
    bodyText = '';
  }

  if (response.status === 201 || response.ok) {
    let messageId = '';
    if (bodyText) {
      try {
        const parsed = JSON.parse(bodyText);
        if (parsed?.messageId) messageId = String(parsed.messageId).trim();
      } catch {
        // Ignore parse issues on successful 201 response
      }
    }

    return {
      accepted: true,
      statusCode: response.status,
      provider: 'brevo',
      messageId: messageId || `brevo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      providerResponse: messageId
        ? `201 Created by Brevo API (${messageId})`
        : '201 Created by Brevo API',
    };
  }

  const classified = classifyBrevoHttpError(response.status, bodyText, fromEmail);
  const err = new Error(classified.message);
  err.code = classified.code;
  err.statusCode = classified.statusCode;
  err.isPermanent = classified.isPermanent;
  throw err;
};

module.exports = {
  BREVO_API_URL,
  parseEmailAddress,
  sanitizeSecrets,
  buildBrevoPayload,
  encodeBrevoAttachments,
  classifyBrevoHttpError,
  sendViaBrevo,
};
