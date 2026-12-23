const fs = require('fs');
const path = require('path');
const SyllabusImportDraft = require('../models/SyllabusImportDraft');
const Subject = require('../models/Subject');
const Syllabus = require('../models/Syllabus');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { safeUnlink } = require('../middleware/upload');
const { logAudit } = require('../utils/auditLogger');
const { getSystemConfig } = require('../utils/configService');
const {
  extractPdfPages,
  extractWithGeminiAI,
  extractWithStructuredParser,
  sanitizeExtractedSubjects,
  classifyDuplicates,
  buildHierarchy,
  createPageBatches,
  mergeExtractedBatchSubjects,
  getGeminiTimeoutMs,
  getBatchPageSize,
} = require('../services/pdfSyllabusExtractor');

const bumpVersionString = (ver = '1.0') => {
  const parts = String(ver).split('.');
  const major = Number(parts[0]) || 1;
  const minor = Number(parts[1]);
  if (!Number.isNaN(minor)) return `${major}.${minor + 1}`;
  return `${major + 1}.0`;
};

/**
 * Resolve department scope: Department users use their own departmentId;
 * Admin users may pass req.body.departmentId / req.query.departmentId or fall back.
 */
const resolveDepartmentId = (req) => {
  if (req.user.role === 'admin') {
    return req.body?.departmentId || req.query?.departmentId || req.user.departmentId;
  }
  return req.user.departmentId;
};

/**
 * Background worker that processes PDF page batches sequentially, preserving every completed batch.
 * Falls back per-batch to built-in structured parser if Gemini fails; never emits false AI success.
 */
