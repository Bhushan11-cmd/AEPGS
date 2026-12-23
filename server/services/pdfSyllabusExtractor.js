const fs = require('fs');
const pdfParse = require('pdf-parse');

const ROMAN_TO_NUM = {
  I: 1,
  II: 2,
  III: 3,
  IV: 4,
  V: 5,
  VI: 6,
  VII: 7,
  VIII: 8,
};

const NUM_TO_ROMAN = {
  1: 'I',
  2: 'II',
  3: 'III',
  4: 'IV',
  5: 'V',
  6: 'VI',
  7: 'VII',
  8: 'VIII',
};

const SEM_TO_YEAR = {
  1: 'FY',
  2: 'FY',
  3: 'SY',
  4: 'SY',
  5: 'TY',
  6: 'TY',
};

const normalizeStr = (val) =>
  String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const normalizeSpaces = (val) =>
  String(val || '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

const normalizeSemesterLabel = (raw) => {
  const s = normalizeSpaces(raw);
  if (!s) return '';
  const matchRoman = s.match(/(?:semester|sem\.?)\s*[:\-]*\s*(viii|vii|vi|iv|v|iii|ii|i)\b/i);
  if (matchRoman) return `Sem ${matchRoman[1].toUpperCase()}`;
  const matchNum = s.match(/(?:semester|sem\.?)\s*[:\-]*\s*([1-8])\b/i);
  if (matchNum) return `Sem ${NUM_TO_ROMAN[Number(matchNum[1])] || matchNum[1]}`;
  return s;
};

const semesterNumberFromLabel = (label) => {
  const s = String(label || '').toUpperCase();
  const mRoman = s.match(/\b(VIII|VII|VI|IV|V|III|II|I)\b/);
  if (mRoman && ROMAN_TO_NUM[mRoman[1]]) return ROMAN_TO_NUM[mRoman[1]];
  const mNum = s.match(/\b([1-8])\b/);
  return mNum ? Number(mNum[1]) : 0;
};

const inferYearLevelFromSemester = (semesterLabel) => {
  const num = semesterNumberFromLabel(semesterLabel);
  return SEM_TO_YEAR[num] || '';
};

const inferYearLevelFromCode = (code) => {
  const m = String(code || '').match(/(\d)\d{2}/);
  if (!m) return '';
  const semDigit = Number(m[1]);
  return SEM_TO_YEAR[semDigit] || '';
};

const inferSemesterFromCode = (code) => {
  const m = String(code || '').match(/(\d)\d{2}/);
  if (!m) return '';
  const semDigit = Number(m[1]);
  if (semDigit >= 1 && semDigit <= 8 && NUM_TO_ROMAN[semDigit]) {
    return `Sem ${NUM_TO_ROMAN[semDigit]}`;
  }
  return '';
};

const sanitizeSubjectType = (raw, code = '') => {
  const s = `${raw || ''} ${code || ''}`.toLowerCase();
  const c = String(code || '').toUpperCase();
  if (s.includes('pract') || s.includes('lab course') || /\blab\b/.test(s)) return 'Practical';
  if (c.includes('FIP') || c.includes('CEP') || c.includes('OJT') || s.includes('project') || s.includes('on job training') || s.includes('field project')) {
    return 'Project';
  }
  if (c.includes('DSE') || s.includes('elective')) return 'Elective';
  return 'Theory';
};

const isUniversityNoiseHeading = (name) => {
  const n = normalizeStr(name);
  if (!n || n.length < 3) return true;
  const noisePatterns = [
    /^structure syllabus/,
    /^structure as per nep/,
    /^faculty science/,
    /^savitribai phule/,
    /^affiliated to/,
    /^academic year/,
    /^from academic year/,
    /^course outcomes?$/,
    /^course objectives?$/,
    /^course contents?$/,
    /^teaching scheme/,
    /^evaluation scheme/,
    /^scheme of examination/,
    /^format of theory/,
    /^total marks?$/,
    /^credit/,
    /^psos? for/,
    /^semester\s+[ivx\d]+$/,
    /^[fst] y b sc/,
    /^b sc computer science$/,
    /^m sc computer science$/,
  ];
  return noisePatterns.some((re) => re.test(n));
};

const computeConfidence = (sub) => {
  let score = 0;
  if (sub.name && sub.name.length >= 3) score += 30;
  if (sub.code && sub.code.length >= 4) score += 25;
  if (sub.semester) score += 15;
  if (sub.yearLevel) score += 10;
  if (sub.credits > 0) score += 5;
  if (sub.units && sub.units.length > 0) score += 15;
  score = Math.min(100, score);
  const confidence = score >= 80 ? 'high' : score >= 55 ? 'medium' : 'low';
  return { confidence, confidenceScore: score };
};

/**
 * Extracts text page-by-page from a PDF file using pdf-parse.
 */
const extractPdfPages = async (filePath) => {
  const dataBuffer = fs.readFileSync(filePath);
  const pages = [];
  let pageIndex = 0;

  const options = {
    pagerender: async (pageData) => {
      pageIndex += 1;
      const textContent = await pageData.getTextContent({ normalizeWhitespace: true });
      let lastY = null;
      let text = '';
      for (const item of textContent.items) {
        if (lastY !== null && Math.abs(item.transform[5] - lastY) > 4) {
          text += '\n';
        } else if (text.length > 0 && !text.endsWith('\n') && !text.endsWith(' ')) {
          text += ' ';
        }
        text += item.str;
        lastY = item.transform[5];
      }
      pages.push({ pageNumber: pageIndex, text: text.trim() });
      return text;
    },
  };

  const parsed = await pdfParse(dataBuffer, options);
  const totalPages = parsed.numpages || pages.length;
  const totalChars = pages.reduce((sum, p) => sum + p.text.replace(/\s+/g, '').length, 0);
  const avgCharsPerPage = totalPages > 0 ? totalChars / totalPages : 0;
  const isScanned = avgCharsPerPage < 40;

  return { pages, totalPages, totalChars, avgCharsPerPage, isScanned };
};

const getGeminiTimeoutMs = () => {
  const raw = Number(process.env.GEMINI_TIMEOUT_MS);
  if (!Number.isNaN(raw) && raw >= 30000) {
    return Math.min(raw, 180000);
  }
  return 120000; // Default 120s (supports 120-180s via GEMINI_TIMEOUT_MS)
};

const getBatchPageSize = () => {
  const raw = Number(process.env.GEMINI_BATCH_PAGES);
  if (!Number.isNaN(raw) && raw >= 5) {
    return Math.min(raw, 20);
  }
  return 12; // Default 12 pages per batch (10-15 recommended)
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const createPageBatches = (pages = [], batchSize = getBatchPageSize()) => {
  const batches = [];
  for (let i = 0; i < pages.length; i += batchSize) {
    const slice = pages.slice(i, i + batchSize);
    batches.push({
      batchIndex: batches.length,
      startPage: slice[0].pageNumber,
      endPage: slice[slice.length - 1].pageNumber,
      pages: slice,
    });
  }
  return batches;
};

/**
 * Merges subjects extracted across multiple page batches, deduplicating by code
 * or normalized (name + semester) and combining units/topics & page references.
 */
const mergeExtractedBatchSubjects = (subjectLists = []) => {
  const flat = subjectLists.flat().filter(Boolean);
  const byCode = new Map();
  const byNameSem = new Map();
  const merged = [];

  const mergePageRefs = (refA = '', refB = '') => {
    const nums = [...String(refA).matchAll(/\d+/g), ...String(refB).matchAll(/\d+/g)].map((m) => Number(m[0]));
    if (nums.length === 0) return refA || refB || '';
    const minP = Math.min(...nums);
    const maxP = Math.max(...nums);
    return minP === maxP ? `p. ${minP}` : `p. ${minP}-${maxP}`;
  };

  for (const sub of flat) {
    const codeKey = String(sub.code || '').toUpperCase().trim();
    const nameSemKey = `${normalizeStr(sub.name)}|${normalizeStr(sub.semester)}`;
    const existing =
      (codeKey && byCode.get(codeKey)) ||
      (normalizeStr(sub.name) && byNameSem.get(nameSemKey)) ||
      null;

    if (existing) {
      existing.pageRef = mergePageRefs(existing.pageRef, sub.pageRef);
      if (!existing.credits && sub.credits > 0) existing.credits = sub.credits;
      if (!existing.totalMarks && sub.totalMarks > 0) existing.totalMarks = sub.totalMarks;
      if (!existing.examPatternNote && sub.examPatternNote) existing.examPatternNote = sub.examPatternNote;
      if (!existing.semester && sub.semester) existing.semester = sub.semester;
      if (!existing.yearLevel && sub.yearLevel) existing.yearLevel = sub.yearLevel;
      // Merge unique units by unitNumber
      const uMap = new Map((existing.units || []).map((u) => [Number(u.unitNumber), u]));
      for (const u of sub.units || []) {
        const uNum = Number(u.unitNumber);
        if (!uMap.has(uNum)) {
          existing.units.push(u);
          uMap.set(uNum, u);
        } else {
          const exU = uMap.get(uNum);
          const seenTopics = new Set((exU.topics || []).map((t) => normalizeStr(t.title)));
          for (const t of u.topics || []) {
            const tk = normalizeStr(t.title);
            if (tk && !seenTopics.has(tk)) {
              exU.topics.push(t);
              seenTopics.add(tk);
            }
          }
        }
      }
      existing.units.sort((a, b) => Number(a.unitNumber) - Number(b.unitNumber));
      const { confidence, confidenceScore } = computeConfidence(existing);
      existing.confidence = confidence;
      existing.confidenceScore = confidenceScore;
    } else {
      const copy = {
        ...sub,
        tempId: sub.tempId || `sub-${merged.length + 1}-${Date.now()}`,
        selected: false,
        units: Array.isArray(sub.units) ? [...sub.units] : [],
      };
      merged.push(copy);
      if (codeKey) byCode.set(codeKey, copy);
      if (normalizeStr(copy.name)) byNameSem.set(nameSemKey, copy);
    }
  }

  return merged;
};

/**
 * Optional backend-only Gemini AI extraction for a SINGLE page batch.
 * Includes configurable timeout (120-180s), exponential backoff retries (max 2 per model),
 * and separate handling for timeout / rate-limit / HTTP / network errors.
 */
const extractWithGeminiAI = async ({ pages, defaultCourse, defaultAcademicYear, timeoutMs = getGeminiTimeoutMs() }) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const preferredModel = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').replace(/^models\//, '');
  const candidateModels = Array.from(
    new Set([preferredModel, 'gemini-3.5-flash-lite', 'gemini-flash-latest', 'gemini-3.1-flash-lite'])
  );
  const combinedText = pages
    .map((p) => `--- PAGE ${p.pageNumber} ---\n${p.text}`)
    .join('\n\n')
    .slice(0, 60000);

  const prompt = `You are extracting structured academic syllabus data from a university syllabus PDF batch (pages ${pages[0]?.pageNumber || 1} to ${pages[pages.length - 1]?.pageNumber || 1}).
STRICT RULES:
1. Extract ONLY subjects actually present in these PDF pages. Do NOT invent or guess missing subjects.
2. If a field (including code) is missing in the PDF, leave it empty string "" or 0.
3. Organize each subject with courseProgram, academicYear, yearLevel ("FY", "SY", "TY", or ""), semester (e.g., "Sem I", "Sem II", ... "Sem VI"), code, name, subjectType ("Theory", "Practical", "Project", or "Elective"), credits, totalMarks, examPatternNote, pageRef (e.g. "p. 4" or "p. 4-5"), and units[] with topics[].
4. Do NOT mistake university names, PSOs, or degree titles for subjects.
5. Return ONLY valid JSON (no markdown fences) matching:
{
  "courseName": "",
  "academicYear": "",
  "subjects": [
    {
      "name": "",
      "code": "",
      "courseProgram": "",
      "academicYear": "",
      "yearLevel": "",
      "semester": "",
      "subjectType": "Theory",
      "credits": 0,
      "totalMarks": 0,
      "examPatternNote": "",
      "pageRef": "",
      "units": [
        {
          "unitNumber": 1,
          "title": "",
          "hours": 0,
          "marksWeightage": 0,
          "topics": [{ "topicNumber": "1.1", "title": "", "subtopics": [] }]
        }
      ]
    }
  ]
}
${defaultCourse ? `Hint - Course Name: ${defaultCourse}` : ''}
${defaultAcademicYear ? `Hint - Academic Year: ${defaultAcademicYear}` : ''}

PDF TEXT:
${combinedText}`;

  const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
  const maxRetriesPerModel = 2;
  let lastErr = null;

  for (const model of candidateModels) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    for (let attempt = 0; attempt <= maxRetriesPerModel; attempt++) {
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
          let apiErrDetail = '';
          try {
            const errBody = await response.json();
            apiErrDetail = errBody?.error?.message || '';
          } catch {
            apiErrDetail = '';
          }
          const errTag =
            response.status === 429
              ? 'Rate limit exceeded'
              : response.status === 404
              ? 'Model not found'
              : response.status === 503
              ? 'Service temporarily overloaded'
              : `HTTP ${response.status}`;

          console.warn(
            `[Gemini Extractor] Batch p.${pages[0]?.pageNumber}-${pages[pages.length - 1]?.pageNumber} | Model "${model}" attempt ${attempt + 1}: ${errTag}${apiErrDetail ? ` — ${apiErrDetail}` : ''}`
          );
          lastErr = new Error(`Gemini API ${errTag} (model: ${model})${apiErrDetail ? ` — ${apiErrDetail}` : ''}`);

          if (response.status === 404) {
            break; // Move directly to next candidate model
          }
          if (RETRYABLE_STATUS.has(response.status) && attempt < maxRetriesPerModel) {
            await sleep(1500 * Math.pow(2, attempt));
            continue;
          }
          break;
        }

        const json = await response.json();
        const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        const data = JSON.parse(cleaned);
        if (!Array.isArray(data?.subjects)) {
          throw new Error('AI response did not contain a valid subjects array.');
        }
        return data;
      } catch (err) {
        if (err.name === 'AbortError') {
          lastErr = new Error(`Gemini API timed out after ${Math.round(timeoutMs / 1000)}s (model: ${model}).`);
          console.warn(`[Gemini Extractor] ${lastErr.message}`);
          break; // Try next model rather than stalling repeatedly on same model
        }
        lastErr = new Error(`Network/Parse error with model "${model}": ${err.message}`);
        if (attempt < maxRetriesPerModel) {
          await sleep(1200 * Math.pow(2, attempt));
          continue;
        }
      } finally {
        clearTimeout(timer);
      }
    }
  }
  throw lastErr || new Error('Gemini API extraction failed for all candidate models.');
};

