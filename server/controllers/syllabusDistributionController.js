const Syllabus = require('../models/Syllabus');
const Subject = require('../models/Subject');
const TeacherSubjectAssignment = require('../models/TeacherSubjectAssignment');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { logAudit } = require('../utils/auditLogger');
const {
  round2,
  validateSyllabusWeightage,
  validateSyllabusExamMarks,
  buildDistributionSummary,
  suggestDistributionWithAI,
  sanitizeSource,
  sanitizeVerify,
} = require('../services/syllabusDistributionService');

/**
 * GET /api/syllabi/distributions
 * Supports filters: courseProgram, academicYear, yearLevel, semester, subjectId.
 * Role-scoped: Admin sees all; Department sees own dept; Teacher sees only published/approved for assigned subjects.
 */
const listSyllabusDistributions = asyncHandler(async (req, res) => {
  const { courseProgram, academicYear, yearLevel, semester, subjectId } = req.query;
  const filter = {};

  if (req.user.role !== 'admin') {
    filter.departmentId = req.user.departmentId;
  } else if (req.query.departmentId) {
    filter.departmentId = req.query.departmentId;
  }

  if (req.user.role === 'teacher') {
    const assignments = await TeacherSubjectAssignment.find({
      teacherId: req.user._id,
      status: 'active',
    }).select('subjectId');
    const assignedIds = assignments.map((a) => a.subjectId);
    filter.subjectId = subjectId
      ? assignedIds.some((id) => String(id) === subjectId)
        ? subjectId
        : null
      : { $in: assignedIds };
    if (filter.subjectId === null) {
      return res.json({ success: true, items: [] });
    }
    filter.$or = [
      { weightageApprovalStatus: { $in: ['approved', 'published'] } },
      { marksApprovalStatus: { $in: ['approved', 'published'] } },
    ];
  } else if (subjectId) {
    filter.subjectId = subjectId;
  }

  if (courseProgram) filter.courseProgram = { $regex: courseProgram, $options: 'i' };
  if (academicYear) filter.academicYear = academicYear;
  if (yearLevel) filter.yearLevel = yearLevel;
  if (semester) filter.semester = { $regex: semester, $options: 'i' };

  const syllabi = await Syllabus.find(filter)
    .populate('subjectId', 'name code courseProgram academicYear yearLevel semester subjectType totalMarks credits')
    .sort({ updatedAt: -1 })
    .lean();

  const items = syllabi.map((sy) => ({
    _id: sy._id,
    title: sy.title,
    version: sy.version,
    status: sy.status,
    courseProgram: sy.courseProgram || sy.subjectId?.courseProgram || '',
    academicYear: sy.academicYear || sy.subjectId?.academicYear || '',
    yearLevel: sy.yearLevel || sy.subjectId?.yearLevel || '',
    semester: sy.semester || sy.subjectId?.semester || '',
    examType: sy.examType || '',
    totalExamMarks: sy.totalExamMarks ?? (sy.subjectId?.totalMarks > 0 ? sy.subjectId.totalMarks : null),
    subject: sy.subjectId,
    summary: buildDistributionSummary(sy),
    updatedAt: sy.updatedAt,
  }));

  res.json({ success: true, items });
});

/**
 * GET /api/syllabi/:id/distribution
 */
const getSyllabusDistribution = asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id };
  if (req.user.role !== 'admin') filter.departmentId = req.user.departmentId;

  const syllabus = await Syllabus.findOne(filter)
    .populate('subjectId', 'name code courseProgram academicYear yearLevel semester subjectType totalMarks credits sourcePdfName sourcePageRef')
    .populate('weightageApprovedBy', 'name email')
    .populate('marksApprovedBy', 'name email')
    .populate('distributionHistory.by', 'name email')
    .lean();

  if (!syllabus) throw new AppError('Syllabus not found.', 404);

  if (req.user.role === 'teacher') {
    const assigned = await TeacherSubjectAssignment.findOne({
      teacherId: req.user._id,
      subjectId: syllabus.subjectId?._id || syllabus.subjectId,
      status: 'active',
    });
    if (!assigned) throw new AppError('Access denied to this subject syllabus.', 403);
  }

  res.json({
    success: true,
    syllabus,
    summary: buildDistributionSummary(syllabus),
  });
});

