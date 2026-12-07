const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Question = require('../models/Question');
const Subject = require('../models/Subject');
const Syllabus = require('../models/Syllabus');
const QuestionBankTemplate = require('../models/QuestionBankTemplate');
const QuestionBankUpload = require('../models/QuestionBankUpload');
const QuestionImportError = require('../models/QuestionImportError');
const TeacherSubjectAssignment = require('../models/TeacherSubjectAssignment');
const PaperSet = require('../models/PaperSet');
const User = require('../models/User');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { logAudit } = require('../utils/auditLogger');
const { notifyUser } = require('../services/notificationService');
const { findSimilarQuestions, normalizeText } = require('../services/similarityService');
const { parseExcel, parseCSV, parseDOCX, validateParsedRow } = require('../services/questionParserService');
const { escapeRegex } = require('../middleware/security');
const { validateQuestionInput } = require('../utils/validators');
const { safeUnlink } = require('../middleware/upload');
const { getSystemConfig } = require('../utils/configService');

const ensureTeacherAssigned = async (teacherId, subjectId) => {
  const assignment = await TeacherSubjectAssignment.findOne({
    teacherId,
    subjectId,
    status: 'active',
  });
  if (!assignment) {
    throw new AppError('You are not assigned to this subject.', 403);
  }
};

const getQuestions = asyncHandler(async (req, res) => {
  const { subjectId, approvalStatus, similarityStatus, unitNumber, marks, difficulty, search, page, limit } = req.query;
  const filter = { departmentId: req.user.departmentId };

  if (req.user.role === 'teacher') {
    const assignments = await TeacherSubjectAssignment.find({
      teacherId: req.user._id,
      status: 'active',
    }).select('subjectId');
    const assignedIds = assignments.map((a) => a.subjectId);

    if (subjectId) {
      if (!assignedIds.some((id) => String(id) === subjectId)) {
        throw new AppError('You are not assigned to this subject.', 403);
      }
      filter.subjectId = subjectId;
    } else {
      filter.subjectId = { $in: assignedIds };
    }

    // Teachers see their own questions OR Approved questions in their assigned subjects
    filter.$or = [{ createdBy: req.user._id }, { approvalStatus: 'Approved' }];
  } else if (subjectId) {
    filter.subjectId = subjectId;
  }

  if (approvalStatus) filter.approvalStatus = approvalStatus;
  if (similarityStatus) filter.similarityStatus = similarityStatus;
  if (unitNumber) filter.unitNumber = Number(unitNumber);
  if (marks) filter.marks = Number(marks);
  if (difficulty) filter.difficulty = difficulty;
  if (search) {
    const safeSearch = escapeRegex(search);
    filter.$and = [
      ...(filter.$and || []),
      {
        $or: [
          { questionText: { $regex: safeSearch, $options: 'i' } },
          { topic: { $regex: safeSearch, $options: 'i' } },
          { questionCode: { $regex: safeSearch, $options: 'i' } },
        ],
      },
    ];
  }

  const pageNum = page ? Math.max(1, Number(page)) : null;
  const limitNum = limit ? Math.min(100, Math.max(1, Number(limit))) : null;

  let query = Question.find(filter)
    .populate('subjectId', 'name code')
    .populate('createdBy', 'name email')
    .populate('similarMatches.matchedQuestionId', 'questionCode questionText unitNumber topic')
    .sort({ createdAt: -1 });

  let total = null;
  if (pageNum && limitNum) {
    total = await Question.countDocuments(filter);
    query = query.skip((pageNum - 1) * limitNum).limit(limitNum);
  }

  const questions = await query.lean();

  // Restrict answers and rubrics from other teachers
  const sanitized = questions.map((q) => {
    if (
      req.user.role === 'teacher' &&
      String(q.createdBy?._id || q.createdBy) !== String(req.user._id)
    ) {
      return { ...q, answer: '[Restricted]', markingRubric: '[Restricted]' };
    }
    return q;
  });

  res.json({
    success: true,
    questions: sanitized,
    ...(total !== null
      ? {
          pagination: {
            total,
            page: pageNum,
            limit: limitNum,
            totalPages: Math.max(1, Math.ceil(total / limitNum)),
          },
        }
      : {}),
  });
});