const runBatchExtractionJob = async ({ draftId, pages, defaultCourse, defaultAcademicYear, batchIndices = null }) => {
  const draft = await SyllabusImportDraft.findById(draftId);
  if (!draft) return;

  const totalBatches = draft.batches.length;
  const targetIndices =
    Array.isArray(batchIndices) && batchIndices.length > 0
      ? new Set(batchIndices)
      : new Set(draft.batches.map((b) => b.batchIndex));

  const timeoutMs = getGeminiTimeoutMs();
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
  let detectedCourse = draft.courseName || defaultCourse || '';
  let detectedAY = draft.academicYear || defaultAcademicYear || '';

  for (const batchMeta of draft.batches) {
    if (!targetIndices.has(batchMeta.batchIndex)) continue;

    const batchPages = pages.filter(
      (p) => p.pageNumber >= batchMeta.startPage && p.pageNumber <= batchMeta.endPage
    );

    const completedSoFar = draft.batches.filter((b) => b.status === 'completed').length;
    draft.progress = {
      stage: `Processing batch ${batchMeta.batchIndex + 1} of ${totalBatches}`,
      completedBatches: completedSoFar,
      totalBatches,
      percent: Math.round((completedSoFar / Math.max(1, totalBatches)) * 90),
      currentBatchLabel: `Pages ${batchMeta.startPage}-${batchMeta.endPage}`,
      updatedAt: new Date(),
    };
    batchMeta.status = 'processing';
    batchMeta.attempts = (batchMeta.attempts || 0) + 1;
    draft.markModified('batches');
    await draft.save();

    let batchSubjects = [];
    let method = 'structured_parser';
    let batchErr = '';

    if (hasGeminiKey) {
      try {
        const aiRes = await extractWithGeminiAI({
          pages: batchPages,
          defaultCourse: detectedCourse,
          defaultAcademicYear: detectedAY,
          timeoutMs,
        });
        if (!detectedCourse && aiRes.courseName) detectedCourse = aiRes.courseName;
        if (!detectedAY && aiRes.academicYear) detectedAY = aiRes.academicYear;
        batchSubjects = sanitizeExtractedSubjects(aiRes.subjects || [], {
          courseName: detectedCourse,
          academicYear: detectedAY,
        });
        method = 'gemini_ai';
      } catch (err) {
        batchErr = err.message || 'Gemini AI failed';
        // Fallback THIS batch only to built-in structured parser
        const parsed = extractWithStructuredParser({
          pages: batchPages,
          defaultCourse: detectedCourse,
          defaultAcademicYear: detectedAY,
        });
        if (!detectedCourse && parsed.courseName) detectedCourse = parsed.courseName;
        if (!detectedAY && parsed.academicYear) detectedAY = parsed.academicYear;
        batchSubjects = parsed.subjects || [];
        method = 'structured_parser';
      }
    } else {
      const parsed = extractWithStructuredParser({
        pages: batchPages,
        defaultCourse: detectedCourse,
        defaultAcademicYear: detectedAY,
      });
      if (!detectedCourse && parsed.courseName) detectedCourse = parsed.courseName;
      if (!detectedAY && parsed.academicYear) detectedAY = parsed.academicYear;
      batchSubjects = parsed.subjects || [];
      method = 'structured_parser';
    }

    batchMeta.status = 'completed';
    batchMeta.method = method;
    batchMeta.subjectsCount = batchSubjects.length;
    batchMeta.error = batchErr;
    batchMeta.subjects = batchSubjects;
    batchMeta.processedAt = new Date();
    draft.markModified('batches');
    await draft.save();
  }

  // Merge all completed batches, deduplicate, and classify against existing subjects
  draft.progress = {
    stage: 'Validating & merging extracted results',
    completedBatches: draft.batches.filter((b) => b.status === 'completed').length,
    totalBatches,
    percent: 95,
    currentBatchLabel: 'Deduplicating across batches',
    updatedAt: new Date(),
  };
  await draft.save();

  const mergedSubjects = mergeExtractedBatchSubjects(
    draft.batches.filter((b) => b.status === 'completed').map((b) => b.subjects || [])
  );
  const existingSubjects = await Subject.find({ departmentId: draft.departmentId }).lean();
  draft.subjects = classifyDuplicates(mergedSubjects, existingSubjects);
  draft.courseName = detectedCourse || draft.courseName;
  draft.academicYear = detectedAY || draft.academicYear;

  const geminiBatches = draft.batches.filter((b) => b.method === 'gemini_ai').length;
  const parserBatches = draft.batches.filter((b) => b.method === 'structured_parser').length;
  const failedBatches = draft.batches.filter((b) => b.status === 'failed').length;

  const warnings = [];
  if (!hasGeminiKey) {
    warnings.push('GEMINI_API_KEY is not configured in server/.env. All batches used the built-in structured PDF parser.');
  } else if (geminiBatches === 0 && parserBatches > 0) {
    warnings.push(`Gemini AI failed for all ${parserBatches} batch(es); results came from the built-in structured PDF parser.`);
  } else if (geminiBatches > 0 && parserBatches > 0) {
    warnings.push(`Mixed extraction: ${geminiBatches} batch(es) processed by Gemini AI, ${parserBatches} batch(es) fell back to the built-in structured PDF parser.`);
  }
  const missingCodes = draft.subjects.filter((s) => !s.code).length;
  if (missingCodes > 0) {
    warnings.push(`${missingCodes} subject(s) have no official course code in the PDF. You can enter codes manually or generate internal placeholder codes.`);
  }

  draft.extractionMethod =
    geminiBatches > 0 && parserBatches === 0
      ? 'gemini_ai'
      : geminiBatches > 0 && parserBatches > 0
      ? 'mixed'
      : 'structured_parser';
  draft.extractionWarnings = warnings;
  draft.jobStatus = failedBatches > 0 ? 'partial' : 'completed';
  draft.progress = {
    stage: 'Extraction completed',
    completedBatches: draft.batches.filter((b) => b.status === 'completed').length,
    totalBatches,
    percent: 100,
    currentBatchLabel: `${draft.subjects.length} unique subject(s) extracted`,
    updatedAt: new Date(),
  };
  draft.markModified('subjects');
  await draft.save();
};

/**
 * POST /api/syllabi/ai-import/extract
 * Starts asynchronous batched PDF extraction and returns 202 with draft & initial progress.
 */