/**
 * PUT /api/syllabi/:id/distribution
 * Saves Draft weightage (%) and/or Examination Marks independently.
 * Incomplete Drafts are allowed; blocks direct modification of published distributions.
 */
const saveSyllabusDistributionDraft = asyncHandler(async (req, res) => {
  const syllabus = await Syllabus.findOne({
    _id: req.params.id,
    departmentId: req.user.departmentId,
  });
  if (!syllabus) throw new AppError('Syllabus not found.', 404);

  if (
    syllabus.weightageApprovalStatus === 'published' &&
    syllabus.marksApprovalStatus === 'published' &&
    req.body.section !== 'unpublish'
  ) {
    throw new AppError(
      'Published syllabus distributions cannot be overwritten directly. Create a new syllabus version to make changes.',
      400
    );
  }

  const {
    examType,
    totalExamMarks,
    examSchemeNote,
    units,
    yearLevel,
    note,
  } = req.body;

  if (examType !== undefined) syllabus.examType = String(examType).trim();
  if (examSchemeNote !== undefined) syllabus.examSchemeNote = String(examSchemeNote).trim();
  if (yearLevel !== undefined) syllabus.yearLevel = yearLevel;
  if (totalExamMarks !== undefined) {
    if (totalExamMarks === null || totalExamMarks === '') {
      syllabus.totalExamMarks = null;
    } else {
      const num = Number(totalExamMarks);
      if (Number.isNaN(num) || num < 0) {
        throw new AppError('Total examination marks cannot be negative.', 400);
      }
      syllabus.totalExamMarks = num;
    }
  }

  if (Array.isArray(units)) {
    const incomingMap = new Map(units.map((u) => [Number(u.unitNumber), u]));
    syllabus.units = (syllabus.units || []).map((existingUnit) => {
      const inc = incomingMap.get(Number(existingUnit.unitNumber));
      if (!inc) return existingUnit;

      const wVal =
        inc.weightagePercentage === '' || inc.weightagePercentage === null || inc.weightagePercentage === undefined
          ? null
          : Number(inc.weightagePercentage);
      if (wVal !== null && (Number.isNaN(wVal) || wVal < 0 || wVal > 100)) {
        throw new AppError(`Unit ${existingUnit.unitNumber}: weightage percentage must be between 0 and 100.`, 400);
      }

      const mVal =
        inc.examMarks === '' || inc.examMarks === null || inc.examMarks === undefined
          ? null
          : Number(inc.examMarks);
      if (mVal !== null && (Number.isNaN(mVal) || mVal < 0)) {
        throw new AppError(`Unit ${existingUnit.unitNumber}: examination marks cannot be negative.`, 400);
      }

      const incTopicMap = new Map(
        (inc.topics || []).map((t) => [String(t._id || t.title || '').trim().toLowerCase(), t])
      );

      const updatedTopics = (existingUnit.topics || []).map((et) => {
        const tInc =
          incTopicMap.get(String(et._id).toLowerCase()) ||
          incTopicMap.get(String(et.title || '').trim().toLowerCase());
        if (!tInc) return et;

        const twVal =
          tInc.weightagePercentage === '' || tInc.weightagePercentage === null || tInc.weightagePercentage === undefined
            ? null
            : Number(tInc.weightagePercentage);
        if (twVal !== null && (Number.isNaN(twVal) || twVal < 0 || twVal > 100)) {
          throw new AppError(`Unit ${existingUnit.unitNumber}, topic "${et.title}": invalid percentage.`, 400);
        }

        const tmVal =
          tInc.examMarks === '' || tInc.examMarks === null || tInc.examMarks === undefined
            ? null
            : Number(tInc.examMarks);
        if (tmVal !== null && (Number.isNaN(tmVal) || tmVal < 0)) {
          throw new AppError(`Unit ${existingUnit.unitNumber}, topic "${et.title}": marks cannot be negative.`, 400);
        }

        return {
          ...et.toObject(),
          weightagePercentage: twVal,
          weightageSource: sanitizeSource(tInc.weightageSource, twVal),
          examMarks: tmVal,
          marksSource: sanitizeSource(tInc.marksSource, tmVal),
          pageRef: tInc.pageRef !== undefined ? String(tInc.pageRef).trim() : et.pageRef,
          verificationStatus: tInc.verificationStatus ? sanitizeVerify(tInc.verificationStatus) : et.verificationStatus,
        };
      });

      return {
        ...existingUnit.toObject(),
        weightagePercentage: wVal,
        weightageSource: sanitizeSource(inc.weightageSource, wVal),
        examMarks: mVal,
        marksSource: sanitizeSource(inc.marksSource, mVal),
        pageRef: inc.pageRef !== undefined ? String(inc.pageRef).trim() : existingUnit.pageRef,
        verificationStatus: inc.verificationStatus ? sanitizeVerify(inc.verificationStatus) : existingUnit.verificationStatus,
        topics: updatedTopics,
      };
    });
  }

  // Revert status to draft on edit if previously approved (not published)
  if (syllabus.weightageApprovalStatus === 'approved') syllabus.weightageApprovalStatus = 'draft';
  if (syllabus.marksApprovalStatus === 'approved') syllabus.marksApprovalStatus = 'draft';

  syllabus.distributionHistory.push({
    action: 'SAVED_DRAFT',
    section: 'both',
    by: req.user._id,
    role: req.user.role,
    note: note || 'Updated syllabus weightage and/or examination marks draft',
    timestamp: new Date(),
  });

  await syllabus.save();

  const summary = buildDistributionSummary(syllabus);
  await logAudit({
    user: req.user,
    action: 'SYLLABUS_DISTRIBUTION_DRAFT_SAVED',
    recordType: 'Syllabus',
    recordId: syllabus._id,
    details: {
      totalWeightage: summary.totalWeightagePercentage,
      totalExamMarks: summary.totalExamMarks,
      totalAllocatedMarks: summary.totalAllocatedExamMarks,
    },
    req,
  });

  res.json({
    success: true,
    message: 'Syllabus weightage & examination marks draft saved.',
    syllabus,
    summary,
  });
});

