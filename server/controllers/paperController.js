const fs = require('fs');
const PaperBatch = require('../models/PaperBatch');
const PaperSet = require('../models/PaperSet');
const PaperPattern = require('../models/PaperPattern');
const Subject = require('../models/Subject');
const Syllabus = require('../models/Syllabus');
const Department = require('../models/Department');
const SystemSetting = require('../models/SystemSetting');
const TeacherSubjectAssignment = require('../models/TeacherSubjectAssignment');
const User = require('../models/User');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { logAudit } = require('../utils/auditLogger');
const { notifyUser } = require('../services/notificationService');
const { generatePaperSets, fetchApprovedPool } = require('../services/paperGenerator');
const { checkWeightageAvailability } = require('../services/weightageService');
const { generatePaperPDF } = require('../services/pdfGenerator');

const previewAvailability = asyncHandler(async (req, res) => {
  const { subjectId, syllabusId, patternId, language, numSets, useWeightage } = req.body;
  const deptId = req.user.departmentId;

  if (req.user.role === 'teacher') {
    const assignment = await TeacherSubjectAssignment.findOne({
      teacherId: req.user._id,
      subjectId,
      status: 'active',
    });
    if (!assignment) throw new AppError('You are not assigned to this subject.', 403);
  }

  const [syllabus, pattern, settings] = await Promise.all([
    Syllabus.findOne({
      _id: syllabusId,
      departmentId: deptId,
      subjectId,
      status: { $in: ['active', 'approved'] },
      isActive: { $ne: false },
    }).lean(),
    PaperPattern.findOne({
      _id: patternId,
      departmentId: deptId,
      subjectId,
      status: 'approved',
      isActive: { $ne: false },
      $or: [{ isPublished: true }, { isPublished: { $exists: false } }],
    }).lean(),
    SystemSetting.findOne({ key: 'global' }).lean(),
  ]);

  if (!syllabus) throw new AppError('Syllabus not found for subject.', 404);
  if (!pattern) throw new AppError('Active, published paper pattern not found for subject.', 404);

  const selectedLanguage = language || settings?.languages?.[0] || 'English';
  const setCount = Math.max(3, Number(numSets) || settings?.defaultSetCount || 3);

  // Surface syllabus-approved weightage/marks if pattern doesn't override them
  let effectivePattern = pattern;
  let syllabusDistributionApplied = false;
  if (
    (!pattern.weightageConfig?.enabled || !pattern.unitDistribution?.length) &&
    (['approved', 'published'].includes(syllabus.marksApprovalStatus) ||
      ['approved', 'published'].includes(syllabus.weightageApprovalStatus))
  ) {
    const sylUnits = (syllabus.units || []).filter(
      (u) => Number(u.examMarks) > 0 || Number(u.weightagePercentage) > 0
    );
    if (sylUnits.length > 0) {
      const useMarksMode =
        ['approved', 'published'].includes(syllabus.marksApprovalStatus) &&
        syllabus.totalExamMarks === pattern.totalMarks;
      effectivePattern = {
        ...pattern,
        weightageConfig: {
          enabled: true,
          mode: useMarksMode ? 'marks' : 'percentage',
          allowDeviation: false,
          maxDeviationMarks: 0,
        },
        unitDistribution: sylUnits.map((u) => ({
          unitNumber: u.unitNumber,
          unitTitle: u.title,
          percentage: Number(u.weightagePercentage || 0),
          targetMarks: useMarksMode
            ? Number(u.examMarks || 0)
            : Math.round((pattern.totalMarks * Number(u.weightagePercentage || 0)) / 100 * 100) / 100,
          topics: (u.topics || [])
            .filter((t) => Number(t.examMarks) > 0 || Number(t.weightagePercentage) > 0)
            .map((t) => ({
              topic: t.title,
              percentage: Number(t.weightagePercentage || 0),
              targetMarks: useMarksMode
                ? Number(t.examMarks || 0)
                : Math.round((pattern.totalMarks * Number(t.weightagePercentage || 0)) / 100 * 100) / 100,
            })),
        })),
      };
      syllabusDistributionApplied = true;
    }
  }

  const approvedPool = await fetchApprovedPool({
    departmentId: deptId,
    subjectId,
    syllabusVersion: syllabus.version,
    language: selectedLanguage,
  });

  const availability = checkWeightageAvailability({
    approvedPool,
    pattern: effectivePattern,
    numSets: setCount,
    useWeightage:
      useWeightage !== undefined
        ? Boolean(useWeightage)
        : Boolean(effectivePattern.weightageConfig?.enabled),
  });

  const marksConflictWarning =
    syllabus.totalExamMarks &&
    ['approved', 'published'].includes(syllabus.marksApprovalStatus) &&
    Number(syllabus.totalExamMarks) !== Number(pattern.totalMarks)
      ? `Warning: Approved syllabus total examination marks (${syllabus.totalExamMarks}) differs from selected paper pattern total marks (${pattern.totalMarks}).`
      : null;

  res.json({
    success: true,
    availability,
    totalApprovedQuestions: approvedPool.length,
    patternWeightageEnabled: Boolean(effectivePattern.weightageConfig?.enabled),
    syllabusDistributionApplied,
    marksConflictWarning,
  });
});