const createQuestion = asyncHandler(async (req, res) => {
  const {
    questionCode,
    subjectId,
    syllabusId,
    syllabusVersion,
    unitNumber,
    unitTitle,
    topic,
    questionText,
    questionType,
    options,
    language,
    marks,
    difficulty,
    bloomLevel,
    answer,
    markingRubric,
  } = req.body;

  const deptId = req.user.departmentId;
  validateQuestionInput(req.body);
  if (req.user.role === 'teacher') {
    await ensureTeacherAssigned(req.user._id, subjectId);
  }

  const subject = await Subject.findOne({ _id: subjectId, departmentId: deptId });
  if (!subject) throw new AppError('Subject not found in your department.', 404);

  const existingPool = await Question.find({ departmentId: deptId, subjectId })
    .select('questionCode questionText normalizedText unitNumber topic')
    .lean();

  const cfg = await getSystemConfig();
  const simResult = findSimilarQuestions(questionText, existingPool, cfg.similarityThreshold || 0.75);

  const question = await Question.create({
    questionCode: questionCode || `${subject.code}-Q-${Date.now().toString().slice(-5)}`,
    departmentId: deptId,
    subjectId,
    syllabusId: syllabusId || null,
    syllabusVersion: syllabusVersion || '1.0',
    unitNumber: Number(unitNumber),
    unitTitle: unitTitle || `Unit ${unitNumber}`,
    topic: topic.trim(),
    questionText: questionText.trim(),
    normalizedText: simResult.normalizedText,
    questionType,
    options: Array.isArray(options) ? options : [],
    language: language || 'English',
    marks: Number(marks),
    difficulty,
    bloomLevel,
    answer: answer || '',
    markingRubric: markingRubric || '',
    createdBy: req.user._id,
    approvalStatus: req.user.role === 'department' ? 'Approved' : 'Pending',
    similarityStatus: simResult.similarityStatus,
    similarMatches: simResult.matches.map((m) => ({
      matchedQuestionId: m.matchedQuestionId,
      score: m.score,
      matchType: m.matchType,
    })),
  });

  await logAudit({
    user: req.user,
    action: 'QUESTION_CREATED',
    recordType: 'Question',
    recordId: question._id,
    details: { questionCode: question.questionCode, subjectId: question.subjectId, marks: question.marks },
    req,
  });

  res.status(201).json({
    success: true,
    message:
      simResult.matches.length > 0
        ? 'Question saved as Pending with similarity warning.'
        : 'Question submitted for Department approval.',
    question,
    similarityMatches: simResult.matches,
  });
});

const updateQuestion = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const question = await Question.findOne({ _id: id, departmentId: req.user.departmentId });
  if (!question) throw new AppError('Question not found.', 404);

  if (req.user.role === 'teacher') {
    if (String(question.createdBy) !== String(req.user._id)) {
      throw new AppError('You can only edit your own questions.', 403);
    }
    if (question.approvalStatus === 'Approved') {
      throw new AppError('Approved questions cannot be edited directly.', 400);
    }
  }

  const editable = [
    'questionText', 'unitNumber', 'unitTitle', 'topic', 'questionType',
    'options', 'language', 'marks', 'difficulty', 'bloomLevel', 'answer', 'markingRubric',
  ];
  editable.forEach((f) => {
    if (req.body[f] !== undefined) question[f] = req.body[f];
  });
  validateQuestionInput(question);
  if (req.body.questionText) {
    question.normalizedText = normalizeText(req.body.questionText);
  }
  if (req.user.role === 'teacher' && question.approvalStatus === 'Needs Revision') {
    question.approvalStatus = 'Pending';
  }
  question.updatedBy = req.user._id;

  await question.save();

  await logAudit({
    user: req.user,
    action: 'QUESTION_UPDATED',
    recordType: 'Question',
    recordId: question._id,
    details: { questionCode: question.questionCode },
    req,
  });

  res.json({ success: true, message: 'Question updated.', question });
});

