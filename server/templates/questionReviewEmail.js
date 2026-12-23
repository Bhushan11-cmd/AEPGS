const { escapeHtml, renderBaseLayout } = require('./baseLayout');

module.exports = ({ recipientName, title, message, ctaUrl = '/teacher/questions' }) => {
  const subject = title || 'Question Bank Review Update';
  const html = renderBaseLayout({
    title: subject,
    recipientName,
    bodyHtml: `<p style="margin:0 0 10px;">${escapeHtml(message)}</p>
      <p style="margin:0;font-size:12px;color:#64748b;">For security, question contents and answer keys are only accessible inside the authenticated portal.</p>`,
    ctaLabel: 'Open Question Bank',
    ctaUrl,
  });
  const text = `Hello ${recipientName || 'User'},\n\n${message}\n\nAutomated Exam Paper Generation System`;
  return { subject, html, text };
};