const generatePapers = asyncHandler(async (req, res) => {
  const { title, examType, examDate, subjectId, syllabusId, patternId, language, numSets, useWeightage } = req.body;
  const deptId = req.user.departmentId;

  if (req.user.role === 'teacher') {
    const assignment = await TeacherSubjectAssignment.findOne({
      teacherId: req.user._id,
      subjectId,
      status: 'active',
    });
    if (!assignment) throw new AppError('You are not assigned to this subject.', 403);
  }

  const [subject, syllabus, pattern, department, settings] = await Promise.all([
    Subject.findOne({ _id: subjectId, departmentId: deptId }),
    Syllabus.findOne({
      _id: syllabusId,
      departmentId: deptId,
      subjectId,
      status: { $in: ['active', 'approved'] },
      isActive: { $ne: false },
    }),
    PaperPattern.findOne({
      _id: patternId,
      departmentId: deptId,
      subjectId,
      status: 'approved',
      isActive: { $ne: false },
      $or: [{ isPublished: true }, { isPublished: { $exists: false } }],
    }),
    Department.findById(deptId),
    SystemSetting.findOne({ key: 'global' }),
  ]);

  if (!subject) throw new AppError('Subject not found.', 404);
  if (!syllabus) throw new AppError('Syllabus not found for subject.', 404);
  if (!pattern) throw new AppError('Active, published paper pattern not found for subject.', 404);

  const {
    generatedSets,
    validation,
    availability,
    weightageSummary,
    useWeightage: appliedWeightage,
  } = await generatePaperSets({
    departmentId: deptId,
    subjectId,
    syllabusVersion: syllabus.version,
    pattern,
    language: language || settings?.languages?.[0] || 'English',
    numSets: Math.max(3, Number(numSets) || settings?.defaultSetCount || 3),
    useWeightage: useWeightage !== undefined ? Boolean(useWeightage) : null,
  });

  const batchCode = `${subject.code}-${Date.now().toString().slice(-6)}`;
  const batch = await PaperBatch.create({
    batchCode,
    title: title || `${subject.name} (${subject.code}) Examination`,
    examType: examType || 'End Semester Examination',
    examDate: examDate ? new Date(examDate) : null,
    institutionName: settings?.institutionName || department?.name || 'Academic Institution',
    departmentId: deptId,
    subjectId,
    syllabusId: syllabus._id,
    syllabusVersion: syllabus.version,
    patternId: pattern._id,
    patternVersionNumber: pattern.versionNumber || 1,
    patternSnapshot: {
      name: pattern.name,
      version: pattern.version,
      totalMarks: pattern.totalMarks,
      durationMinutes: pattern.durationMinutes,
      sections: pattern.sections,
      unitDistribution: pattern.unitDistribution || [],
      weightageConfig: pattern.weightageConfig || { enabled: false },
    },
    language: language || 'English',
    numSets: generatedSets.length,
    useWeightage: appliedWeightage,
    weightageSummary,
    generatedBy: req.user._id,
    status: 'Draft',
    history: [
      {
        action: 'GENERATED',
        by: req.user._id,
        role: req.user.role,
        comment: `Generated ${generatedSets.length} sets (${generatedSets.map((s) => s.setName).join(', ')})`,
      },
    ],
  });

  const savedSets = [];
  for (const s of generatedSets) {
    const paperSet = await PaperSet.create({
      ...s,
      batchId: batch._id,
      version: 1,
    });
    const { filePath } = await generatePaperPDF({ batch, paperSet, department, subject, pattern });
    paperSet.pdfPath = filePath;
    paperSet.pdfGeneratedAt = new Date();
    await paperSet.save();
    savedSets.push(paperSet);
  }

  await notifyUser({
    recipientId: req.user._id,
    recipientEmail: req.user.email,
    recipientName: req.user.name,
    departmentId: deptId,
    title: 'Paper Generation Completed',
    message: `Generated ${savedSets.length} examination paper set(s) for ${subject.name} (${subject.code}), Batch ${batchCode}.`,
    type: 'paper_submission',
    relatedModel: 'PaperBatch',
    relatedId: batch._id,
    actionUrl: req.user.role === 'teacher' ? '/teacher/papers' : '/department/papers',
    eventKey: `paper_gen_${batch._id}`,
    sendEmail: true,
  });

  await logAudit({
    user: req.user,
    action: 'PAPER_BATCH_GENERATED',
    recordType: 'PaperBatch',
    recordId: batch._id,
    details: { batchCode, subject: subject.code, numSets: savedSets.length },
    req,
  });

  res.status(201).json({
    success: true,
    message: `Successfully generated ${savedSets.length} distinct examination paper sets${
      appliedWeightage ? ' matching unit-wise weightage' : ''
    }.`,
    batch,
    sets: savedSets,
    validation,
    availability,
    weightageSummary,
  });
});