const deleteQuestion = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const question = await Question.findOne({ _id: id, departmentId: req.user.departmentId });
  if (!question) throw new AppError('Question not found.', 404);

  if (req.user.role === 'teacher') {
    if (String(question.createdBy) !== String(req.user._id)) {
      throw new AppError('You can only delete your own questions.', 403);
    }
    if (question.approvalStatus === 'Approved') {
      throw new AppError('Approved questions cannot be deleted by teachers.', 403);
    }
  }

  const usedInSet = await PaperSet.exists({ 'sections.questions.questionId': question._id });
  if (usedInSet) {
    throw new AppError('Cannot delete a question that has already been used in generated exam papers.', 400);
  }

  await Question.deleteOne({ _id: question._id });

  await logAudit({
    user: req.user,
    action: 'QUESTION_DELETED',
    recordType: 'Question',
    recordId: question._id,
    details: { questionCode: question.questionCode },
    req,
  });

  res.json({ success: true, message: 'Question deleted.' });
});

const deleteEligibleQuestions = async ({ req, questions, auditAction, extraDetails = {} }) => {
  let eligible = questions;
  let skippedUnauthorized = 0;
  let skippedApproved = 0;

  if (req.user.role === 'teacher') {
    eligible = [];
    for (const q of questions) {
      if (String(q.createdBy) !== String(req.user._id)) {
        skippedUnauthorized++;
      } else if (q.approvalStatus === 'Approved') {
        skippedApproved++;
      } else {
        eligible.push(q);
      }
    }
  }

  if (eligible.length === 0) {
    if (skippedUnauthorized > 0 && skippedApproved === 0) {
      throw new AppError('You can only delete your own questions.', 403);
    }
    throw new AppError('Approved questions cannot be deleted by teachers.', 403);
  }

  const eligibleIds = eligible.map((q) => q._id);
  const usedSets = await PaperSet.find({ 'sections.questions.questionId': { $in: eligibleIds } })
    .select('sections.questions.questionId')
    .lean();

  const usedIdSet = new Set();
  for (const ps of usedSets) {
    for (const sec of ps.sections || []) {
      for (const item of sec.questions || []) {
        if (item.questionId) usedIdSet.add(String(item.questionId));
      }
    }
  }

  const deletable = eligible.filter((q) => !usedIdSet.has(String(q._id)));
  const skippedUsedInPapers = eligible.length - deletable.length;

  if (deletable.length === 0) {
    throw new AppError('Selected question(s) cannot be deleted because they are already used in generated exam papers.', 400);
  }

  const deletableIds = deletable.map((q) => q._id);
  const result = await Question.deleteMany({
    _id: { $in: deletableIds },
    departmentId: req.user.departmentId,
  });

  const deletedCount = result.deletedCount || 0;
  const skippedCount = skippedUnauthorized + skippedApproved + skippedUsedInPapers;

  await logAudit({
    user: req.user,
    action: auditAction,
    recordType: 'Question',
    details: {
      deletedCount,
      skippedCount,
      questionCodes: deletable.slice(0, 100).map((q) => q.questionCode),
      ...extraDetails,
    },
    req,
  });

  return {
    deletedCount,
    skippedCount,
    message:
      skippedCount > 0
        ? req.user.role === 'department'
          ? `Cleared ${deletedCount} question(s). ${skippedCount} question(s) were skipped because they are used in generated papers.`
          : `Cleared ${deletedCount} question(s). ${skippedCount} question(s) were skipped (approved, unauthorized, or used in papers).`
        : `${deletedCount} question(s) deleted.`,
  };
};

