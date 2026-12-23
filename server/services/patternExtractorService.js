const fs = require('fs');
const { extractPdfPages, getGeminiTimeoutMs } = require('./pdfSyllabusExtractor');

const normalize = (val = '') =>
  String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Locates the exact page slice in the syllabus PDF belonging to the selected subject
 * so we NEVER extract another subject's examination scheme accidentally.
 */
const findSubjectPageSlice = (pages = [], subject = {}) => {
  const code = String(subject.code || '').replace(/\s+/g, '').toUpperCase();
  const normName = normalize(subject.name);
  const nameTokens = normName.split(' ').filter((w) => w.length >= 4);

  const courseCodeHeaderRe = /Course\s*Code\s*:\s*([A-Z0-9]{4,14})?/i;

  let startIdx = -1;
  for (let i = 0; i < pages.length; i++) {
    const pText = pages[i].text || '';
    const pNoSpaces = pText.replace(/\s+/g, '').toUpperCase();

    // Skip summary/structure table pages (usually pages 1-8)
    if (i < 6 && pages.length > 20) continue;

    // 1. Exact subject code match on a syllabus page
    if (code && pNoSpaces.includes(code) && /Course\s*Code|Course\s*Title|Course\s*Contents|Module|Unit/i.test(pText)) {
      startIdx = i;
      break;
    }

    // 2. Fallback name match if code is absent or not matched yet
    if (!code && nameTokens.length >= 2) {
      const pNorm = normalize(pText);
      const allFound = nameTokens.every((tok) => pNorm.includes(tok));
      if (allFound && /Course\s*Title|Course\s*Contents|Module|Unit/i.test(pText)) {
        startIdx = i;
        break;
      }
    }
  }

  // Secondary fallback: match subject name even if code exists
  if (startIdx === -1 && nameTokens.length >= 2) {
    for (let i = pages.length > 20 ? 6 : 0; i < pages.length; i++) {
      const pNorm = normalize(pages[i].text || '');
      if (
        nameTokens.every((tok) => pNorm.includes(tok)) &&
        /Course\s*Title|Course\s*Contents|Module|Unit|Format\s+of\s+Theory/i.test(pages[i].text || '')
      ) {
        startIdx = i;
        break;
      }
    }
  }

  if (startIdx === -1) {
    return [];
  }

  // Collect pages forward until the next subject's "Course Code:" header (max 8 pages)
  const slice = [pages[startIdx]];
  for (let j = startIdx + 1; j < pages.length && slice.length < 8; j++) {
    const txt = pages[j].text || '';
    const nextHeader = txt.match(courseCodeHeaderRe);
    if (nextHeader) {
      const foundCode = String(nextHeader[1] || '').toUpperCase();
      if (!code || (foundCode && foundCode !== code) || /Course\s*Title\s*:/i.test(txt)) {
        break;
      }
    }
    slice.push(pages[j]);
  }
  return slice;
};

/**
 * Deterministic parser for NEP 2.0 / university "Format of Theory Question Paper (SEE)" tables.
 * Example lines:
 *   Q1 Attempt All 6 X 1 = 6
 *   Q2 Attempt any 3 out of 4 [Theory + Trace Output] 3 X 2 = 6
 *   Q3 Attempt any 2 out of 3 [Theory + Algorithm] 2 X 3 = 6
 *   Q4 Attempt any 3 out of 5 [Theory + Program] 3 X 4 = 12
 */