const getPaperBatches = asyncHandler(async (req, res) => {
  const filter = { departmentId: req.user.departmentId };
  if (req.user.role === 'teacher') {
    filter.generatedBy = req.user._id;
  }
  if (req.query.status) filter.status = req.query.status;
  if (req.query.subjectId) filter.subjectId = req.query.subjectId;

  const batches = await PaperBatch.find(filter)
    .populate('subjectId', 'name code')
    .populate('patternId', 'name totalMarks durationMinutes')
    .populate('generatedBy', 'name email')
    .populate('approvedBy', 'name email')
    .sort({ createdAt: -1 })
    .lean();

  res.json({ success: true, batches });
});

const getPaperBatchById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const batch = await PaperBatch.findOne({ _id: id, departmentId: req.user.departmentId })
    .populate('subjectId', 'name code')
    .populate('patternId')
    .populate('generatedBy', 'name email')
    .populate('approvedBy', 'name email')
    .lean();

  if (!batch) throw new AppError('Paper batch not found.', 404);
  if (req.user.role === 'teacher' && String(batch.generatedBy?._id || batch.generatedBy) !== String(req.user._id)) {
    throw new AppError('Access denied to this paper batch.', 403);
  }

  const sets = await PaperSet.find({ batchId: batch._id }).sort({ setName: 1 }).lean();
  res.json({ success: true, batch, sets });
});

const submitBatchForApproval = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const batch = await PaperBatch.findOne({
    _id: id,
    departmentId: req.user.departmentId,
    generatedBy: req.user._id,
  }).populate('subjectId', 'name code');

  if (!batch) throw new AppError('Paper batch not found.', 404);
  if (!['Draft', 'Needs Revision'].includes(batch.status)) {
    throw new AppError(`Batch in "${batch.status}" status cannot be submitted.`, 400);
  }

  batch.status = 'Submitted';
  batch.submittedAt = new Date();
  batch.history.push({
    action: 'SUBMITTED_FOR_APPROVAL',
    by: req.user._id,
    role: req.user.role,
    comment: req.body.comment || 'Submitted for Department review',
  });
  await batch.save();

  const deptUsers = await User.find({
    role: 'department',
    departmentId: req.user.departmentId,
    accountStatus: 'active',
  });
  for (const du of deptUsers) {
    await notifyUser({
      recipientId: du._id,
      recipientEmail: du.email,
      departmentId: req.user.departmentId,
      title: 'Exam Paper Batch Submitted for Approval',
      message: `${req.user.name} submitted paper batch ${batch.batchCode} (${batch.subjectId?.name || ''}) for approval.`,
      type: 'paper_submission',
      relatedModel: 'PaperBatch',
      relatedId: batch._id,
      sendEmail: true,
    });
  }

  await logAudit({
    user: req.user,
    action: 'PAPER_BATCH_SUBMITTED',
    recordType: 'PaperBatch',
    recordId: batch._id,
    req,
  });

  res.json({ success: true, message: 'Paper batch submitted to Department for approval.', batch });
});

const renderAndSaveSetPDF = async ({ batch, paperSet, department, subject, pattern }) => {
  const { filePath } = await generatePaperPDF({
    batch,
    paperSet,
    department,
    subject,
    pattern,
  });
  paperSet.pdfPath = filePath;
  paperSet.pdfGeneratedAt = new Date();
  await paperSet.save();
  return filePath;
};

