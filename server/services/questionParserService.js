const ExcelJS = require('exceljs');
const { parse } = require('csv-parse/sync');
const mammoth = require('mammoth');
const fs = require('fs');

const VALID_TYPES = ['MCQ', 'Short Answer', 'Long Answer', 'Numerical', 'Proof-Based'];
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

const validateParsedRow = (mapped, template = null, syllabusUnits = [], unitTopicsMap = null) => {
  const errors = [];
  const warnings = [];

  const requiredKeySet = new Set();
  if (Array.isArray(template?.questionFields) && template.questionFields.length > 0) {
    for (const f of template.questionFields) {
      if (f.enabled && f.required) requiredKeySet.add(f.key);
    }
  } else {
    requiredKeySet.add('questionText');
    requiredKeySet.add('unitNumber');
    requiredKeySet.add('topic');
    requiredKeySet.add('questionType');
    requiredKeySet.add('language');
    requiredKeySet.add('marks');
    requiredKeySet.add('difficulty');
    requiredKeySet.add('bloomLevel');
  }

  if (requiredKeySet.has('questionCode') && !mapped.questionCode) {
    errors.push('Question ID is required by template.');
  }

  if (!mapped.questionText || mapped.questionText.length < 5) {
    errors.push('Question Text is required (min 5 characters).');
  }

  if (requiredKeySet.has('subject') && !mapped.subject) {
    warnings.push('Subject column is blank; question will be assigned to the selected subject.');
  }

  const unitNum = Number(mapped.unitNumber);
  if (!mapped.unitNumber || Number.isNaN(unitNum) || unitNum < 1) {
    errors.push('Unit must be a valid positive number.');
  } else if (syllabusUnits.length > 0 && !syllabusUnits.includes(unitNum)) {
    if (unitTopicsMap) {
      errors.push(`Unit ${unitNum} does not belong to the selected subject syllabus (valid: ${syllabusUnits.join(', ')}).`);
    } else {
      warnings.push(`Unit ${unitNum} is not listed in the selected syllabus version.`);
    }
  }

  if (!mapped.topic) {
    errors.push('Topic is required.');
  } else if (unitTopicsMap && unitTopicsMap.has(unitNum)) {
    const validTopics = unitTopicsMap.get(unitNum);
    if (Array.isArray(validTopics) && validTopics.length > 0) {
      const normalized = String(mapped.topic).trim().toLowerCase();
      const matched = validTopics.some((t) => String(t).trim().toLowerCase() === normalized);
      if (!matched) {
        errors.push(`Topic "${mapped.topic}" does not belong to Unit ${unitNum} in the selected subject syllabus.`);
      }
    }
  }

  const allowedTypes = template?.permittedQuestionTypes?.length
    ? template.permittedQuestionTypes
    : VALID_TYPES;
  if (!mapped.questionType || !allowedTypes.includes(mapped.questionType)) {
    errors.push(`Question Type must be one of: ${allowedTypes.join(', ')}.`);
  }

  const allowedLangs = template?.allowedLanguages?.length ? template.allowedLanguages : VALID_LANGUAGES;
  const lang = mapped.language || allowedLangs[0] || 'English';
  if (!allowedLangs.includes(lang)) {
    errors.push(`Language must be one of: ${allowedLangs.join(', ')}.`);
  }

  const marks = Number(mapped.marks);
  if (!mapped.marks || Number.isNaN(marks) || marks < 1) {
    errors.push('Marks must be a positive number.');
  } else if (template?.allowedMarks?.length && !template.allowedMarks.includes(marks)) {
    errors.push(`Marks (${marks}) not permitted by template. Allowed: ${template.allowedMarks.join(', ')}.`);
  }

  const allowedDiffs = template?.allowedDifficulties?.length ? template.allowedDifficulties : VALID_DIFFICULTIES;
  if (!mapped.difficulty || !allowedDiffs.includes(mapped.difficulty)) {
    errors.push(`Difficulty must be one of: ${allowedDiffs.join(', ')}.`);
  }

  const allowedBlooms = template?.allowedBloomLevels?.length ? template.allowedBloomLevels : VALID_BLOOM;
  if (!mapped.bloomLevel || !allowedBlooms.includes(mapped.bloomLevel)) {
    errors.push(`Bloom Level must be one of: ${allowedBlooms.join(', ')}.`);
  }

  if (requiredKeySet.has('answer') && !mapped.answer) {
    errors.push('Answer is required by template.');
  } else if (!mapped.answer) {
    warnings.push('Answer is blank (recommended for review).');
  }

  if (requiredKeySet.has('markingRubric') && !mapped.markingRubric) {
    errors.push('Marking Rubric is required by template.');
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

const generateTemplateWorkbook = async (template, subjectName = 'Subject', syllabus = null) => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Question Bank Template', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  // Determine ordered enabled columns
  let activeFields = [];
  if (Array.isArray(template?.questionFields) && template.questionFields.length > 0) {
    activeFields = [...template.questionFields]
      .filter((f) => f && f.enabled !== false && f.label)
      .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  } else {
    activeFields = STANDARD_COLUMNS.map((col, idx) => ({
      key: col,
      label: col,
      required: !['Answer', 'Marking Rubric'].includes(col),
      order: idx + 1,
      validationNote: '',
    }));
  }

  sheet.columns = activeFields.map((f) => ({
    header: f.label,
    key: f.label,
    width:
      f.label === 'Question Text' || f.label === 'Answer' || f.label === 'Marking Rubric'
        ? 40
        : f.label === 'Subject' || f.label === 'Topic'
        ? 26
        : 18,
  }));

  // Styled header row
  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E3A8A' },
  };

  // AutoFilter on header row
  if (activeFields.length > 0) {
    const lastColLetter = sheet.getColumn(activeFields.length).letter;
    sheet.autoFilter = `A1:${lastColLetter}1`;
  }

  const permittedTypes = template?.permittedQuestionTypes?.length
    ? template.permittedQuestionTypes
    : VALID_TYPES;
  const allowedMarks = template?.allowedMarks?.length ? template.allowedMarks : [1, 2, 5, 10];
  const allowedLangs = template?.allowedLanguages?.length ? template.allowedLanguages : VALID_LANGUAGES;
  const allowedDiffs = template?.allowedDifficulties?.length ? template.allowedDifficulties : VALID_DIFFICULTIES;
  const allowedBlooms = template?.allowedBloomLevels?.length ? template.allowedBloomLevels : VALID_BLOOM;

  // Respect template.syllabusConfig unit/topic filtering (never mix another subject's topics)
  const rawUnits = Array.isArray(syllabus?.units) ? syllabus.units : [];
  let syllabusUnits = rawUnits;
  const sc = template?.syllabusConfig;
  if (sc && sc.includeEntireSyllabus === false && Array.isArray(sc.selectedUnits) && sc.selectedUnits.length > 0) {
    const selMap = new Map(sc.selectedUnits.map((su) => [Number(su.unitNumber), su]));
    syllabusUnits = rawUnits
      .filter((u) => selMap.has(Number(u.unitNumber)))
      .map((u) => {
        const picked = selMap.get(Number(u.unitNumber));
        const allowedTopics = Array.isArray(picked.topics) && picked.topics.length > 0
          ? new Set(picked.topics.map((t) => String(t).trim().toLowerCase()))
          : null;
        return {
          ...u,
          topics: allowedTopics
            ? (u.topics || []).filter((t) => allowedTopics.has(String(t.title).trim().toLowerCase()))
            : u.topics || [],
        };
      });
  }

  const firstUnit = syllabusUnits[0];
  const firstTopic = firstUnit?.topics?.[0]?.title || 'Transaction Management';

  // Build sample row respecting enabled columns
  const sampleValues = {
    'Question ID': 'Q-001',
    'Question Text': 'Explain the ACID properties of a database transaction with suitable examples.',
    Subject: subjectName,
    Unit: firstUnit ? firstUnit.unitNumber : 1,
    Topic: firstTopic,
    'Question Type': permittedTypes[0] || 'Short Answer',
    Language: allowedLangs[0] || 'English',
    Marks: allowedMarks[1] || allowedMarks[0] || 5,
    Difficulty: allowedDiffs[1] || allowedDiffs[0] || 'Medium',
    'Bloom Level': allowedBlooms[1] || allowedBlooms[0] || 'Understand',
    Answer: 'Atomicity, Consistency, Isolation, Durability...',
    'Marking Rubric': '1 mark each for 4 properties + 1 mark for example',
  };
  const rowObj = {};
  activeFields.forEach((f) => {
    rowObj[f.label] = sampleValues[f.label] !== undefined ? sampleValues[f.label] : '';
  });
  sheet.addRow(rowObj);

  // Add Excel Data Validation dropdowns for rows 2..200
  const applyListValidation = (colLabel, values) => {
    if (!values || values.length === 0) return;
    const colIdx = activeFields.findIndex((f) => f.label === colLabel);
    if (colIdx === -1) return;
    const formula = `"${values.map((v) => String(v).replace(/"/g, '')).join(',')}"`;
    if (formula.length > 250) return; // Excel inline list limit safeguard
    const colLetter = sheet.getColumn(colIdx + 1).letter;
    for (let r = 2; r <= 200; r++) {
      sheet.getCell(`${colLetter}${r}`).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [formula],
        showErrorMessage: true,
        errorTitle: `Invalid ${colLabel}`,
        error: `Please select a value from: ${values.join(', ')}`,
      };
    }
  };

  applyListValidation('Question Type', permittedTypes);
  applyListValidation('Language', allowedLangs);
  applyListValidation('Difficulty', allowedDiffs);
  applyListValidation('Bloom Level', allowedBlooms);
  applyListValidation('Marks', allowedMarks);
  if (syllabusUnits.length > 0) {
    applyListValidation('Unit', syllabusUnits.map((u) => u.unitNumber));
  }

  // Sheet 2: Instructions
  const instSheet = workbook.addWorksheet('Instructions');
  instSheet.columns = [
    { header: 'Column Name', key: 'col', width: 24 },
    { header: 'Required', key: 'req', width: 12 },
    { header: 'Accepted Values / Format', key: 'vals', width: 48 },
    { header: 'Notes', key: 'notes', width: 44 },
  ];
  const instHeader = instSheet.getRow(1);
  instHeader.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  instHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };

  const acceptedByCol = {
    'Question ID': 'Unique code (e.g., Q-001)',
    'Question Text': 'Full question text (min 5 characters)',
    Subject: subjectName,
    Unit: syllabusUnits.length > 0 ? syllabusUnits.map((u) => u.unitNumber).join(', ') : 'Positive integer (1, 2, 3...)',
    Topic: syllabusUnits.length > 0 ? 'See "Syllabus Reference" sheet' : 'Syllabus topic name',
    'Question Type': permittedTypes.join(', '),
    Language: allowedLangs.join(', '),
    Marks: allowedMarks.join(', '),
    Difficulty: allowedDiffs.join(', '),
    'Bloom Level': allowedBlooms.join(', '),
    Answer: 'Model answer text',
    'Marking Rubric': 'Evaluation criteria / mark split',
  };

  activeFields.forEach((f) => {
    instSheet.addRow({
      col: f.label,
      req: f.required ? 'Yes' : 'Optional',
      vals: acceptedByCol[f.label] || 'Custom value',
      notes: f.validationNote || '',
    });
  });

  if (template?.instructions) {
    instSheet.addRow({});
    instSheet.addRow({ col: 'Template Instructions', req: '', vals: template.instructions, notes: '' });
  }
  if (template?.subjectInfo?.courseName || template?.subjectInfo?.academicYear || template?.subjectInfo?.semester) {
    instSheet.addRow({});
    instSheet.addRow({
      col: 'Subject Info',
      req: '',
      vals: [
        template.subjectInfo.courseName,
        template.subjectInfo.academicYear,
        template.subjectInfo.yearLevel,
        template.subjectInfo.semester,
      ]
        .filter(Boolean)
        .join(' | '),
      notes: template.subjectInfo.description || '',
    });
  }

  // Sheet 3: Syllabus Reference (when subject syllabus is available)
  if (syllabusUnits.length > 0) {
    const refSheet = workbook.addWorksheet('Syllabus Reference');
    refSheet.columns = [
      { header: 'Subject', key: 'subject', width: 28 },
      { header: 'Unit', key: 'unit', width: 10 },
      { header: 'Unit Title', key: 'unitTitle', width: 32 },
      { header: 'Topic', key: 'topic', width: 42 },
    ];
    const refHeader = refSheet.getRow(1);
    refHeader.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    refHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };

    for (const u of syllabusUnits) {
      if ((u.topics || []).length === 0) {
        refSheet.addRow({ subject: subjectName, unit: u.unitNumber, unitTitle: u.title, topic: '' });
      } else {
        for (const t of u.topics) {
          refSheet.addRow({
            subject: subjectName,
            unit: u.unitNumber,
            unitTitle: u.title,
            topic: t.title,
          });
        }
      }
    }

    // Add Topic dropdown validation pointing at Syllabus Reference!D2:D<lastRow>
    const topicColIdx = activeFields.findIndex((f) => f.label === 'Topic');
    const lastRefRow = refSheet.rowCount;
    if (topicColIdx !== -1 && lastRefRow >= 2) {
      const topicColLetter = sheet.getColumn(topicColIdx + 1).letter;
      for (let r = 2; r <= 200; r++) {
        sheet.getCell(`${topicColLetter}${r}`).dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: [`'Syllabus Reference'!$D$2:$D$${lastRefRow}`],
          showErrorMessage: false,
          promptTitle: 'Syllabus Topics',
          prompt: `Select a topic for ${subjectName} from the Syllabus Reference sheet.`,
        };
      }
    }
  }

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
