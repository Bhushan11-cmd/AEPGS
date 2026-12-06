const { escapeHtml, renderBaseLayout } = require('./baseLayout');

module.exports = ({ recipientName, title, message, ctaUrl = '/login' }) => {
  const subject = title || 'Account Security & Password Notification';
  const html = renderBaseLayout({
    title: subject,
    recipientName,
    bodyHtml: `<p style="margin:0 0 10px;">${escapeHtml(message)}</p>
      <p style="margin:0;font-size:12px;color:#b91c1c;">If you did not initiate this request, please contact your System Administrator immediately.</p>`,
    ctaLabel: 'Go to Portal',
    ctaUrl,
  });
  const text = `Hello ${recipientName || 'User'},\n\n${message}\n\nAutomated Exam Paper Generation System`;
  return { subject, html, text };
};