/**
 * Intelligent multi-pattern structural parser for university syllabus PDFs (works without AI API keys).
 * Supports:
 * - NEP 2.0 "Course Code: <CODE> Course Title: <TITLE>" (including EMPTY Course Code!)
 * - Standard "CODE: Title" or "CODE - Title" (supporting 2-10 letter prefixes like SCOSDSC103, CS-101, CS301)
 * - NEP 2.0 structure table rows
 * - Multi-line titles, FY/SY/TY, Semester I-VI, Modules/Units, Topics, Practicals, Credits, Marks
 */
const extractWithStructuredParser = ({ pages, defaultCourse = '', defaultAcademicYear = '' }) => {
  const fullTextSample = pages.slice(0, 6).map((p) => p.text).join('\n');

  // Detect course name
  let courseName = defaultCourse || '';
  if (!courseName) {
    const courseMatch = fullTextSample.match(
      /\b(B\.?\s*Sc\.?\s*\(?\s*Computer\s*Science\s*\)?|B\.?\s*Sc\.?\s*\(?\s*IT\s*\)?|M\.?\s*Sc\.?\s*\(?\s*Computer\s*Science\s*\)?|BCA|BCS|MCA|B\.?\s*Tech|B\.?\s*E\.)/i
    );
    if (courseMatch) {
      courseName = normalizeSpaces(courseMatch[1]);
    }
  }

  // Detect academic year
  let academicYear = defaultAcademicYear || '';
  if (!academicYear) {
    const ayMatch = fullTextSample.match(/\b(20\d{2}\s*[-–/]\s*(?:20)?\d{2})\b/);
    if (ayMatch) {
      academicYear = ayMatch[1].replace(/\s+/g, '').replace('–', '-').replace('/', '-');
    }
  }

  const warnings = [];
  const subjects = [];
  const subjectByCode = new Map();
  const subjectByNameSem = new Map();

  let currentYearLevel = '';
  let currentSemester = '';
  let activeSubject = null;
  let activeUnit = null;
  let pendingTitleContinuation = false;

  // Match NEP 2.0 header: "Course Code: [optional CODE] Course Title: [TITLE]"
  const nepHeaderRe =
    /^Course\s*Code\s*:\s*([A-Z0-9\-\s]{0,20}?)\s*Course\s*Title\s*:\s*(.+)$/i;

  // Match generic header: "CS-101: Title", "SCOSDSC103 - Title", "CS301: Title"
  const genericHeaderRe =
    /^([A-Z]{2,10}\s*[- ]?\s*\d{2,4}(?:\s*[-–]?\s*[A-Z]{1,4})?)\s*[:\-–|]\s*(.{3,140})$/;

  // Match Unit / Module heading
  const unitHeaderRe =
    /^(?:unit|module|chapter)\s*(?:no\.?\s*)?[-–:]?\s*(\d+|VIII|VII|VI|IV|V|III|II|I)\b\s*[:\-–.]?\s*(.*)$/i;

  // Match Semester heading (handles "Semester : - I", "Semester I", "Sem III", etc.)
  const semHeaderRe =
    /\b(?:semester|sem\.?)\s*[:\-–]*\s*(viii|vii|vi|iv|v|iii|ii|i|[1-8])\b/i;

  // Match FY/SY/TY year-level heading
  const yearLevelRe =
    /\b(F\.?\s*Y\.?\s*B\.?\s*Sc|S\.?\s*Y\.?\s*B\.?\s*Sc|T\.?\s*Y\.?\s*B\.?\s*Sc|First\s+Year|Second\s+Year|Third\s+Year|\bFY\b|\bSY\b|\bTY\b)/i;

  const isNoiseCode = (code) => {
    const clean = String(code || '').replace(/\s+/g, '').toUpperCase();
    return (
      !clean ||
      /^(AY|SEM|FIG|TABLE|REF|PAGE|UNIT|MOD|MODULE|NO|VOL|ISBN|ISSN|HTTP|PSO|CO|LEVEL|CIE|SEE|TOTAL|Q\d|MAX|MIN)/.test(clean) ||
      /^\d/.test(clean)
    );
  };

  const addOrUpdateSubject = ({ code, name, pageNumber, yearLevel, semester, credits = 0, totalMarks = 0, examPatternNote = '', subjectType = '' }) => {
    const cleanCode = String(code || '').replace(/\s+/g, '').toUpperCase();
    const cleanName = normalizeSpaces(name)
      .replace(/\(\s*\d+(?:\.\d+)?\s*(?:cr(?:edit)?s?)\s*\)/gi, '')
      .replace(/\b\d+\s*credits?\b/gi, '')
      .replace(/\s*[-–|:,]+$/, '')
      .trim();

    if (isUniversityNoiseHeading(cleanName)) return null;

    // Resolve semester & FY/SY/TY cleanly — code semester digit (e.g. 602 -> Sem VI) overrides PDF copy-paste typos
    const codeDerivedSem = cleanCode ? inferSemesterFromCode(cleanCode) : '';
    const sem = codeDerivedSem || semester || currentSemester || '';
    const semDerivedYear = inferYearLevelFromSemester(sem);
    const codeDerivedYear = cleanCode ? inferYearLevelFromCode(cleanCode) : '';
    const yr = semDerivedYear || codeDerivedYear || yearLevel || currentYearLevel || '';

    const type = subjectType || sanitizeSubjectType(cleanName, cleanCode);

    // Deduplicate against already-extracted subjects in this same PDF
    const existingByCode = cleanCode && !isNoiseCode(cleanCode) ? subjectByCode.get(cleanCode) : null;
    const nameSemKey = `${normalizeStr(cleanName)}|${normalizeStr(sem)}`;
    const existingByName = !existingByCode && subjectByNameSem.has(nameSemKey) ? subjectByNameSem.get(nameSemKey) : null;
    const existing = existingByCode || existingByName;

    if (existing) {
      if (pageNumber && !existing.pageNums.includes(pageNumber)) {
        existing.pageNums.push(pageNumber);
        const minP = Math.min(...existing.pageNums);
        const maxP = Math.max(...existing.pageNums);
        existing.pageRef = minP === maxP ? `p. ${minP}` : `p. ${minP}-${maxP}`;
      }
      if (!existing.semester && sem) existing.semester = sem;
      if (!existing.yearLevel && yr) existing.yearLevel = yr;
      if (!existing.credits && credits > 0) existing.credits = credits;
      if (!existing.totalMarks && totalMarks > 0) existing.totalMarks = totalMarks;
      if (!existing.examPatternNote && examPatternNote) existing.examPatternNote = examPatternNote;
      return existing;
    }

    const sub = {
      tempId: `sub-${subjects.length + 1}-${Date.now()}`,
      selected: false,
      name: cleanName,
      code: !isNoiseCode(cleanCode) ? cleanCode : '',
      courseProgram: courseName || '',
      academicYear: academicYear || '',
      yearLevel: yr,
      semester: sem,
      subjectType: type,
      credits: Number(credits) || 0,
      totalMarks: Number(totalMarks) || 0,
      examPatternNote: examPatternNote || '',
      description: '',
      pageRef: pageNumber ? `p. ${pageNumber}` : '',
      pageNums: pageNumber ? [pageNumber] : [],
      units: [],
    };
    subjects.push(sub);
    if (sub.code) subjectByCode.set(sub.code, sub);
    subjectByNameSem.set(nameSemKey, sub);
    return sub;
  };

  for (const page of pages) {
    const lines = page.text
      .split('\n')
      .map((l) => normalizeSpaces(l))
      .filter(Boolean);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // Update Semester context
      const sMatch = line.match(semHeaderRe);
      if (sMatch && line.length < 100) {
        const normSem = normalizeSemesterLabel(`Semester ${sMatch[1]}`);
        if (normSem) {
          currentSemester = normSem;
          const derived = inferYearLevelFromSemester(normSem);
          if (derived) currentYearLevel = derived;
        }
      } else {
        // Update FY/SY/TY context only when not contradicted by semester
        const yMatch = line.match(yearLevelRe);
        if (yMatch && line.length < 100) {
          const yToken = yMatch[1].toUpperCase();
          if (yToken.startsWith('F') || yToken.includes('FIRST')) currentYearLevel = 'FY';
          else if (yToken.startsWith('S') || yToken.includes('SECOND')) currentYearLevel = 'SY';
          else if (yToken.startsWith('T') || yToken.includes('THIRD')) currentYearLevel = 'TY';
        }
      }

      // 1. Check NEP 2.0 format: "Course Code: [CODE or blank] Course Title: <TITLE>"
      const nepMatch = line.match(nepHeaderRe);
      if (nepMatch) {
        const maybeCode = nepMatch[1].replace(/\s+/g, '').toUpperCase();
        const titlePart = nepMatch[2].trim();
        const cleanCode = /^[A-Z]{2,10}\d{2,4}[A-Z]{0,3}$/.test(maybeCode) ? maybeCode : '';

        activeSubject = addOrUpdateSubject({
          code: cleanCode,
          name: titlePart,
          pageNumber: page.pageNumber,
        });
        activeUnit = null;
        pendingTitleContinuation = Boolean(activeSubject);
        continue;
      }

      // Capture wrapped 2nd line of a Course Title right after "Course Code: ... Course Title: ..."
      if (pendingTitleContinuation && activeSubject) {
        if (
          !/^(?:Teaching\s*Scheme|Credit|A\)|B\)|Course\s*Objectives|Course\s*Contents|Semester|F\.Y\.|S\.Y\.|T\.Y\.)/i.test(line) &&
          line.length <= 70 &&
          !/^\d+\s*(?:Hours|Credits)/i.test(line)
        ) {
          activeSubject.name = normalizeSpaces(`${activeSubject.name} ${line}`);
          activeSubject.subjectType = sanitizeSubjectType(activeSubject.name, activeSubject.code);
          pendingTitleContinuation = false;
          continue;
        }
        pendingTitleContinuation = false;
      }

      // 2. Check Generic format: "CS-101: Title" / "CS301 - Title"
      const genMatch = line.match(genericHeaderRe);
      if (genMatch) {
        const rawCode = genMatch[1].replace(/\s+/g, '').toUpperCase();
        const rawName = genMatch[2].trim();
        if (!isNoiseCode(rawCode) && rawName.length >= 3 && !/^\d+$/.test(rawName)) {
          let credits = 0;
          let totalMarks = 0;
          const credMatch = line.match(/\b(\d+)\s*credits?\b/i);
          if (credMatch) credits = Number(credMatch[1]) || 0;
          const marksMatch = line.match(/\b(\d{2,3})\s*marks?\b/i);
          if (marksMatch) totalMarks = Number(marksMatch[1]) || 0;

          activeSubject = addOrUpdateSubject({
            code: rawCode,
            name: rawName,
            pageNumber: page.pageNumber,
            credits,
            totalMarks,
          });
          activeUnit = null;
          continue;
        }
      }

      // 3. Enrich active subject with Credits / Total Marks / Exam Pattern
      if (activeSubject && !activeUnit) {
        if (!activeSubject.credits) {
          const cm = line.match(/\bcredits?\s*[:\-]?\s*(\d+(?:\.\d+)?)\b/i);
          if (cm) activeSubject.credits = Number(cm[1]) || 0;
        }
        if (!activeSubject.totalMarks) {
          const mm = line.match(/\b(?:total\s*marks?|max(?:imum)?\s*marks?)\s*[:\-]?\s*(\d{2,3})\b/i);
          if (mm) activeSubject.totalMarks = Number(mm[1]) || 0;
        }
        if (!activeSubject.examPatternNote && /\b(?:cie|see|internal|external|university exam)\b/i.test(line) && line.length <= 140) {
          activeSubject.examPatternNote = line;
        }
        // Handle Practical "Course Contents: Practical"
        if (/^B\)\s*Course\s*Contents\s*:\s*Practical/i.test(line)) {
          activeSubject.subjectType = 'Practical';
          activeUnit = {
            unitNumber: 1,
            title: 'Practical Assignments',
            description: '',
            hours: 0,
            marksWeightage: 0,
            topics: [],
          };
          if (!activeSubject.units.some((u) => u.title === 'Practical Assignments')) {
            activeSubject.units.push(activeUnit);
          }
          continue;
        }
      }

      // 4. Detect Unit / Module heading inside active subject
      if (activeSubject) {
        const uMatch = line.match(unitHeaderRe);
        if (uMatch) {
          const uRaw = uMatch[1].toUpperCase();
          const unitNum = ROMAN_TO_NUM[uRaw] || Number(uRaw) || activeSubject.units.length + 1;
          let uTitle = (uMatch[2] || '').trim();
          let hours = 0;
          const hrMatch = uTitle.match(/(?:\(?\s*(?:lectures?|hrs?|hours?)\s*[:=]?\s*(\d{1,3})\s*\)?|\(?\s*(\d{1,3})\s*(?:hrs?|hours?|lectures?)\s*\)?)/i);
          if (hrMatch) {
            hours = Number(hrMatch[1] || hrMatch[2]) || 0;
            uTitle = uTitle.replace(hrMatch[0], '').replace(/[-–:,()]+$/, '').trim();
          }

          let existingUnit = activeSubject.units.find((u) => u.unitNumber === unitNum);
          if (!existingUnit) {
            existingUnit = {
              unitNumber: unitNum,
              title: uTitle || `Unit ${unitNum}`,
              description: '',
              hours,
              marksWeightage: 0,
              topics: [],
            };
            activeSubject.units.push(existingUnit);
          }
          activeUnit = existingUnit;
          continue;
        }

        // 5. Capture topics under activeUnit
        if (activeUnit) {
          if (
            /^(?:C\)\s*Course\s*Outcomes|D\)\s*REFERENCES?|reference|text\s*books?|suggested\s*reading|course\s*outcomes?|learning\s*outcomes?|evaluation|assessment|teaching\s*methodology|scheme\s*of\s*examination|format\s*of\s*theory|total\s*\d+$)/i.test(line)
          ) {
            activeUnit = null;
            continue;
          }
          if (sMatch && line.length < 60 && /^(?:semester|sem\.?)\s*[:\-–]*\s*(?:viii|vii|vi|iv|v|iii|ii|i|[1-8])\b/i.test(line)) {
            activeUnit = null;
            continue;
          }
          if (/^(?:F\.Y\.|S\.Y\.|T\.Y\.)\s*B\.Sc/i.test(line)) {
            activeUnit = null;
            continue;
          }

          const topicNumMatch = line.match(/^(\d+\.\d+(?:\.\d+)?)\s*[:\-–.)]?\s*(.+)$/);
          const bulletMatch = line.match(/^[•●▪\-*]\s*(.+)$/);
          const practicalRowMatch =
            activeUnit.title === 'Practical Assignments' && line.match(/^(\d{1,2})\s+(To\s+.{5,140})$/i);

          if (topicNumMatch) {
            activeUnit.topics.push({
              topicNumber: topicNumMatch[1],
              title: topicNumMatch[2].trim().slice(0, 200),
              subtopics: [],
            });
          } else if (bulletMatch) {
            activeUnit.topics.push({
              topicNumber: `${activeUnit.unitNumber}.${activeUnit.topics.length + 1}`,
              title: bulletMatch[1].trim().slice(0, 200),
              subtopics: [],
            });
          } else if (practicalRowMatch) {
            activeUnit.topics.push({
              topicNumber: `${activeUnit.unitNumber}.${practicalRowMatch[1]}`,
              title: practicalRowMatch[2].trim().slice(0, 200),
              subtopics: [],
            });
          }
        }
      }
    }
  }

  // Finalize confidence scores and strip temporary pageNums
  const cleanedSubjects = subjects.map(({ pageNums, ...rest }) => {
    const units = (rest.units || []).sort((a, b) => a.unitNumber - b.unitNumber);
    const { confidence, confidenceScore } = computeConfidence({ ...rest, units });
    return {
      ...rest,
      units,
      confidence,
      confidenceScore,
    };
  });

  if (!process.env.GEMINI_API_KEY) {
    warnings.push(
      'GEMINI_API_KEY is not configured in server/.env. Using the built-in structured PDF parser (add GEMINI_API_KEY for AI-enhanced extraction).'
    );
  }
  if (cleanedSubjects.length === 0) {
    warnings.push(
      'No subjects were automatically detected in this PDF. You can add subjects manually in the preview screen.'
    );
  }
  const missingCodeCount = cleanedSubjects.filter((s) => !s.code).length;
  if (missingCodeCount > 0) {
    warnings.push(
      `${missingCodeCount} detected subject(s) have no course code in the PDF. Please review and assign codes before confirming.`
    );
  }
  const missingSemCount = cleanedSubjects.filter((s) => !s.semester).length;
  if (missingSemCount > 0) {
    warnings.push(
      `${missingSemCount} detected subject(s) are missing a semester label. Please verify before confirming.`
    );
  }

  return { courseName, academicYear, subjects: cleanedSubjects, warnings };
};