const bulkDeleteQuestions = asyncHandler(async (req, res) => {
  const { questionIds } = req.body;
  if (!Array.isArray(questionIds) || questionIds.length === 0) {
    throw new AppError('Select at least one question to delete.', 400);
  }

  const uniqueIds = [...new Set(questionIds.map((id) => String(id).trim()).filter(Boolean))];
  const invalidIds = uniqueIds.filter((id) => !mongoose.Types.ObjectId.isValid(id));
  if (invalidIds.length > 0) {
    throw new AppError('One or more question IDs are invalid.', 400);
  }

  const questions = await Question.find({
    _id: { $in: uniqueIds },
    departmentId: req.user.departmentId,
  })
    .select('_id questionCode createdBy approvalStatus')
    .lean();

  if (questions.length === 0) {
    throw new AppError('No matching questions found.', 404);
  }

  const outcome = await deleteEligibleQuestions({
    req,
    questions,
    auditAction: 'QUESTIONS_BULK_DELETED',
  });

  res.json({ success: true, ...outcome });
});

const clearQuestionBank = asyncHandler(async (req, res) => {
  const { subjectId = '', approvalStatus = '' } = req.body || {};
  const filter = { departmentId: req.user.departmentId };

  if (subjectId) {
    if (!mongoose.Types.ObjectId.isValid(subjectId)) {
      throw new AppError('Invalid subject ID.', 400);
    }
    filter.subjectId = subjectId;
  }

  if (approvalStatus && ['Pending', 'Approved', 'Needs Revision', 'Rejected'].includes(approvalStatus)) {
    filter.approvalStatus = approvalStatus;
  }

  if (req.user.role === 'teacher') {
    filter.createdBy = req.user._id;
  }

  const questions = await Question.find(filter)
    .select('_id questionCode createdBy approvalStatus')
    .lean();

  if (questions.length === 0) {
    return res.json({
      success: true,
      deletedCount: 0,
      skippedCount: 0,
      message: 'Question bank is already empty.',
    });
  }

  const outcome = await deleteEligibleQuestions({
    req,
    questions,
    auditAction: 'QUESTION_BANK_CLEARED',
    extraDetails: {
      subjectId: subjectId || 'all',
      approvalStatus: approvalStatus || 'all',
    },
  });

  res.json({ success: true, ...outcome });
});

const reviewQuestion = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { approvalStatus, reviewComment } = req.body;
  if (!['Approved', 'Rejected', 'Needs Revision'].includes(approvalStatus)) {
    throw new AppError('Invalid approval status.', 400);
  }

  const question = await Question.findOne({ _id: id, departmentId: req.user.departmentId });
  if (!question) throw new AppError('Question not found.', 404);

  question.approvalStatus = approvalStatus;
  question.reviewComment = reviewComment || '';
  question.reviewedBy = req.user._id;
  question.reviewedAt = new Date();
  await question.save();

  const teacher = await User.findById(question.createdBy);
  if (teacher) {
    await notifyUser({
      recipientId: teacher._id,
      recipientEmail: teacher.email,
      departmentId: req.user.departmentId,
      title: `Question ${approvalStatus}`,
      message: `Your question (${question.questionCode}) was marked as "${approvalStatus}". ${reviewComment || ''}`,
      type: 'question_approval',
      relatedModel: 'Question',
      relatedId: question._id,
      eventKey: `q_review_${question._id}_${approvalStatus}_${question.reviewedAt.getTime()}`,
      sendEmail: true,
    });
  }

  await logAudit({
    user: req.user,
    action: `QUESTION_${approvalStatus.toUpperCase().replace(/\s+/g, '_')}`,
    recordType: 'Question',
    recordId: question._id,
    req,
  });

  res.json({ success: true, message: `Question marked as ${approvalStatus}.`, question });
});

const bulkReviewQuestions = asyncHandler(async (req, res) => {
  const { questionIds, approvalStatus, reviewComment } = req.body;
  if (!Array.isArray(questionIds) || questionIds.length === 0) {
    throw new AppError('Select at least one question.', 400);
  }
  if (!['Approved', 'Rejected', 'Needs Revision'].includes(approvalStatus)) {
    throw new AppError('Invalid approval status.', 400);
  }

  await Question.updateMany(
    { _id: { $in: questionIds }, departmentId: req.user.departmentId },
    {
      approvalStatus,
      reviewComment: reviewComment || '',
      reviewedBy: req.user._id,
      reviewedAt: new Date(),
    }
  );

  await logAudit({
    user: req.user,
    action: `QUESTIONS_BULK_${approvalStatus.toUpperCase().replace(/\s+/g, '_')}`,
    recordType: 'Question',
    details: { count: questionIds.length },
    req,
  });

  res.json({ success: true, message: `${questionIds.length} question(s) marked as ${approvalStatus}.` });
});

