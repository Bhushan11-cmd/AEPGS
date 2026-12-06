const { escapeHtml, renderBaseLayout } = require('./baseLayout');

module.exports = ({ recipientName, title, message, ctaUrl = '/department/papers' }) => {
  const subject = title || 'Exam Paper Batch Submission Update';
  const html = renderBaseLayout({
    title: subject,
    recipientName,
    bodyHtml: `<p style="margin:0 0 10px;">${escapeHtml(message)}</p>
      <p style="margin:0;font-size:12px;color:#64748b;">Examination papers are never attached in unapproved notification emails. Sign in to review securely.</p>`,
    ctaLabel: 'Review Paper Batch',
    ctaUrl,
  });
  const text = `Hello ${recipientName || 'User'},\n\n${message}\n\nAutomated Exam Paper Generation System`;
  return { subject, html, text };
};