const extractSyllabusPdf = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new AppError('Please upload a syllabus PDF file.', 400);
  }
  const ext = path.extname(req.file.originalname).toLowerCase();
  if (ext !== '.pdf') {
    safeUnlink(req.file.path);
    throw new AppError('Only PDF files are supported for AI syllabus extraction.', 400);
  }

  const deptId = resolveDepartmentId(req);
  if (!deptId) {
    safeUnlink(req.file.path);
    throw new AppError('Department ID is required.', 400);
  }

  const cfg = await getSystemConfig();
  const defaultCourse = String(req.body.courseName || '').trim() || '';
  const defaultAcademicYear = String(req.body.academicYear || '').trim() || cfg.academicYear || '';
  const syllabusVersion = String(req.body.syllabusVersion || '1.0').trim() || '1.0';

  let pdfData;
  try {
    pdfData = await extractPdfPages(req.file.path);
  } catch (err) {
    safeUnlink(req.file.path);
    throw new AppError(`Failed to read PDF file: ${err.message}`, 400);
  }

  if (pdfData.isScanned) {
    const draft = await SyllabusImportDraft.create({
      departmentId: deptId,
      uploadedBy: req.user._id,
      originalFileName: req.file.originalname,
      filePath: req.file.path,
      fileSize: req.file.size || 0,
      totalPages: pdfData.totalPages || 0,
      extractionMethod: 'ocr_needed',
      extractionWarnings: ['This PDF appears to be scanned (image-only) with almost no selectable text. OCR processing is required.'],
      courseName: defaultCourse,
      academicYear: defaultAcademicYear,
      syllabusVersion,
      status: 'Draft',
      jobStatus: 'failed',
      progress: { stage: 'OCR required', completedBatches: 0, totalBatches: 0, percent: 100, currentBatchLabel: 'Scanned PDF', updatedAt: new Date() },
      subjects: [],
    });
    return res.status(200).json({
      success: true,
      message: 'PDF appears to be scanned (image-only). OCR is required.',
      draft,
      hierarchy: {},
      extractionMethod: 'ocr_needed',
      warnings: draft.extractionWarnings,
    });
  }

  const batchSize = getBatchPageSize();
  const pageBatches = createPageBatches(pdfData.pages, batchSize);
  const draft = await SyllabusImportDraft.create({
    departmentId: deptId,
    uploadedBy: req.user._id,
    originalFileName: req.file.originalname,
    filePath: req.file.path,
    fileSize: req.file.size || 0,
    totalPages: pdfData.totalPages || 0,
    extractionMethod: process.env.GEMINI_API_KEY ? 'gemini_ai' : 'structured_parser',
    courseName: defaultCourse,
    academicYear: defaultAcademicYear,
    syllabusVersion,
    status: 'Draft',
    jobStatus: 'processing',
    batchSizePages: batchSize,
    progress: {
      stage: 'Reading PDF & preparing batches',
      completedBatches: 0,
      totalBatches: pageBatches.length,
      percent: 5,
      currentBatchLabel: `${pageBatches.length} batch(es) (${batchSize} pages/batch)`,
      updatedAt: new Date(),
    },
    batches: pageBatches.map((b) => ({
      batchIndex: b.batchIndex,
      startPage: b.startPage,
      endPage: b.endPage,
      status: 'pending',
      method: 'none',
      subjectsCount: 0,
      attempts: 0,
      error: '',
      subjects: [],
    })),
    subjects: [],
  });

  await logAudit({
    user: req.user,
    action: 'SYLLABUS_AI_EXTRACT_STARTED',
    recordType: 'SyllabusImportDraft',
    recordId: draft._id,
    details: {
      fileName: draft.originalFileName,
      totalPages: draft.totalPages,
      totalBatches: pageBatches.length,
      batchSizePages: batchSize,
    },
    req,
  });

  // Launch background batch extraction without blocking HTTP response
  setImmediate(() => {
    runBatchExtractionJob({
      draftId: draft._id,
      pages: pdfData.pages,
      defaultCourse,
      defaultAcademicYear,
    }).catch(async (err) => {
      console.error(`[Syllabus Batch Job] Failed for draft ${draft._id}:`, err.message);
      await SyllabusImportDraft.findByIdAndUpdate(draft._id, {
        jobStatus: 'failed',
        $push: { extractionWarnings: `Background extraction error: ${err.message}` },
      });
    });
  });

  res.status(202).json({
    success: true,
    message: `Started background extraction across ${pageBatches.length} batch(es) (${batchSize} pages/batch). You can leave this page and return anytime.`,
    draft,
    hierarchy: {},
    extractionMethod: draft.extractionMethod,
    warnings: [],
  });
});

/**
 * POST /api/syllabi/ai-import/drafts/:id/retry-failed
 * Retries only failed batches or parser-fallback batches without losing previous results.
 */
