const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');

/**
 * Generates an A4 Examination Paper PDF (strictly WITHOUT answers or marking rubrics).
 */
const generatePaperPDF = ({ batch, paperSet, department, subject, pattern }) => {
  return new Promise((resolve, reject) => {
    try {
      const outDir = path.join(__dirname, '..', 'uploads', 'papers');
      if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

      const fileName = `${batch.batchCode}-${paperSet.setName.replace(/\s+/g, '_')}-v${paperSet.version}.pdf`;
      const filePath = path.join(outDir, fileName);

      const doc = new PDFDocument({
        size: 'A4',
        margin: 50,
        bufferPages: true,
        info: {
          Title: `${batch.title} - ${paperSet.setName}`,
          Author: department?.name || 'Academic Department',
        },
      });

      const stream = fs.createWriteStream(filePath);
      doc.pipe(stream);

      // Header Box
      doc
        .font('Helvetica-Bold')
        .fontSize(14)
        .text(batch.institutionName || 'UNIVERSITY EXAMINATION CELL', { align: 'center' });
      doc
        .fontSize(11)
        .text(`Department of ${department?.name || 'Computer Science'}`, { align: 'center' });
      doc.moveDown(0.3);
      doc
        .fontSize(12)
        .text(`${batch.examType || 'Examination'} — ${paperSet.setName}`, { align: 'center' });
      doc.moveDown(0.4);

      // Metadata row
      const examDateStr = batch.examDate
        ? new Date(batch.examDate).toLocaleDateString('en-IN')
        : 'To Be Announced';

      doc.font('Helvetica-Bold').fontSize(10);
      const startY = doc.y;
      doc.text(`Subject: ${subject?.name || ''} (${subject?.code || ''})`, 50, startY, { width: 340 });
      doc.text(`Max Marks: ${paperSet.totalMarks}`, 400, startY, { width: 145, align: 'right' });

      doc.font('Helvetica').fontSize(10);
      const row2Y = startY + 16;
      doc.text(`Date: ${examDateStr}   |   Syllabus: v${batch.syllabusVersion}`, 50, row2Y, { width: 340 });
      doc.text(`Duration: ${paperSet.durationMinutes} Minutes`, 400, row2Y, { width: 145, align: 'right' });

      doc.y = row2Y + 20;
      doc.x = 50;
      doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor('#1e3a8a').lineWidth(1.2).stroke();
      doc.y += 10;

      // General Instructions
      const instructions = pattern?.instructions?.length
        ? pattern.instructions
        : [
            'All sections are compulsory unless specified otherwise.',
            'Figures to the right indicate full marks.',
          ];
      doc.font('Helvetica-Bold').fontSize(10).text('Instructions:', 50, doc.y, { width: 495 });
      doc.font('Helvetica').fontSize(9.5);
      instructions.forEach((inst, idx) => {
        doc.text(`${idx + 1}. ${inst}`, 62, doc.y, { width: 483 });
      });
      doc.y += 12;
      doc.x = 50;

      // Sections & Questions (NO answers or rubrics!)
      paperSet.sections.forEach((sec) => {
        if (doc.y > 670) doc.addPage();

        doc
          .font('Helvetica-Bold')
          .fontSize(11)
          .fillColor('#1e3a8a')
          .text(`${sec.title || `Section ${sec.sectionName}`}  [${sec.totalSectionMarks} Marks]`, 50, doc.y, {
            width: 495,
          });
        doc.fillColor('#000000');

        if (sec.instructions) {
          doc.font('Helvetica-Oblique').fontSize(9.5).text(sec.instructions, 50, doc.y, { width: 495 });
        }
        doc.y += 8;

        sec.questions.forEach((q) => {
          doc.font('Helvetica').fontSize(10);
          const qTextHeight = doc.heightOfString(q.questionText, { width: 410 });
          const optionsHeight = (q.options || []).length * 14;
          if (doc.y + qTextHeight + optionsHeight > 750) {
            doc.addPage();
          }

          const qY = doc.y;
          doc.font('Helvetica-Bold').fontSize(10).text(`${q.questionNumber}.`, 50, qY, { width: 32 });
          doc.font('Helvetica').fontSize(10).text(q.questionText, 82, qY, { width: 410 });
          doc.font('Helvetica-Bold').fontSize(10).text(`[${q.marks}]`, 500, qY, { width: 45, align: 'right' });

          doc.y = qY + Math.max(qTextHeight, 14) + 4;
          doc.x = 50;

          if (q.options && q.options.length > 0) {
            doc.font('Helvetica').fontSize(9.5);
            q.options.forEach((opt, oIdx) => {
              const label = String.fromCharCode(65 + oIdx);
              const optH = doc.heightOfString(`(${label}) ${opt}`, { width: 400 });
              doc.text(`(${label}) ${opt}`, 92, doc.y, { width: 400 });
              doc.y += optH + 2;
            });
          }
          doc.y += 4;
          doc.x = 50;
        });

        doc.y += 8;
        doc.x = 50;
      });

      // Add Page Numbers to all buffered pages without triggering extra page breaks
      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i++) {
        doc.switchToPage(i);
        const origBottom = doc.page.margins.bottom;
        doc.page.margins.bottom = 0;
        doc
          .font('Helvetica')
          .fontSize(8.5)
          .fillColor('#64748b')
          .text(
            `${batch.batchCode} | ${paperSet.setName} | Page ${i + 1} of ${range.count}`,
            50,
            doc.page.height - 32,
            { align: 'center', width: 495, lineBreak: false }
          );
        doc.page.margins.bottom = origBottom;
      }

      doc.end();

      stream.on('finish', () => resolve({ fileName, filePath }));
      stream.on('error', (err) => reject(err));
    } catch (err) {
      reject(err);
    }
  });
};

module.exports = { generatePaperPDF };