/**
 * POST /api/syllabi/:id/distribution/ai-suggest
 * Returns AI-recommended weightage (%) and/or examination marks (NOT auto-saved or auto-published).
 */
const aiSuggestDistribution = asyncHandler(async (req, res) => {
  const syllabus = await Syllabus.findOne({
    _id: req.params.id,
    departmentId: req.user.departmentId,
  })
    .populate('subjectId', 'name code')
    .lean();

  if (!syllabus) throw new AppError('Syllabus not found.', 404);

  const totalExamMarks =
    req.body.totalExamMarks !== undefined && req.body.totalExamMarks !== ''
      ? Number(req.body.totalExamMarks)
      : syllabus.totalExamMarks;
  const target = ['weightage', 'marks', 'both'].includes(req.body.target) ? req.body.target : 'both';

  const result = await suggestDistributionWithAI({
    subjectName: syllabus.subjectId?.name || syllabus.title,
    syllabus,
    totalExamMarks,
    target,
  });

  res.json({ success: true, ...result });
});

/**
 * POST /api/syllabi/:id/distribution/calculate-marks-from-weightage
 * Explicit opt-in calculation ONLY when Department chooses it.
 */
const calculateMarksFromWeightage = asyncHandler(async (req, res) => {
  const syllabus = await Syllabus.findOne({
    _id: req.params.id,
    departmentId: req.user.departmentId,
  }).lean();
  if (!syllabus) throw new AppError('Syllabus not found.', 404);

  const totalExamMarks = Number(req.body.totalExamMarks || syllabus.totalExamMarks || 0);
  if (!totalExamMarks || totalExamMarks <= 0) {
    throw new AppError('Please enter a valid positive Total Examination Marks value first.', 400);
  }

  validateSyllabusWeightage(syllabus.units, { requireComplete: true });

  let running = 0;
  const calculated = syllabus.units.map((u, idx) => {
    const isLast = idx === syllabus.units.length - 1;
    const raw = (Number(u.weightagePercentage || 0) / 100) * totalExamMarks;
    const marks = isLast ? round2(totalExamMarks - running) : Math.round(raw);
    running += marks;
    return {
      unitNumber: u.unitNumber,
      examMarks: marks,
      marksSource: 'manual',
    };
  });

  res.json({
    success: true,
    totalExamMarks,
    calculated,
    message: 'Calculated examination marks preview from syllabus weightage. Review and save/approve to apply.',
  });
});

