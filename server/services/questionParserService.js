const ExcelJS = require('exceljs');
const { parse } = require('csv-parse/sync');
const mammoth = require('mammoth');
const fs = require('fs');

const VALID_TYPES = ['MCQ', 'Short Answer', 'Long Answer', 'Numerical', 'Proof-Based', 'Descriptive'];
const VALID_LANGUAGES = ['English', 'Marathi', 'Mixed'];
const VALID_DIFFICULTIES = ['Easy', 'Medium', 'Hard'];
const VALID_BLOOM = ['Remember', 'Understand', 'Apply', 'Analyze', 'Evaluate', 'Create'];

const STANDARD_COLUMNS = [
  'Question ID',
  'Question Text',
  'Subject',
  'Unit',
  'Topic',
  'Question Type',
  'Language',
  'Marks',
  'Difficulty',
  'Bloom Level',
  'Answer',
  'Marking Rubric',
];

const normalizeHeader = (h = '') => String(h).trim().toLowerCase().replace(/[\s_-]+/g, ' ');

const mapRowKeys = (rawObj) => {
  const mapped = {};
  for (const [k, v] of Object.entries(rawObj)) {
    const nk = normalizeHeader(k);
    if (nk === 'question id' || nk === 'id' || nk === 'code') mapped.questionCode = String(v || '').trim();
    else if (nk === 'question text' || nk === 'question') mapped.questionText = String(v || '').trim();
    else if (nk === 'subject') mapped.subject = String(v || '').trim();
    else if (nk === 'unit' || nk === 'unit number') mapped.unitNumber = v;
    else if (nk === 'topic') mapped.topic = String(v || '').trim();
    else if (nk === 'question type' || nk === 'type') mapped.questionType = String(v || '').trim();
    else if (nk === 'language' || nk === 'lang') mapped.language = String(v || '').trim();
    else if (nk === 'marks' || nk === 'mark') mapped.marks = v;
    else if (nk === 'difficulty' || nk === 'difficulty level') mapped.difficulty = String(v || '').trim();
    else if (nk === 'bloom level' || nk === 'bloom' || nk === 'blooms level') mapped.bloomLevel = String(v || '').trim();
    else if (nk === 'answer' || nk === 'model answer') mapped.answer = String(v || '').trim();
    else if (nk === 'marking rubric' || nk === 'rubric') mapped.markingRubric = String(v || '').trim();
    else if (nk === 'options') mapped.options = String(v || '').trim();
  }
  return mapped;
};

const parseExcel = async (filePath) => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const worksheet = workbook.worksheets[0];
  if (!worksheet) return [];

  const headers = [];
  const rows = [];

  worksheet.eachRow((row, rowNumber) => {
    const values = row.values.slice(1); // ExcelJS 1-indexed
    if (rowNumber === 1) {
      values.forEach((v) => headers.push(String(v || '').trim()));
    } else {
      const obj = {};
      let hasData = false;
      headers.forEach((h, idx) => {
        const cellVal = values[idx];
        const val = cellVal && typeof cellVal === 'object' && cellVal.text ? cellVal.text : cellVal;
        if (val !== undefined && val !== null && String(val).trim() !== '') hasData = true;
        obj[h] = val !== undefined && val !== null ? String(val).trim() : '';
      });
      if (hasData) {
        rows.push({ rowNumber, raw: obj, mapped: mapRowKeys(obj) });
      }
    }
  });

  return rows;
};

const parseCSV = async (filePath) => {
  const content = fs.readFileSync(filePath, 'utf8');
  const records = parse(content, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });
  return records.map((raw, idx) => ({
    rowNumber: idx + 2,
    raw,
    mapped: mapRowKeys(raw),
  }));
};

/**
 * Structured DOCX format:
 * Blocks separated by "---" or blank lines with key: value pairs:
 * Question ID: Q-01
 * Question Text: Explain ACID properties in DBMS.
 * Unit: 1
 * Topic: Transactions
 * Question Type: Short Answer
 * Language: English
 * Marks: 5
 * Difficulty: Medium
 * Bloom Level: Understand
 * Answer: ...
 * Marking Rubric: ...
 */