// --- BULK UPLOAD: STEP 1 PREVIEW ---
const uploadPreview = asyncHandler(async (req, res) => {
  if (!req.file) throw new AppError('Please upload an Excel (.xlsx), CSV (.csv), or DOCX (.docx) file.', 400);

  const { subjectId, syllabusId, templateId } = req.body;
  const deptId = req.user.departmentId;

  if (!subjectId) throw new AppError('Subject selection is required.', 400);
  if (req.user.role === 'teacher') {
    await ensureTeacherAssigned(req.user._id, subjectId);
  }

  const [subject, syllabus, template] = await Promise.all([
    Subject.findOne({ _id: subjectId, departmentId: deptId }),
    syllabusId ? Syllabus.findOne({ _id: syllabusId, departmentId: deptId, subjectId }) : null,
    templateId ? QuestionBankTemplate.findOne({ _id: templateId, departmentId: deptId }) : null,
  ]);

  if (!subject) throw new AppError('Subject not found.', 404);

  // Repeated-import prevention via SHA-256 hash (only block if questions from that upload still exist)
  const fileBuffer = fs.readFileSync(req.file.path);
  const fileHash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
  const targetSyllabusVersion = syllabus?.version || '1.0';
  const allowReimport = req.body.allowReimport === true || req.body.allowReimport === 'true';

  if (!allowReimport) {
    const previousUploads = await QuestionBankUpload.find({
      departmentId: deptId,
      subjectId,
      fileHash,
      syllabusVersion: targetSyllabusVersion,
      status: 'completed',
    })
      .sort({ createdAt: -1 })
      .lean();

    for (const prev of previousUploads) {
      const remainingCount = await Question.countDocuments({ uploadBatchId: prev._id });
      if (remainingCount > 0) {
        safeUnlink(req.file.path);
        throw new AppError(
          `This exact file ("${prev.originalName}") was already imported on ${new Date(
            prev.createdAt
          ).toLocaleString()} and still has ${remainingCount} question(s) in the bank.`,
          409
        );
      }
    }
  }

  const ext = path.extname(req.file.originalname).toLowerCase().replace('.', '');
  let parsedRows = [];
  try {
    if (ext === 'xlsx') parsedRows = await parseExcel(req.file.path);
    else if (ext === 'csv') parsedRows = await parseCSV(req.file.path);
    else if (ext === 'docx') parsedRows = await parseDOCX(req.file.path);
  } catch (parseErr) {
    safeUnlink(req.file.path);
    throw new AppError(`Failed to parse ${ext.toUpperCase()} file. Please ensure it is valid and not corrupted.`, 400);
  }

  if (parsedRows.length === 0) {
    safeUnlink(req.file.path);
    throw new AppError('No valid question records could be extracted from the uploaded file.', 400);
  }

  const syllabusUnits = syllabus?.units?.map((u) => u.unitNumber) || [];
  const existingPool = await Question.find({ departmentId: deptId, subjectId })
    .select('questionCode questionText normalizedText unitNumber topic')
    .lean();

  const uploadRecord = await QuestionBankUpload.create({
    teacherId: req.user._id,
    departmentId: deptId,
    subjectId,
    syllabusId: syllabus?._id || null,
    syllabusVersion: syllabus?.version || '1.0',
    templateId: template?._id || null,
    fileName: req.file.filename,
    originalName: req.file.originalname,
    fileFormat: ext,
    fileHash,
    fileSize: req.file.size,
    totalRows: parsedRows.length,
    status: 'preview',
  });

  const previewRows = [];
  let validCount = 0;
  let invalidCount = 0;
  let duplicateCount = 0;
  const seenInBatch = new Set();

  for (const r of parsedRows) {
    const val = validateParsedRow(r.mapped, template, syllabusUnits);
    const sim = findSimilarQuestions(val.normalized.questionText, existingPool);

    if (seenInBatch.has(sim.normalizedText)) {
      val.warnings.push('Duplicate within this uploaded file.');
      duplicateCount++;
    } else if (sim.matches.length > 0) {
      duplicateCount++;
    }
    if (sim.normalizedText) seenInBatch.add(sim.normalizedText);

    if (val.isValid) validCount++;
    else {
      invalidCount++;
      await QuestionImportError.create({
        uploadId: uploadRecord._id,
        teacherId: req.user._id,
        departmentId: deptId,
        rowNumber: r.rowNumber,
        rawRowData: r.raw,
        errors: val.errors,
        warnings: val.warnings,
      });
    }

    previewRows.push({
      rowNumber: r.rowNumber,
      isValid: val.isValid,
      errors: val.errors,
      warnings: val.warnings,
      data: val.normalized,
      similarityStatus: sim.similarityStatus,
      similarityMatches: sim.matches,
    });
  }

  uploadRecord.validCount = validCount;
  uploadRecord.invalidCount = invalidCount;
  uploadRecord.duplicateCount = duplicateCount;
  await uploadRecord.save();

  res.json({
    success: true,
    uploadId: uploadRecord._id,
    summary: {
      totalRows: parsedRows.length,
      validCount,
      invalidCount,
      duplicateCount,
    },
    previewRows,
  });
});