const parsePatternStructured = (subjectPages = [], subject = {}) => {
  const sections = [];
  const rawLines = [];
  let patternPageRef = '';
  let durationMinutes = null;
  let declaredTotalMarks = null;
  let examType = '';

  const qRowRe =
    /^(Q\.?\s*\d+[A-Za-z]?)\s+(.*?)\s+(\d+)\s*[xX×*]\s*(\d+(?:\.\d+)?)\s*=\s*(\d+(?:\.\d+)?)\s*$/;

  const inferQuestionType = (desc = '', marksPerQ = 0) => {
    const d = desc.toLowerCase();
    if (d.includes('mcq') || d.includes('multiple choice') || d.includes('objective')) return 'MCQ';
    if (d.includes('numerical') || d.includes('problem')) return 'Numerical';
    if (d.includes('proof')) return 'Proof-Based';
    if (marksPerQ >= 8 || d.includes('long') || d.includes('essay')) return 'Long Answer';
    if (marksPerQ <= 1) return 'MCQ';
    return 'Short Answer';
  };

  for (const page of subjectPages) {
    const lines = String(page.text || '')
      .split('\n')
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    const hasFormatHeading = lines.some((l) =>
      /Format\s+of\s+Theory\s+Question\s+Paper|Question\s+Paper\s+Pattern|Examination\s+Pattern|Paper\s+Pattern/i.test(l)
    );
    if (hasFormatHeading && !patternPageRef) {
      patternPageRef = `p. ${page.pageNumber}`;
    }

    for (const line of lines) {
      // Detect Exam Type
      if (!examType) {
        if (/\bSEE\b|Semester\s+End\s+Exam|End\s+Semester/i.test(line)) {
          examType = 'End Semester Examination (SEE)';
        } else if (/Practical\s+Exam/i.test(line)) {
          examType = 'Practical Examination';
        }
      }

      // Detect Duration (if explicitly stated)
      if (!durationMinutes) {
        const dmHr = line.match(/\bduration\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:hrs?|hours?)\b/i);
        const dmMin = line.match(/\bduration\s*[:\-]?\s*(\d{2,3})\s*(?:mins?|minutes?)\b/i);
        if (dmMin) durationMinutes = Number(dmMin[1]);
        else if (dmHr) durationMinutes = Math.round(Number(dmHr[1]) * 60);
      }

      // Match Q1/Q2/Q3/Q4 rows
      const qm = line.match(qRowRe);
      if (qm) {
        const qName = qm[1].replace(/\s+/g, '').replace('.', '').toUpperCase();
        const desc = qm[2].trim();
        const attempt = Number(qm[3]);
        const marksPerQ = Number(qm[4]);
        const secTotal = Number(qm[5]);

        let available = attempt;
        let selectionType = 'Compulsory';
        const anyOfMatch = desc.match(/any\s+(\d+)\s+(?:out\s+of|of)\s+(\d+)/i);
        if (anyOfMatch) {
          available = Number(anyOfMatch[2]);
          selectionType = available > attempt ? 'Optional' : 'Compulsory';
        } else if (/\bor\b|internal\s+choice/i.test(desc)) {
          selectionType = 'Internal Choice';
        }

        if (!patternPageRef) patternPageRef = `p. ${page.pageNumber}`;
        rawLines.push(line);

        sections.push({
          sectionName: qName,
          title: `Question ${qName}${desc ? ` (${desc})` : ''}`,
          questionType: inferQuestionType(desc, marksPerQ),
          selectionType,
          numQuestions: Math.max(attempt, available),
          compulsoryCount: attempt,
          optionalCount: Math.max(0, available - attempt),
          marksPerQuestion: marksPerQ,
          totalSectionMarks: secTotal,
          instructions: desc,
          internalChoices: selectionType === 'Internal Choice' ? desc : '',
        });
      }
    }
  }

  if (sections.length === 0) {
    return null;
  }

  const computedTotal = sections.reduce((sum, s) => sum + Number(s.compulsoryCount) * Number(s.marksPerQuestion), 0);
  declaredTotalMarks = computedTotal;

  const subjectLabel = subject.name || subject.code || 'Subject';
  return {
    found: true,
    method: 'structured_parser',
    pageRef: patternPageRef || (subjectPages[0] ? `p. ${subjectPages[0].pageNumber}` : ''),
    confidence: 'high',
    confidenceScore: durationMinutes ? 95 : 85,
    rawSnippet: rawLines.join('\n'),
    pattern: {
      name: `${subjectLabel} ${examType || 'Examination'} Pattern`.trim(),
      examType: examType || 'End Semester Examination',
      durationMinutes,
      totalMarks: declaredTotalMarks,
      status: 'draft',
      preventRepeatAcrossSets: true,
      sections,
    },
    warnings: durationMinutes
      ? []
      : ['Examination duration was not explicitly specified in the PDF. Please enter Duration (minutes) manually before saving.'],
  };
};

/**
 * Optional backend-only Gemini AI extraction scoped strictly to the subject's pages.
 */