const parseDOCX = async (filePath) => {
  const result = await mammoth.extractRawText({ path: filePath });
  const text = result.value || '';
  const blocks = text.split(/\n\s*---+\s*\n|\n(?=Question\s*(?:ID|Text)\s*:)/i).filter((b) => b.trim());

  const rows = [];
  blocks.forEach((block, idx) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const raw = {};
    let currentKey = null;
    for (const line of lines) {
      const match = line.match(/^([A-Za-z\s]+?)\s*:\s*(.*)$/);
      if (match) {
        currentKey = match[1].trim();
        raw[currentKey] = match[2].trim();
      } else if (currentKey) {
        raw[currentKey] = `${raw[currentKey]} ${line}`.trim();
      }
    }
    if (Object.keys(raw).length > 0 && (raw['Question Text'] || raw['Question'])) {
      rows.push({
        rowNumber: idx + 1,
        raw,
        mapped: mapRowKeys(raw),
      });
    }
  });

  return rows;
};

const validateParsedRow = (mapped, template = null, syllabusUnits = []) => {
  const errors = [];
  const warnings = [];

  if (!mapped.questionText || mapped.questionText.length < 5) {
    errors.push('Question Text is required (min 5 characters).');
  }

  const unitNum = Number(mapped.unitNumber);
  if (!mapped.unitNumber || Number.isNaN(unitNum) || unitNum < 1) {
    errors.push('Unit must be a valid positive number.');
  } else if (syllabusUnits.length > 0 && !syllabusUnits.includes(unitNum)) {
    warnings.push(`Unit ${unitNum} is not listed in the selected syllabus version.`);
  }

  if (!mapped.topic) {
    errors.push('Topic is required.');
  }

  const allowedTypes = template?.permittedQuestionTypes?.length
    ? template.permittedQuestionTypes
    : VALID_TYPES;
  if (!mapped.questionType || !allowedTypes.includes(mapped.questionType)) {
    errors.push(`Question Type must be one of: ${allowedTypes.join(', ')}.`);
  }

  const lang = mapped.language || 'English';
  if (!VALID_LANGUAGES.includes(lang)) {
    errors.push(`Language must be one of: ${VALID_LANGUAGES.join(', ')}.`);
  }

  const marks = Number(mapped.marks);
  if (!mapped.marks || Number.isNaN(marks) || marks < 1) {
    errors.push('Marks must be a positive number.');
  } else if (template?.allowedMarks?.length && !template.allowedMarks.includes(marks)) {
    errors.push(`Marks (${marks}) not permitted by template. Allowed: ${template.allowedMarks.join(', ')}.`);
  }

  if (!mapped.difficulty || !VALID_DIFFICULTIES.includes(mapped.difficulty)) {
    errors.push(`Difficulty must be one of: ${VALID_DIFFICULTIES.join(', ')}.`);
  }

  if (!mapped.bloomLevel || !VALID_BLOOM.includes(mapped.bloomLevel)) {
    errors.push(`Bloom Level must be one of: ${VALID_BLOOM.join(', ')}.`);
  }

  if (!mapped.answer) {
    warnings.push('Answer is blank (recommended for review).');
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    normalized: {
      questionCode: mapped.questionCode || '',
      questionText: mapped.questionText || '',
      unitNumber: unitNum || 1,
      topic: mapped.topic || '',
      questionType: mapped.questionType || 'Short Answer',
      language: lang,
      marks: marks || 0,
      difficulty: mapped.difficulty || 'Medium',
      bloomLevel: mapped.bloomLevel || 'Understand',
      answer: mapped.answer || '',
      markingRubric: mapped.markingRubric || '',
      options: Array.isArray(mapped.options)
        ? mapped.options.map((o) => String(o).trim()).filter(Boolean)
        : typeof mapped.options === 'string'
        ? mapped.options.split('|').map((o) => o.trim()).filter(Boolean)
        : [],
    },
  };
};

const generateTemplateWorkbook = async (template, subjectName = 'Subject') => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Question Bank Template');

  sheet.columns = STANDARD_COLUMNS.map((col) => ({
    header: col,
    key: col,
    width: col === 'Question Text' || col === 'Answer' || col === 'Marking Rubric' ? 40 : 18,
  }));

  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E3A8A' },
  };

  sheet.addRow({
    'Question ID': 'Q-001',
    'Question Text': 'Explain the ACID properties of a database transaction with suitable examples.',
    Subject: subjectName,
    Unit: 1,
    Topic: 'Transaction Management',
    'Question Type': template?.permittedQuestionTypes?.[0] || 'Short Answer',
    Language: 'English',
    Marks: template?.allowedMarks?.[1] || 5,
    Difficulty: 'Medium',
    'Bloom Level': 'Understand',
    Answer: 'Atomicity, Consistency, Isolation, Durability...',
    'Marking Rubric': '1 mark each for 4 properties + 1 mark for example',
  });

  return workbook;
};

module.exports = {
  STANDARD_COLUMNS,
  parseExcel,
  parseCSV,
  parseDOCX,
  validateParsedRow,
  generateTemplateWorkbook,
};