/**
 * Normalizes AI/parser extracted subjects without inventing missing values.
 */
const sanitizeExtractedSubjects = (rawSubjects = [], defaults = {}) => {
  return rawSubjects
    .filter((s) => s && (String(s.name || '').trim() || String(s.code || '').trim()))
    .map((s, idx) => {
      const code = String(s.code || '').trim().toUpperCase();
      const semester = normalizeSemesterLabel(s.semester || '') || inferSemesterFromCode(code);
      const yearLevel =
        ['FY', 'SY', 'TY', 'Other'].includes(s.yearLevel)
          ? s.yearLevel
          : inferYearLevelFromSemester(semester) || inferYearLevelFromCode(code);
      const units = Array.isArray(s.units)
        ? s.units
            .filter((u) => u && String(u.title || '').trim())
            .map((u, uIdx) => ({
              unitNumber: Number(u.unitNumber) || uIdx + 1,
              title: String(u.title).trim(),
              description: String(u.description || '').trim(),
              hours: Math.max(0, Number(u.hours) || 0),
              marksWeightage: Math.max(0, Number(u.marksWeightage) || 0),
              topics: Array.isArray(u.topics)
                ? u.topics
                    .filter((t) => t && String(t.title || '').trim())
                    .map((t, tIdx) => ({
                      topicNumber: String(t.topicNumber || `${uIdx + 1}.${tIdx + 1}`).trim(),
                      title: String(t.title).trim(),
                      subtopics: Array.isArray(t.subtopics) ? t.subtopics.map(String).filter(Boolean) : [],
                    }))
                : [],
            }))
        : [];
      const base = {
        tempId: s.tempId || `sub-${idx + 1}-${Date.now()}`,
        selected: s.selected !== undefined ? Boolean(s.selected) : true,
        name: String(s.name || '').trim(),
        code,
        isCodeSystemGenerated: Boolean(s.isCodeSystemGenerated) && Boolean(code),
        courseProgram: String(s.courseProgram || defaults.courseName || '').trim(),
        academicYear: String(s.academicYear || defaults.academicYear || '').trim(),
        yearLevel,
        semester,
        subjectType: sanitizeSubjectType(s.subjectType, code),
        credits: Math.max(0, Number(s.credits) || 0),
        totalMarks: Math.max(0, Number(s.totalMarks) || 0),
        examPatternNote: String(s.examPatternNote || '').trim(),
        description: String(s.description || '').trim(),
        pageRef: String(s.pageRef || '').trim(),
        units,
      };
      const { confidence, confidenceScore } = computeConfidence(base);
      return { ...base, confidence, confidenceScore };
    });
};