const retryFailedBatches = asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id };
  if (req.user.role !== 'admin') filter.departmentId = req.user.departmentId;

  const draft = await SyllabusImportDraft.findOne(filter);
  if (!draft) throw new AppError('Syllabus import draft not found.', 404);
  if (!draft.filePath || !fs.existsSync(draft.filePath)) {
    throw new AppError('Original PDF file is missing on server.', 404);
  }
  if (draft.jobStatus === 'processing') {
    throw new AppError('Extraction is already running for this draft.', 409);
  }

  const targetBatches = draft.batches
    .filter((b) => b.status === 'failed' || (req.body.includeFallback && b.method === 'structured_parser'))
    .map((b) => b.batchIndex);

  if (targetBatches.length === 0) {
    return res.json({ success: true, message: 'No failed batches to retry.', draft });
  }

  const pdfData = await extractPdfPages(draft.filePath);
  draft.jobStatus = 'processing';
  draft.progress = {
    stage: `Retrying ${targetBatches.length} batch(es)`,
    completedBatches: draft.batches.length - targetBatches.length,
    totalBatches: draft.batches.length,
    percent: 10,
    currentBatchLabel: 'Resuming extraction',
    updatedAt: new Date(),
  };
  await draft.save();

  setImmediate(() => {
    runBatchExtractionJob({
      draftId: draft._id,
      pages: pdfData.pages,
      defaultCourse: draft.courseName,
      defaultAcademicYear: draft.academicYear,
      batchIndices: targetBatches,
    }).catch((err) => console.error(`[Syllabus Retry Job] Error:`, err.message));
  });

  res.status(202).json({
    success: true,
    message: `Retrying ${targetBatches.length} batch(es) in the background.`,
    draft,
  });
});

/**
 * GET /api/syllabi/ai-import/drafts
 */
const getImportDrafts = asyncHandler(async (req, res) => {
  const deptId = resolveDepartmentId(req);
  const filter = deptId ? { departmentId: deptId } : {};
  if (req.query.status) filter.status = req.query.status;

  const drafts = await SyllabusImportDraft.find(filter)
    .select('-subjects.units.topics.subtopics')
    .sort({ createdAt: -1 })
    .limit(25)
    .lean();

  res.json({ success: true, drafts });
});

/**
 * GET /api/syllabi/ai-import/drafts/:id
 */
const getImportDraftById = asyncHandler(async (req, res) => {
  const deptId = resolveDepartmentId(req);
  const filter = { _id: req.params.id };
  if (req.user.role !== 'admin') filter.departmentId = deptId;

  const draft = await SyllabusImportDraft.findOne(filter).lean();
  if (!draft) throw new AppError('Syllabus import draft not found.', 404);

  const existingSubjects = await Subject.find({ departmentId: draft.departmentId }).lean();
  const refreshedSubjects =
    draft.status === 'Draft' ? classifyDuplicates(draft.subjects, existingSubjects) : draft.subjects;

  res.json({
    success: true,
    draft: { ...draft, subjects: refreshedSubjects },
    hierarchy: buildHierarchy(refreshedSubjects),
  });
});

/**
 * PUT /api/syllabi/ai-import/drafts/:id
 * Save edits made during preview/review (keeps status as Draft).
 */
const updateImportDraft = asyncHandler(async (req, res) => {
  const deptId = resolveDepartmentId(req);
  const filter = { _id: req.params.id };
  if (req.user.role !== 'admin') filter.departmentId = deptId;

  const draft = await SyllabusImportDraft.findOne(filter);
  if (!draft) throw new AppError('Syllabus import draft not found.', 404);
  if (draft.status !== 'Draft') {
    throw new AppError(`Draft in "${draft.status}" status cannot be edited.`, 400);
  }

  const { courseName, academicYear, syllabusVersion, subjects } = req.body;
  if (courseName !== undefined) draft.courseName = String(courseName).trim();
  if (academicYear !== undefined) draft.academicYear = String(academicYear).trim();
  if (syllabusVersion !== undefined) draft.syllabusVersion = String(syllabusVersion).trim() || '1.0';

  if (Array.isArray(subjects)) {
    const prevByTempId = new Map((draft.subjects || []).map((p) => [p.tempId, p]));
    const sanitized = sanitizeExtractedSubjects(subjects, {
      courseName: draft.courseName,
      academicYear: draft.academicYear,
    }).map((s, idx) => {
      const prev = prevByTempId.get(s.tempId);
      return {
        ...s,
        conflictAction: subjects[idx]?.conflictAction || s.conflictAction,
        selected:
          prev?.importStatus === 'imported' || prev?.importStatus === 'updated'
            ? false
            : subjects[idx]?.selected !== undefined
            ? Boolean(subjects[idx].selected)
            : false,
        importStatus: prev?.importStatus || subjects[idx]?.importStatus || 'draft',
        importedSubjectId: prev?.importedSubjectId || null,
        importedAt: prev?.importedAt || null,
      };
    });
    const existingSubjects = await Subject.find({ departmentId: draft.departmentId }).lean();
    draft.subjects = classifyDuplicates(sanitized, existingSubjects);
  }

  await draft.save();

  res.json({
    success: true,
    message: 'Draft changes saved.',
    draft,
    hierarchy: buildHierarchy(draft.subjects),
  });
});

