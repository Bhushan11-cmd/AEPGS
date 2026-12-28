const fs = require('fs');
const path = require('path');

const SENDGRID_API_URL = 'https://api.sendgrid.com/v3/mail/send';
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
  const apiKey = (process.env.SENDGRID_API_KEY || '').trim();
  const smtpPass = (process.env.SMTP_PASS || process.env.EMAIL_PASS || '').trim();
  if (brevoKey) msg = msg.split(brevoKey).join('[REDACTED]');
  if (apiKey) msg = msg.split(apiKey).join('[REDACTED]');
  if (smtpPass) msg = msg.split(smtpPass).join('[REDACTED]');
  msg = msg
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/xkeysib-[A-Za-z0-9._-]+/gi, '[REDACTED_BREVO_KEY]')
    .replace(/SG\.[A-Za-z0-9._-]+/g, '[REDACTED_SENDGRID_KEY]')
    .replace(/(password|pass|api[_-]?key|token|secret)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]');
  return msg;
};

const stripHtmlFallback = (html = '') =>
  String(html || '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const encodeSendGridAttachments = (attachments = []) => {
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
        filename: String(item.filename || (item.path ? path.basename(item.path) : 'attachment')).slice(0, 255),
        ...(item.contentType ? { type: item.contentType } : {}),
        disposition: 'attachment',
      });
    } catch {
      // Skip unreadable attachment without crashing email construction
    }
  }

  return encoded;
};

const buildSendGridPayload = ({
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

  const fromEntry = { email: String(fromEmail || '').trim().toLowerCase() };
  if (fromName && String(fromName).trim()) {
    fromEntry.name = String(fromName).trim().slice(0, 120);
  }

  const content = [{ type: 'text/plain', value: plainText }];
  if (html && String(html).trim()) {
    content.push({ type: 'text/html', value: String(html) });
  }

  const payload = {
    personalizations: [
      {
        to: [toEntry],
        subject: cleanSubject,
      },
    ],
    from: fromEntry,
    subject: cleanSubject,
    content,
  };

  if (replyTo && String(replyTo).trim()) {
    const parsedReplyTo = parseEmailAddress(replyTo);
    if (parsedReplyTo.email) {
      payload.reply_to = parsedReplyTo.name
        ? { email: parsedReplyTo.email, name: parsedReplyTo.name }
        : { email: parsedReplyTo.email };
    }
  }

  const sgAttachments = encodeSendGridAttachments(attachments);
  if (sgAttachments.length > 0) {
    payload.attachments = sgAttachments;
  }

  return payload;
};

const classifySendGridHttpError = (status, responseText = '', fromEmail = '') => {
  let detail = '';
  if (responseText) {
    try {
      const parsed = JSON.parse(responseText);
      if (Array.isArray(parsed?.errors)) {
        detail = parsed.errors
          .map((e) => e?.message)
          .filter(Boolean)
          .join('; ');
      } else if (parsed?.message) {
        detail = String(parsed.message);
      }
    } catch {
      detail = String(responseText).slice(0, 220);
    }
  }
  detail = sanitizeSecrets(detail).slice(0, 240);

  if (status === 401 || status === 403) {
    return {
      code: 'SENDGRID_AUTH_ERROR',
      statusCode: status,
      isPermanent: true,
      message: `SendGrid authentication failed (HTTP ${status}). Verify SENDGRID_API_KEY and Mail Send permissions.${detail ? ` ${detail}` : ''}`,
    };
  }

  if (status === 400) {
    const isUnverifiedSender = /sender\s*identity|verified\s*sender|not\s*verified|from\s*address|does\s*not\s*match\s*a\s*verified/i.test(detail);
    if (isUnverifiedSender) {
      return {
        code: 'SENDGRID_UNVERIFIED_SENDER',
        statusCode: 400,
        isPermanent: true,
        message: `SendGrid rejected sender "${fromEmail}": ${detail || 'Sender address is not verified in SendGrid.'}`,
      };
    }

    const isRecipientIssue = /recipient|personalizations\.\d+\.to|invalid.*email/i.test(detail);
    return {
      code: isRecipientIssue ? 'SENDGRID_INVALID_RECIPIENT' : 'SENDGRID_BAD_REQUEST',
      statusCode: 400,
      isPermanent: true,
      message: `SendGrid rejected email request (HTTP 400)${detail ? `: ${detail}` : '.'}`,
    };
  }

  if (status === 429) {
    return {
      code: 'SENDGRID_RATE_LIMIT',
      statusCode: 429,
      isPermanent: false,
      message: `SendGrid rate limit exceeded (HTTP 429).${detail ? ` ${detail}` : ' Retry scheduled.'}`,
    };
  }

  if (status >= 500) {
    return {
      code: 'SENDGRID_SERVER_ERROR',
      statusCode: status,
      isPermanent: false,
      message: `SendGrid service unavailable (HTTP ${status}).${detail ? ` ${detail}` : ' Retry scheduled.'}`,
    };
  }

  return {
    code: `SENDGRID_HTTP_${status}`,
    statusCode: status,
    isPermanent: status >= 400 && status < 500,
    message: `SendGrid request failed (HTTP ${status})${detail ? `: ${detail}` : '.'}`,
  };
};

const sendViaSendGrid = async ({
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
  const payload = buildSendGridPayload({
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
    response = await fetchImpl(SENDGRID_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError' || err?.code === 'ABORT_ERR') {
      const timeoutErr = new Error(`SendGrid HTTPS request timed out after ${effectiveTimeoutMs}ms.`);
      timeoutErr.code = 'ETIMEDOUT';
      timeoutErr.isPermanent = false;
      throw timeoutErr;
    }

    const netCode = String(err?.cause?.code || err?.code || 'SENDGRID_NETWORK_ERROR');
    const netErr = new Error(sanitizeSecrets(err?.message || 'Network error while contacting SendGrid API.'));
    netErr.code = netCode;
    netErr.isPermanent = false;
    throw netErr;
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 202 || response.ok) {
    const xMessageId =
      (typeof response.headers?.get === 'function'
        ? response.headers.get('x-message-id') || response.headers.get('X-Message-Id')
        : response.headers?.['x-message-id']) || '';

    return {
      accepted: true,
      statusCode: response.status,
      provider: 'sendgrid',
      messageId: xMessageId ? String(xMessageId).trim() : `sg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      providerResponse: xMessageId
        ? `202 Accepted by SendGrid API (${String(xMessageId).trim()})`
        : '202 Accepted by SendGrid API',
    };
  }

  let bodyText = '';
  try {
    bodyText = typeof response.text === 'function' ? await response.text() : '';
  } catch {
    bodyText = '';
  }

  const info = classifySendGridHttpError(response.status, bodyText, fromEmail);
  const apiErr = new Error(info.message);
  apiErr.code = info.code;
  apiErr.statusCode = info.statusCode;
  apiErr.isPermanent = info.isPermanent;
  throw apiErr;
};

module.exports = {
  SENDGRID_API_URL,
  DEFAULT_TIMEOUT_MS,
  parseEmailAddress,
  sanitizeSecrets,
  stripHtmlFallback,
  encodeSendGridAttachments,
  buildSendGridPayload,
  classifySendGridHttpError,
  sendViaSendGrid,
};