/**
 * PATCH /api/syllabi/:id/distribution/approve
 * Validates completeness independently for weightage (100%) and/or marks (matches totalExamMarks).
 */
const approveSyllabusDistribution = asyncHandler(async (req, res) => {
  const section = ['weightage', 'marks', 'both'].includes(req.body.section) ? req.body.section : 'both';
  const syllabus = await Syllabus.findOne({
    _id: req.params.id,
    departmentId: req.user.departmentId,
  });
  if (!syllabus) throw new AppError('Syllabus not found.', 404);

  if (section === 'weightage' || section === 'both') {
    validateSyllabusWeightage(syllabus.units, { requireComplete: true });
    syllabus.weightageApprovalStatus = 'approved';
    syllabus.weightageApprovedBy = req.user._id;
    syllabus.weightageApprovedAt = new Date();
  }

  if (section === 'marks' || section === 'both') {
    validateSyllabusExamMarks(syllabus.units, syllabus.totalExamMarks, { requireComplete: true });
    syllabus.marksApprovalStatus = 'approved';
    syllabus.marksApprovedBy = req.user._id;
    syllabus.marksApprovedAt = new Date();
  }

  syllabus.distributionHistory.push({
    action: 'APPROVED',
    section,
    by: req.user._id,
    role: req.user.role,
    note: req.body.note || `Approved ${section} distribution`,
    timestamp: new Date(),
  });

  await syllabus.save();
  const summary = buildDistributionSummary(syllabus);

  await logAudit({
    user: req.user,
    action: 'SYLLABUS_DISTRIBUTION_APPROVED',
    recordType: 'Syllabus',
    recordId: syllabus._id,
    details: { section, summary },
    req,
  });

  res.json({
    success: true,
    message: `Approved syllabus ${section === 'both' ? 'weightage & examination marks' : section}.`,
    syllabus,
    summary,
  });
});

/**
 * PATCH /api/syllabi/:id/distribution/publish
 * Publishes approved weightage and/or marks so Teachers & Paper Generator use them.
 */
const publishSyllabusDistribution = asyncHandler(async (req, res) => {
  const section = ['weightage', 'marks', 'both'].includes(req.body.section) ? req.body.section : 'both';
  const syllabus = await Syllabus.findOne({
    _id: req.params.id,
    departmentId: req.user.departmentId,
  });
  if (!syllabus) throw new AppError('Syllabus not found.', 404);

  if (section === 'weightage' || section === 'both') {
    if (!['approved', 'published'].includes(syllabus.weightageApprovalStatus)) {
      validateSyllabusWeightage(syllabus.units, { requireComplete: true });
    }
    syllabus.weightageApprovalStatus = 'published';
    syllabus.weightageApprovedBy = syllabus.weightageApprovedBy || req.user._id;
    syllabus.weightageApprovedAt = syllabus.weightageApprovedAt || new Date();
  }

  if (section === 'marks' || section === 'both') {
    if (!['approved', 'published'].includes(syllabus.marksApprovalStatus)) {
      validateSyllabusExamMarks(syllabus.units, syllabus.totalExamMarks, { requireComplete: true });
    }
    syllabus.marksApprovalStatus = 'published';
    syllabus.marksApprovedBy = syllabus.marksApprovedBy || req.user._id;
    syllabus.marksApprovedAt = syllabus.marksApprovedAt || new Date();
  }

  syllabus.distributionHistory.push({
    action: 'PUBLISHED',
    section,
    by: req.user._id,
    role: req.user.role,
    note: req.body.note || `Published ${section} distribution for teachers and paper generation`,
    timestamp: new Date(),
  });

  await syllabus.save();
  const summary = buildDistributionSummary(syllabus);

  await logAudit({
    user: req.user,
    action: 'SYLLABUS_DISTRIBUTION_PUBLISHED',
    recordType: 'Syllabus',
    recordId: syllabus._id,
    details: { section, summary },
    req,
  });

  res.json({
    success: true,
    message: `Published syllabus ${section === 'both' ? 'weightage & examination marks' : section}.`,
    syllabus,
    summary,
  });
});

module.exports = {
  listSyllabusDistributions,
  getSyllabusDistribution,
  saveSyllabusDistributionDraft,
  aiSuggestDistribution,
  calculateMarksFromWeightage,
  approveSyllabusDistribution,
  publishSyllabusDistribution,
};