/**
 * POST /api/syllabi/ai-import/drafts/:id/confirm
 * Creates/updates selected subjects in the EXISTING Subject & Syllabus collections.
 * Never overwrites published syllabi; creates a new version instead.
 */
const confirmImportDraft = asyncHandler(async (req, res) => {
  const deptId = resolveDepartmentId(req);
  const filter = { _id: req.params.id };
  if (req.user.role !== 'admin') filter.departmentId = deptId;

  const draft = await SyllabusImportDraft.findOne(filter);
  if (!draft) throw new AppError('Syllabus import draft not found.', 404);
  if (draft.status === 'Cancelled') {
    throw new AppError('Cancelled draft cannot be confirmed.', 400);
  }

  // Optionally accept final edited subjects payload on confirm (preserving importStatus for already imported rows)
  if (Array.isArray(req.body?.subjects)) {
    const prevByTempId = new Map((draft.subjects || []).map((p) => [p.tempId, p]));
    const sanitized = sanitizeExtractedSubjects(req.body.subjects, {
      courseName: req.body.courseName || draft.courseName,
      academicYear: req.body.academicYear || draft.academicYear,
    }).map((s, idx) => {
      const prev = prevByTempId.get(s.tempId);
      const alreadyDone = prev?.importStatus === 'imported' || prev?.importStatus === 'updated';
      return {
        ...s,
        conflictAction: req.body.subjects[idx]?.conflictAction || s.conflictAction,
        selected: alreadyDone
          ? false
          : req.body.subjects[idx]?.selected !== undefined
          ? Boolean(req.body.subjects[idx].selected)
          : false,
        importStatus: prev?.importStatus || req.body.subjects[idx]?.importStatus || 'draft',
        importedSubjectId: prev?.importedSubjectId || null,
        importedAt: prev?.importedAt || null,
      };
    });
    const existing = await Subject.find({ departmentId: draft.departmentId }).lean();
    draft.subjects = classifyDuplicates(sanitized, existing);
  }

  if (req.body?.syllabusVersion) {
    draft.syllabusVersion = String(req.body.syllabusVersion).trim();
  }

  const created = [];
  const updated = [];
  const skipped = [];
  const syllabiCreated = [];
  const errors = [];

  for (const sub of draft.subjects) {
    // Never re-process already imported/updated subjects
    if (sub.importStatus === 'imported' || sub.importStatus === 'updated') {
      continue;
    }

    // Leave unselected subjects untouched in Draft
    if (!sub.selected) {
      continue;
    }

    if (sub.conflictAction === 'skip') {
      skipped.push({ code: sub.code || '(no code)', name: sub.name, reason: 'Skipped by user' });
      continue;
    }

    if (sub.conflictAction === 'review') {
      skipped.push({ code: sub.code || '(no code)', name: sub.name, reason: 'Marked for later review' });
      continue;
    }

    if (!sub.name) {
      errors.push({ code: sub.code || '(no code)', name: '(missing)', reason: 'Subject name is required' });
      continue;
    }

    try {
      const cleanedCode = sub.code ? String(sub.code).toUpperCase().trim() : null;
      const isSysGen = Boolean(sub.isCodeSystemGenerated) && Boolean(cleanedCode);
      const codeMissingWarn = !cleanedCode || isSysGen;
      const normName = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

      let subjectDoc = null;
      if (sub.duplicateStatus === 'duplicate' && sub.existingSubjectId) {
        if (sub.conflictAction !== 'update') {
          skipped.push({ code: cleanedCode || '(no code)', name: sub.name, reason: 'Duplicate kept unchanged' });
          continue;
        }
        subjectDoc = await Subject.findOne({ _id: sub.existingSubjectId, departmentId: draft.departmentId });
        if (subjectDoc) {
          subjectDoc.name = sub.name;
          if (cleanedCode) {
            subjectDoc.code = cleanedCode;
            subjectDoc.isCodeSystemGenerated = isSysGen;
          }
          subjectDoc.codeMissingWarning = !subjectDoc.code || subjectDoc.isCodeSystemGenerated;
          if (sub.courseProgram) subjectDoc.courseProgram = sub.courseProgram;
          if (sub.academicYear) subjectDoc.academicYear = sub.academicYear;
          if (sub.yearLevel) subjectDoc.yearLevel = sub.yearLevel;
          if (sub.semester) subjectDoc.semester = sub.semester;
          if (sub.subjectType) subjectDoc.subjectType = sub.subjectType;
          if (sub.credits > 0) subjectDoc.credits = sub.credits;
          if (sub.totalMarks > 0) subjectDoc.totalMarks = sub.totalMarks;
          if (sub.examPatternNote) subjectDoc.examPatternNote = sub.examPatternNote;
          subjectDoc.sourcePdfName = draft.originalFileName;
          if (sub.pageRef) subjectDoc.sourcePageRef = sub.pageRef;
          await subjectDoc.save();
          sub.importStatus = 'updated';
          sub.importedSubjectId = subjectDoc._id;
          sub.importedAt = new Date();
          sub.selected = false;
          updated.push({ _id: subjectDoc._id, code: subjectDoc.code, name: subjectDoc.name });
        }
      } else {
        // Double-check duplicate right before create (by code if present, else by normalized name/course/semester/AY)
        let dup = null;
        if (cleanedCode) {
          dup = await Subject.findOne({ departmentId: draft.departmentId, code: cleanedCode });
        } else {
          const candidates = await Subject.find({
            departmentId: draft.departmentId,
          }).select('name courseProgram semester academicYear').lean();
          dup = candidates.find(
            (c) =>
              normName(c.name) === normName(sub.name) &&
              normName(c.courseProgram) === normName(sub.courseProgram || draft.courseName) &&
              normName(c.semester) === normName(sub.semester) &&
              (!sub.academicYear || !c.academicYear || normName(c.academicYear) === normName(sub.academicYear))
          );
        }
        if (dup) {
          skipped.push({ code: cleanedCode || '(no code)', name: sub.name, reason: 'Duplicate subject already exists in department' });
          continue;
        }
        subjectDoc = await Subject.create({
          name: sub.name,
          code: cleanedCode,
          isCodeSystemGenerated: isSysGen,
          codeMissingWarning: codeMissingWarn,
          departmentId: draft.departmentId,
          description: sub.description || `${sub.courseProgram || ''} ${sub.yearLevel || ''} ${sub.semester || ''}`.trim(),
          courseProgram: sub.courseProgram || draft.courseName || 'BCS',
          academicYear: sub.academicYear || draft.academicYear || '',
          yearLevel: sub.yearLevel || '',
          semester: sub.semester || '',
          subjectType: sub.subjectType || 'Theory',
          credits: sub.credits > 0 ? sub.credits : 4,
          totalMarks: sub.totalMarks || 0,
          examPatternNote: sub.examPatternNote || '',
          sourcePdfName: draft.originalFileName,
          sourcePageRef: sub.pageRef || '',
          status: 'active',
          createdBy: req.user._id,
        });
        sub.importStatus = 'imported';
        sub.importedSubjectId = subjectDoc._id;
        sub.importedAt = new Date();
        sub.selected = false;
        created.push({ _id: subjectDoc._id, code: subjectDoc.code, name: subjectDoc.name });
      }

      // Create a new Syllabus version (never overwriting previously published syllabi)
      if (subjectDoc && Array.isArray(sub.units) && sub.units.length > 0) {
        let ver = draft.syllabusVersion || '1.0';
        while (await Syllabus.exists({ departmentId: draft.departmentId, subjectId: subjectDoc._id, version: ver })) {
          ver = bumpVersionString(ver);
        }

        const syllabusDoc = await Syllabus.create({
          departmentId: draft.departmentId,
          subjectId: subjectDoc._id,
          courseProgram: subjectDoc.courseProgram,
          semester: subjectDoc.semester,
          version: ver,
          title: `${subjectDoc.name} Syllabus v${ver}`,
          academicYear: subjectDoc.academicYear || draft.academicYear || '2025-26',
          documentPath: draft.filePath,
          documentName: draft.originalFileName,
          status: 'draft',
          isActive: false,
          units: sub.units.map((u, uIdx) => ({
            unitNumber: Number(u.unitNumber) || uIdx + 1,
            title: u.title,
            description: u.description || '',
            hours: Number(u.hours) || 0,
            marksWeightage: Number(u.marksWeightage) || 0,
            topics: (u.topics || []).map((t, tIdx) => ({
              topicNumber: t.topicNumber || `${uIdx + 1}.${tIdx + 1}`,
              title: t.title,
              subtopics: t.subtopics || [],
              learningOutcomes: [],
            })),
          })),
          createdBy: req.user._id,
        });
        syllabiCreated.push({ _id: syllabusDoc._id, subjectCode: subjectDoc.code, version: syllabusDoc.version });
      }
    } catch (err) {
      errors.push({ code: sub.code, name: sub.name, reason: err.message });
    }
  }

  const remainingDraftCount = draft.subjects.filter((s) => s.importStatus === 'draft').length;
  const importedTotalCount = draft.subjects.filter(
    (s) => s.importStatus === 'imported' || s.importStatus === 'updated'
  ).length;

  // Keep draft in 'Draft' status as long as ANY unselected/unimported subject remains!
  if (remainingDraftCount === 0 && draft.subjects.length > 0) {
    draft.status = 'Confirmed';
    draft.confirmedAt = new Date();
  } else {
    draft.status = 'Draft';
  }

  draft.confirmSummary = {
    createdCount: created.length,
    updatedCount: updated.length,
    skippedCount: skipped.length,
    syllabiCreatedCount: syllabiCreated.length,
    errorCount: errors.length,
    remainingDraftCount,
    importedTotalCount,
    totalSubjectsCount: draft.subjects.length,
    created,
    updated,
    skipped,
    syllabiCreated,
    errors,
  };
  draft.markModified('subjects');
  await draft.save();

  await logAudit({
    user: req.user,
    action: 'SYLLABUS_AI_IMPORT_CONFIRMED',
    recordType: 'SyllabusImportDraft',
    recordId: draft._id,
    details: {
      createdCount: created.length,
      updatedCount: updated.length,
      skippedCount: skipped.length,
      syllabiCreatedCount: syllabiCreated.length,
      remainingDraftCount,
    },
    req,
  });

  res.json({
    success: true,
    message: `Added ${created.length} new, updated ${updated.length}, skipped ${skipped.length}${
      errors.length > 0 ? `, failed ${errors.length}` : ''
    }. ${remainingDraftCount} subject(s) remain in Draft.`,
    summary: draft.confirmSummary,
    draft,
  });
});