// --- BULK UPLOAD: STEP 2 CONFIRM IMPORT AS PENDING ---
const confirmUpload = asyncHandler(async (req, res) => {
  const { uploadId } = req.params;
  const { rows } = req.body;

  const upload = await QuestionBankUpload.findOne({
    _id: uploadId,
    teacherId: req.user._id,
    departmentId: req.user.departmentId,
  });
  if (!upload) throw new AppError('Upload session not found.', 404);
  if (upload.status === 'completed') throw new AppError('This upload has already been imported.', 400);

  const subject = await Subject.findById(upload.subjectId);
  const existingPool = await Question.find({
    departmentId: upload.departmentId,
    subjectId: upload.subjectId,
  })
    .select('questionCode questionText normalizedText unitNumber topic')
    .lean();

  let importedCount = 0;
  let skippedCount = 0;
  const seenInImport = new Set();

  for (const row of rows || []) {
    const val = validateParsedRow(row.data || row);
    if (!val.isValid) {
      skippedCount++;
      continue;
    }
    const sim = findSimilarQuestions(val.normalized.questionText, existingPool);
    if (seenInImport.has(sim.normalizedText)) {
      skippedCount++;
      continue;
    }
    seenInImport.add(sim.normalizedText);

    await Question.create({
      questionCode:
        val.normalized.questionCode ||
        `${subject?.code || 'SUB'}-${Date.now().toString().slice(-4)}-${importedCount + 1}`,
      departmentId: upload.departmentId,
      subjectId: upload.subjectId,
      syllabusId: upload.syllabusId,
      syllabusVersion: upload.syllabusVersion,
      unitNumber: val.normalized.unitNumber,
      unitTitle: `Unit ${val.normalized.unitNumber}`,
      topic: val.normalized.topic,
      questionText: val.normalized.questionText,
      normalizedText: sim.normalizedText,
      questionType: val.normalized.questionType,
      options: val.normalized.options,
      language: val.normalized.language,
      marks: val.normalized.marks,
      difficulty: val.normalized.difficulty,
      bloomLevel: val.normalized.bloomLevel,
      answer: val.normalized.answer,
      markingRubric: val.normalized.markingRubric,
      createdBy: req.user._id,
      uploadBatchId: upload._id,
      approvalStatus: 'Pending', // NEVER auto-approve
      similarityStatus: sim.similarityStatus,
      similarMatches: sim.matches.map((m) => ({
        matchedQuestionId: m.matchedQuestionId,
        score: m.score,
        matchType: m.matchType,
      })),
    });
    importedCount++;
  }

  upload.importedCount = importedCount;
  upload.status = 'completed';
  await upload.save();

  if (upload.templateId) {
    await QuestionBankTemplate.findByIdAndUpdate(upload.templateId, {
      $push: { usageHistory: { teacherId: req.user._id, action: 'uploaded', timestamp: new Date() } },
    });
  }

  // Notify department coordinators
  const deptUsers = await User.find({
    role: 'department',
    departmentId: upload.departmentId,
    accountStatus: 'active',
  });
  for (const du of deptUsers) {
    await notifyUser({
      recipientId: du._id,
      recipientEmail: du.email,
      departmentId: upload.departmentId,
      title: 'New Question Bank Upload Pending Review',
      message: `${req.user.name} uploaded ${importedCount} question(s) for ${subject?.name || 'a subject'}.`,
      type: 'upload_status',
      relatedModel: 'QuestionBankUpload',
      relatedId: upload._id,
      eventKey: `qb_upload_${upload._id}_${du._id}`,
      sendEmail: true,
    });
  }

  await logAudit({
    user: req.user,
    action: 'QUESTION_BANK_IMPORTED',
    recordType: 'QuestionBankUpload',
    recordId: upload._id,
    details: { importedCount, skippedCount, fileName: upload.originalName },
    req,
  });

  res.json({
    success: true,
    message: `${importedCount} valid question(s) imported as Pending for Department review.`,
    importedCount,
    skippedCount,
  });
});