const parsePatternWithGemini = async (subjectPages = [], subject = {}) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || subjectPages.length === 0) return null;

  const preferredModel = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').replace(/^models\//, '');
  const candidateModels = Array.from(new Set([preferredModel, 'gemini-3.5-flash-lite', 'gemini-flash-latest']));
  const timeoutMs = Math.min(getGeminiTimeoutMs(), 60000);

  const combinedText = subjectPages
    .map((p) => `--- PAGE ${p.pageNumber} ---\n${p.text}`)
    .join('\n\n')
    .slice(0, 30000);

  const prompt = `Extract the official question paper pattern / examination scheme ONLY for the subject "${subject.name || ''}" (code: "${subject.code || ''}") from the pages below.
STRICT RULES:
1. Do NOT invent marks, duration, or sections. If duration is missing, return null.
2. If NO official question paper pattern is present in these pages, return {"found": false}.
3. For optional questions (e.g. "Attempt any 3 out of 4, 3 x 2 = 6"), compulsoryCount=3, numQuestions=4, marksPerQuestion=2, totalSectionMarks=6, selectionType="Optional".
4. Return ONLY valid JSON:
{
  "found": true,
  "pageRef": "p. X",
  "examType": "",
  "durationMinutes": null,
  "totalMarks": 30,
  "rawSnippet": "",
  "sections": [
    {
      "sectionName": "Q1",
      "title": "",
      "questionType": "MCQ | Short Answer | Long Answer | Numerical | Proof-Based",
      "selectionType": "Compulsory | Optional | Internal Choice",
      "numQuestions": 6,
      "compulsoryCount": 6,
      "marksPerQuestion": 1,
      "totalSectionMarks": 6,
      "instructions": "",
      "internalChoices": ""
    }
  ]
}

PAGES:
${combinedText}`;

  for (const model of candidateModels) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
        }),
      });
      if (!response.ok) {
        console.warn(`[Gemini Pattern] Model "${model}" returned HTTP ${response.status}`);
        if (response.status === 404 || response.status === 503) continue;
        throw new Error(`HTTP ${response.status}`);
      }
      const json = await response.json();
      const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const cleaned = raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      const parsed = JSON.parse(cleaned);
      if (!parsed.found || !Array.isArray(parsed.sections) || parsed.sections.length === 0) {
        return { found: false, method: 'gemini_ai', warnings: [] };
      }

      const sections = parsed.sections.map((s) => {
        const comp = Math.max(1, Number(s.compulsoryCount || s.numQuestions || 1));
        const avail = Math.max(comp, Number(s.numQuestions || comp));
        const mpq = Math.max(1, Number(s.marksPerQuestion || 1));
        return {
          sectionName: String(s.sectionName || 'Q1').trim(),
          title: String(s.title || `Question ${s.sectionName || 'Q1'}`).trim(),
          questionType: String(s.questionType || 'Short Answer').trim(),
          selectionType: ['Compulsory', 'Optional', 'Internal Choice'].includes(s.selectionType)
            ? s.selectionType
            : avail > comp
            ? 'Optional'
            : 'Compulsory',
          numQuestions: avail,
          compulsoryCount: comp,
          optionalCount: Math.max(0, avail - comp),
          marksPerQuestion: mpq,
          totalSectionMarks: comp * mpq,
          instructions: String(s.instructions || '').trim(),
          internalChoices: String(s.internalChoices || '').trim(),
        };
      });

      const computedTotal = sections.reduce((sum, s) => sum + s.totalSectionMarks, 0);
      const declared = Number(parsed.totalMarks) || computedTotal;
      const warnings = [];
      if (!parsed.durationMinutes) {
        warnings.push('Examination duration was not explicitly specified in the PDF. Please enter Duration (minutes) manually.');
      }
      if (declared !== computedTotal) {
        warnings.push(`Extracted declared marks (${declared}) differs from calculated section total (${computedTotal}). Please verify before saving.`);
      }

      return {
        found: true,
        method: 'gemini_ai',
        pageRef: parsed.pageRef || (subjectPages[0] ? `p. ${subjectPages[0].pageNumber}` : ''),
        confidence: declared === computedTotal ? 'high' : 'medium',
        confidenceScore: declared === computedTotal ? (parsed.durationMinutes ? 95 : 85) : 70,
        rawSnippet: parsed.rawSnippet || '',
        pattern: {
          name: `${subject.name || subject.code || 'Subject'} ${parsed.examType || 'Examination'} Pattern`.trim(),
          examType: parsed.examType || 'End Semester Examination',
          durationMinutes: parsed.durationMinutes ? Number(parsed.durationMinutes) : null,
          totalMarks: declared,
          status: 'draft',
          preventRepeatAcrossSets: true,
          sections,
        },
        warnings,
      };
    } catch (err) {
      if (err.name === 'AbortError') {
        console.warn(`[Gemini Pattern] Model "${model}" timed out.`);
      }
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
};

/**
 * Main entry point: locates subject pages in syllabus PDF, tries Gemini AI first,
 * falls back cleanly to deterministic NEP 2.0 pattern parser. Never invents official data.
 */
const detectPaperPatternFromPdf = async ({ filePath, subject }) => {
  if (!filePath || !fs.existsSync(filePath)) {
    return {
      found: false,
      method: 'none',
      message: 'No uploaded syllabus PDF is linked to this syllabus version.',
      warnings: ['Please upload a syllabus PDF or enter the paper pattern manually.'],
    };
  }

  const { pages } = await extractPdfPages(filePath);
  const subjectPages = findSubjectPageSlice(pages, subject);

  if (subjectPages.length === 0) {
    return {
      found: false,
      method: 'none',
      message: 'No official examination pattern was found in the selected syllabus.',
      warnings: [
        `Could not locate dedicated syllabus pages for "${subject.name || subject.code}" inside the PDF. Please verify the subject name/code or enter the pattern manually.`,
      ],
    };
  }

  // Try structured parser first when exact NEP 2.0 "Format of Theory Question Paper" table exists (instant & deterministic)
  const structured = parsePatternStructured(subjectPages, subject);
  if (structured && structured.found) {
    return structured;
  }

  // Otherwise try backend-only Gemini AI for unstructured/table patterns
  if (process.env.GEMINI_API_KEY) {
    const aiRes = await parsePatternWithGemini(subjectPages, subject);
    if (aiRes && aiRes.found) {
      return aiRes;
    }
  }

  return {
    found: false,
    method: 'none',
    pageRef: `p. ${subjectPages[0].pageNumber}-${subjectPages[subjectPages.length - 1].pageNumber}`,
    message: 'No official examination pattern was found in the selected syllabus.',
    warnings: ['No official question paper format table was detected for this subject. You can create the pattern manually using the form below.'],
  };
};

module.exports = {
  findSubjectPageSlice,
  parsePatternStructured,
  detectPaperPatternFromPdf,
};
