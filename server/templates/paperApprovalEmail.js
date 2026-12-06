const { escapeHtml, renderBaseLayout } = require('./baseLayout');

module.exports = ({ recipientName, title, message, ctaUrl = '/teacher/papers' }) => {
  const subject = title || 'Exam Paper Batch Review Decision';
  const html = renderBaseLayout({
    title: subject,
    recipientName,
    bodyHtml: `<p style="margin:0 0 10px;">${escapeHtml(message)}</p>`,
    ctaLabel: 'View Paper History',
    ctaUrl,
  });
  const text = `Hello ${recipientName || 'User'},\n\n${message}\n\nAutomated Exam Paper Generation System`;
  return { subject, html, text };
};