const reviewPaperBatch = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status, revisionComments } = req.body;
  if (!['Approved', 'Needs Revision', 'Rejected'].includes(status)) {
    throw new AppError('Invalid review status.', 400);
  }

  const batch = await PaperBatch.findOne({ _id: id, departmentId: req.user.departmentId })
    .populate('subjectId', 'name code')
    .populate('generatedBy', 'name email');

  if (!batch) throw new AppError('Paper batch not found.', 404);

  batch.status = status;
  batch.reviewedBy = req.user._id;
  batch.reviewedAt = new Date();
  batch.revisionComments = revisionComments || '';
  if (status === 'Approved') {
    batch.approvedBy = req.user._id;
    batch.approvedAt = new Date();
    batch.version += 1;

    // Regenerate final versioned PDFs on approval
    const [department, pattern, sets] = await Promise.all([
      Department.findById(batch.departmentId),
      PaperPattern.findById(batch.patternId),
      PaperSet.find({ batchId: batch._id }),
    ]);
    for (const s of sets) {
      s.version = batch.version;
      await renderAndSaveSetPDF({
        batch,
        paperSet: s,
        department,
        subject: batch.subjectId,
        pattern,
      });
    }
  }

  batch.history.push({
    action: `REVIEW_${status.toUpperCase().replace(/\s+/g, '_')}`,
    by: req.user._id,
    role: req.user.role,
    comment: revisionComments || '',
  });
  await batch.save();

  if (batch.generatedBy) {
    await notifyUser({
      recipientId: batch.generatedBy._id,
      recipientEmail: batch.generatedBy.email,
      recipientName: batch.generatedBy.name,
      departmentId: req.user.departmentId,
      title: `Exam Paper Batch ${status}`,
      message: `Paper batch ${batch.batchCode} (${batch.subjectId?.name || ''}) has been marked as "${status}". ${
        revisionComments ? `Comments: ${revisionComments}` : ''
      }`,
      type: status === 'Approved' ? 'paper_approval' : 'paper_revision',
      relatedModel: 'PaperBatch',
      relatedId: batch._id,
      eventKey: `paper_review_${batch._id}_${status}_v${batch.version}`,
      sendEmail: true,
    });
  }

  await logAudit({
    user: req.user,
    action: `PAPER_BATCH_${status.toUpperCase().replace(/\s+/g, '_')}`,
    recordType: 'PaperBatch',
    recordId: batch._id,
    details: { revisionComments },
    req,
  });

  res.json({ success: true, message: `Paper batch marked as ${status}.`, batch });
});

const downloadSetPDF = asyncHandler(async (req, res) => {
  const { setId } = req.params;
  const paperSet = await PaperSet.findOne({ _id: setId, departmentId: req.user.departmentId });
  if (!paperSet) throw new AppError('Paper set not found.', 404);

  const batch = await PaperBatch.findById(paperSet.batchId);
  if (!batch) throw new AppError('Parent paper batch not found.', 404);

  if (req.user.role === 'teacher') {
    if (String(batch.generatedBy) !== String(req.user._id)) {
      throw new AppError('Access denied to this paper PDF.', 403);
    }
    const settings = await SystemSetting.findOne({ key: 'global' });
    if (batch.status !== 'Approved' && settings && !settings.allowTeacherDraftPdfDownload) {
      throw new AppError('Draft PDF download is disabled by administrator.', 403);
    }
  }

  if (!paperSet.pdfPath || !fs.existsSync(paperSet.pdfPath)) {
    const [department, subject, pattern] = await Promise.all([
      Department.findById(batch.departmentId),
      Subject.findById(batch.subjectId),
      PaperPattern.findById(batch.patternId),
    ]);
    await renderAndSaveSetPDF({
      batch,
      paperSet,
      department,
      subject,
      pattern,
    });
  }

  await logAudit({
    user: req.user,
    action: 'PDF_EXPORTED',
    recordType: 'PaperSet',
    recordId: paperSet._id,
    details: { batchCode: batch.batchCode, setName: paperSet.setName },
    req,
  });

  res.download(paperSet.pdfPath, `${batch.batchCode}-${paperSet.setName.replace(/\s+/g, '_')}.pdf`);
});

const deletePaperBatch = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const filter = { _id: id, departmentId: req.user.departmentId };
  if (req.user.role === 'teacher') {
    filter.generatedBy = req.user._id;
  }

  const batch = await PaperBatch.findOne(filter);
  if (!batch) throw new AppError('Paper batch not found or access denied.', 404);

  if (batch.status === 'Approved') {
    throw new AppError('Approved examination paper batches cannot be deleted.', 400);
  }

  const sets = await PaperSet.find({ batchId: batch._id });
  for (const s of sets) {
    if (s.pdfPath && fs.existsSync(s.pdfPath)) {
      try {
        fs.unlinkSync(s.pdfPath);
      } catch {
        // ignore file unlink failure
      }
    }
  }

  await PaperSet.deleteMany({ batchId: batch._id });
  await PaperBatch.deleteOne({ _id: batch._id });

  await logAudit({
    user: req.user,
    action: 'PAPER_BATCH_DELETED',
    recordType: 'PaperBatch',
    recordId: batch._id,
    details: { batchCode: batch.batchCode },
    req,
  });

  res.json({ success: true, message: `Paper batch ${batch.batchCode} deleted.` });
});

module.exports = {
  previewAvailability,
  generatePapers,
  getPaperBatches,
  getPaperBatchById,
  submitBatchForApproval,
  reviewPaperBatch,
  downloadSetPDF,
  deletePaperBatch,
};
