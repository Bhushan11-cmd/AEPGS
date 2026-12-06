const escapeHtml = (str = '') =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const renderBaseLayout = ({ title, recipientName = 'User', bodyHtml, ctaLabel, ctaUrl }) => {
  const clientBase = process.env.APP_BASE_URL || process.env.CLIENT_URL || 'http://localhost:5173';
  const safeUrl = ctaUrl ? (ctaUrl.startsWith('http') ? ctaUrl : `${clientBase}${ctaUrl}`) : clientBase;

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Segoe UI,Arial,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
          <tr>
            <td style="background:#1e3a8a;padding:20px 24px;color:#ffffff;">
              <p style="margin:0;font-size:11px;text-transform:uppercase;letter-spacing:1.2px;opacity:0.9;">&#127891; Academic Examination Portal</p>
              <h1 style="margin:4px 0 0;font-size:20px;font-weight:700;">Examportal</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:24px;">
              <h2 style="margin:0 0 12px;font-size:17px;color:#0f172a;">${escapeHtml(title)}</h2>
              <p style="margin:0 0 14px;font-size:14px;line-height:1.6;">Hello <strong>${escapeHtml(recipientName)}</strong>,</p>
              <div style="font-size:14px;line-height:1.6;color:#334155;">${bodyHtml}</div>
              ${
                ctaLabel
                  ? `<div style="margin-top:22px;"><a href="${escapeHtml(safeUrl)}" style="display:inline-block;background:#1e3a8a;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:13px;font-weight:600;">${escapeHtml(ctaLabel)}</a></div>`
                  : ''
              }
            </td>
          </tr>
          <tr>
            <td style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
              Sent by <strong>Examportal</strong> &mdash; Automated Exam Paper Generation System. Please do not reply to this email.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
};

module.exports = { escapeHtml, renderBaseLayout };