/**
 * Checks extracted subjects against existing Subject records to prevent duplicates.
 * Matches by code (if present) OR normalized (name + courseProgram + semester).
 */
const classifyDuplicates = (extractedSubjects = [], existingSubjects = []) => {
  const byCode = new Map();
  const byKey = new Map();

  for (const ex of existingSubjects) {
    if (ex.code) byCode.set(String(ex.code).toUpperCase().trim(), ex);
    const key = [
      normalizeStr(ex.name),
      normalizeStr(ex.courseProgram),
      normalizeStr(ex.semester),
    ].join('|');
    if (normalizeStr(ex.name)) byKey.set(key, ex);
  }

  return extractedSubjects.map((sub) => {
    const codeKey = String(sub.code || '').toUpperCase().trim();
    const compositeKey = [
      normalizeStr(sub.name),
      normalizeStr(sub.courseProgram),
      normalizeStr(sub.semester),
    ].join('|');

    const match = (codeKey && byCode.get(codeKey)) || byKey.get(compositeKey) || null;
    if (match) {
      const preservedAction =
        sub.conflictAction && ['update', 'skip', 'review'].includes(sub.conflictAction)
          ? sub.conflictAction
          : 'skip';
      return {
        ...sub,
        duplicateStatus: 'duplicate',
        existingSubjectId: match._id,
        existingSubjectSummary: {
          _id: match._id,
          name: match.name,
          code: match.code,
          courseProgram: match.courseProgram,
          academicYear: match.academicYear || '',
          yearLevel: match.yearLevel || '',
          semester: match.semester,
          credits: match.credits,
          subjectType: match.subjectType,
        },
        conflictAction: preservedAction,
        selected: preservedAction !== 'skip' ? sub.selected : false,
      };
    }

    return {
      ...sub,
      duplicateStatus: 'new',
      existingSubjectId: null,
      existingSubjectSummary: null,
      conflictAction: 'create',
    };
  });
};