/**
 * GET /api/syllabi/ai-import/drafts/:id/pdf
 * Serves the original uploaded syllabus PDF inline for page-reference verification.
 */
const viewDraftPdf = asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id };
  if (req.user.role !== 'admin') filter.departmentId = req.user.departmentId;

  const draft = await SyllabusImportDraft.findOne(filter).lean();
  if (!draft) throw new AppError('Syllabus import draft not found.', 404);
  if (!draft.filePath || !fs.existsSync(draft.filePath)) {
    throw new AppError('Original PDF file is no longer available on server.', 404);
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${draft.originalFileName.replace(/"/g, '')}"`);
  fs.createReadStream(draft.filePath).pipe(res);
});

/**
 * DELETE /api/syllabi/ai-import/drafts/:id
 */
const deleteImportDraft = asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id };
  if (req.user.role !== 'admin') filter.departmentId = req.user.departmentId;

  const draft = await SyllabusImportDraft.findOne(filter);
  if (!draft) throw new AppError('Syllabus import draft not found.', 404);

  if (draft.status === 'Draft' && draft.filePath) {
    safeUnlink(draft.filePath);
  }
  await SyllabusImportDraft.deleteOne({ _id: draft._id });

  res.json({ success: true, message: 'Import draft deleted.' });
});

module.exports = {
  extractSyllabusPdf,
  retryFailedBatches,
  getImportDrafts,
  getImportDraftById,
  updateImportDraft,
  confirmImportDraft,
  viewDraftPdf,
  deleteImportDraft,
};