const getUploadHistory = asyncHandler(async (req, res) => {
  const filter = { departmentId: req.user.departmentId };
  if (req.user.role === 'teacher') filter.teacherId = req.user._id;

  const uploads = await QuestionBankUpload.find(filter)
    .populate('teacherId', 'name email')
    .populate('subjectId', 'name code')
    .sort({ createdAt: -1 })
    .lean();

  res.json({ success: true, uploads });
});

const getUploadErrors = asyncHandler(async (req, res) => {
  const { uploadId } = req.params;
  const errors = await QuestionImportError.find({
    uploadId,
    departmentId: req.user.departmentId,
  }).sort({ rowNumber: 1 });
  res.json({ success: true, errors });
});

const downloadErrorReportCSV = asyncHandler(async (req, res) => {
  const { uploadId } = req.params;
  const errors = await QuestionImportError.find({
    uploadId,
    departmentId: req.user.departmentId,
  }).sort({ rowNumber: 1 });

  const lines = ['Row Number,Errors,Warnings,Question Text'];
  for (const e of errors) {
    const qText = (e.rawRowData?.['Question Text'] || e.rawRowData?.Question || '').replace(/"/g, '""');
    const errStr = e.errors.join(' | ').replace(/"/g, '""');
    const warnStr = e.warnings.join(' | ').replace(/"/g, '""');
    lines.push(`${e.rowNumber},"${errStr}","${warnStr}","${qText}"`);
  }

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="import-errors-${uploadId}.csv"`);
  res.send(lines.join('\n'));
});

const resolveSimilarity = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { similarityStatus } = req.body;
  if (!['Reviewed - Kept', 'Confirmed Duplicate'].includes(similarityStatus)) {
    throw new AppError('Invalid similarity resolution status.', 400);
  }
  const question = await Question.findOne({ _id: id, departmentId: req.user.departmentId });
  if (!question) throw new AppError('Question not found.', 404);

  question.similarityStatus = similarityStatus;
  if (similarityStatus === 'Confirmed Duplicate') {
    question.approvalStatus = 'Rejected';
  }
  await question.save();

  res.json({ success: true, message: `Similarity marked as ${similarityStatus}.`, question });
});

module.exports = {
  getQuestions,
  createQuestion,
  updateQuestion,
  deleteQuestion,
  bulkDeleteQuestions,
  clearQuestionBank,
  reviewQuestion,
  bulkReviewQuestions,
  uploadPreview,
  confirmUpload,
  getUploadHistory,
  getUploadErrors,
  downloadErrorReportCSV,
  resolveSimilarity,
};