/**
 * Organizes subjects into:
 * Course -> Academic Year -> FY/SY/TY -> Semester -> Subjects -> Units -> Topics
 */
const buildHierarchy = (subjects = []) => {
  const tree = {};
  for (const sub of subjects) {
    const course = sub.courseProgram || 'Unspecified Course';
    const ay = sub.academicYear || 'Unspecified Academic Year';
    const yr = sub.yearLevel || 'Unspecified Year';
    const sem = sub.semester || 'Unspecified Semester';

    if (!tree[course]) tree[course] = {};
    if (!tree[course][ay]) tree[course][ay] = {};
    if (!tree[course][ay][yr]) tree[course][ay][yr] = {};
    if (!tree[course][ay][yr][sem]) tree[course][ay][yr][sem] = [];
    tree[course][ay][yr][sem].push(sub);
  }
  return tree;
};

/**
 * Main extraction pipeline: PDF text extraction -> Scanned detection -> AI (if configured) or Structured Parser.
 */
const extractSubjectsFromSyllabusPdf = async ({
  filePath,
  defaultCourse = '',
  defaultAcademicYear = '',
}) => {
  const { pages, totalPages, isScanned } = await extractPdfPages(filePath);

  if (isScanned) {
    return {
      totalPages,
      extractionMethod: 'ocr_needed',
      courseName: defaultCourse || '',
      academicYear: defaultAcademicYear || '',
      subjects: [],
      warnings: [
        'This PDF appears to be scanned (image-only) with almost no selectable text. OCR processing is required before automatic subject extraction.',
      ],
    };
  }

  // Try Gemini AI on the backend if GEMINI_API_KEY is configured
  if (process.env.GEMINI_API_KEY) {
    try {
      const aiResult = await extractWithGeminiAI({ pages, defaultCourse, defaultAcademicYear });
      const subjects = sanitizeExtractedSubjects(aiResult.subjects, {
        courseName: aiResult.courseName || defaultCourse,
        academicYear: aiResult.academicYear || defaultAcademicYear,
      });
      return {
        totalPages,
        extractionMethod: 'gemini_ai',
        courseName: aiResult.courseName || defaultCourse || '',
        academicYear: aiResult.academicYear || defaultAcademicYear || '',
        subjects,
        warnings:
          subjects.length === 0
            ? ['AI analysis found no subjects in the uploaded PDF. You can add subjects manually.']
            : [],
      };
    } catch (err) {
      const fallback = extractWithStructuredParser({ pages, defaultCourse, defaultAcademicYear });
      fallback.warnings.unshift(`Gemini AI extraction failed (${err.message}); used built-in structured PDF parser instead.`);
      return {
        totalPages,
        extractionMethod: 'structured_parser',
        ...fallback,
      };
    }
  }

  // Built-in structured parser (works offline without API keys)
  const parsed = extractWithStructuredParser({ pages, defaultCourse, defaultAcademicYear });
  return {
    totalPages,
    extractionMethod: 'structured_parser',
    ...parsed,
  };
};

module.exports = {
  extractPdfPages,
  extractSubjectsFromSyllabusPdf,
  extractWithGeminiAI,
  extractWithStructuredParser,
  sanitizeExtractedSubjects,
  classifyDuplicates,
  buildHierarchy,
  createPageBatches,
  mergeExtractedBatchSubjects,
  getGeminiTimeoutMs,
  getBatchPageSize,
  normalizeSemesterLabel,
  inferYearLevelFromSemester,
};
