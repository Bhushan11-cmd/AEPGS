const PaperPattern = require('../models/PaperPattern');
const PaperPatternVersion = require('../models/PaperPatternVersion');
const PaperPatternAssignment = require('../models/PaperPatternAssignment');
const PaperBatch = require('../models/PaperBatch');
const Subject = require('../models/Subject');
const Syllabus = require('../models/Syllabus');
const Question = require('../models/Question');
const TeacherSubjectAssignment = require('../models/TeacherSubjectAssignment');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { logAudit } = require('../utils/auditLogger');
const { notifyUser } = require('../services/notificationService');
const { normalizeAndValidateWeightage } = require('../services/weightageService');
const { detectPaperPatternFromPdf } = require('../services/patternExtractorService');
const fs = require('fs');

const validatePatternTotals = (sections, declaredTotalMarks) => {
  if (!Array.isArray(sections) || sections.length === 0) {
    throw new AppError('Pattern must have at least one question group.', 400);
  }
  let computedTotal = 0;
  const normalizedSections = sections.map((sec) => {
    const qName = String(sec.sectionName || '').trim();
    if (!qName) {
      throw new AppError('Question Name is required for every question group.', 400);
    }
    const numQ = Number(sec.numQuestions);
    const compQ = Number(sec.compulsoryCount || numQ);
    if (Number.isNaN(numQ) || numQ < 1) {
      throw new AppError(`Question ${qName}: available questions must be at least 1.`, 400);
    }
    if (Number.isNaN(compQ) || compQ < 1 || compQ > numQ) {
      throw new AppError(
        `Question ${qName}: questions to attempt (${compQ}) must be between 1 and available questions (${numQ}).`,
        400
      );
    }
    const optQ = Math.max(0, numQ - compQ);
    const marksPerQ = Number(sec.marksPerQuestion);
    if (Number.isNaN(marksPerQ) || marksPerQ <= 0) {
      throw new AppError(`Question ${qName}: marks per question must be greater than zero.`, 400);
    }
    const secTotal = compQ * marksPerQ;
    computedTotal += secTotal;

    const adv = sec.advancedSettings || {};
    if (adv.difficultyDistribution?.enabled) {
      const easy = Number(adv.difficultyDistribution.Easy || 0);
      const med = Number(adv.difficultyDistribution.Medium || 0);
      const hard = Number(adv.difficultyDistribution.Hard || 0);
      if (easy < 0 || med < 0 || hard < 0) {
        throw new AppError(`Question ${qName}: difficulty distribution counts cannot be negative.`, 400);
      }
      if (easy + med + hard !== compQ) {
        throw new AppError(
          `Question ${qName}: difficulty distribution total (${easy + med + hard}) must match Questions to Attempt (${compQ}).`,
          400
        );
      }
    }

    if (adv.unitDistribution?.enabled) {
      const unitItems = Array.isArray(adv.unitDistribution.units) ? adv.unitDistribution.units : [];
      const unitSum = unitItems.reduce((sum, u) => sum + Number(u.count || 0), 0);
      if (unitItems.some((u) => Number(u.count || 0) < 0)) {
        throw new AppError(`Question ${qName}: unit distribution counts cannot be negative.`, 400);
      }
      if (unitSum !== numQ) {
        throw new AppError(
          `Question ${qName}: unit-wise distribution total (${unitSum}) must match Available Questions (${numQ}).`,
          400
        );
      }
    }

    if (adv.negativeMarking?.enabled) {
      if (!['MCQ', 'Any'].includes(sec.questionType)) {
        throw new AppError(`Question ${qName}: negative marking is only supported for MCQ or Any objective question types.`, 400);
      }
      const neg = Number(adv.negativeMarking.marksPerWrong || 0);
      if (Number.isNaN(neg) || neg <= 0 || neg > marksPerQ) {
        throw new AppError(`Question ${qName}: negative marks per wrong answer must be between 0 and ${marksPerQ}.`, 400);
      }
    }

    const selectionType =
      sec.selectionType && ['Compulsory', 'Optional', 'Internal Choice'].includes(sec.selectionType)
        ? sec.selectionType
        : optQ > 0
        ? 'Optional'
        : 'Compulsory';

    return {
      ...sec,
      sectionName: qName,
      title: String(sec.title || '').trim(),
      selectionType,
      numQuestions: numQ,
      compulsoryCount: compQ,
      optionalCount: optQ,
      marksPerQuestion: marksPerQ,
      totalSectionMarks: secTotal,
      instructions: String(sec.instructions || '').trim(),
      internalChoices: String(sec.internalChoices || '').trim(),
    };
  });

  if (computedTotal !== Number(declaredTotalMarks)) {
    throw new AppError(
      `Total marks mismatch: declared ${declaredTotalMarks}, but question totals sum to ${computedTotal} marks.`,
      400
    );
  }
  return normalizedSections;
};

const syncAssignmentAndNotify = async ({ pattern, subject, actor, type, title, message }) => {
  const assignments = await TeacherSubjectAssignment.find({
    departmentId: pattern.departmentId,
    subjectId: pattern.subjectId,
    status: 'active',
  })
    .populate('teacherId', 'name email accountStatus approvalStatus')
    .lean();

  const activeTeachers = assignments
    .map((a) => a.teacherId)
    .filter((t) => t && t.accountStatus === 'active' && t.approvalStatus === 'approved');

  await PaperPatternAssignment.findOneAndUpdate(
    { patternId: pattern._id, subjectId: pattern.subjectId },
    {
      patternId: pattern._id,
      departmentId: pattern.departmentId,
      subjectId: pattern.subjectId,
      assignedTeachers: activeTeachers.map((t) => t._id),
      assignedBy: actor._id,
      status: pattern.isActive ? 'active' : 'inactive',
    },
    { upsert: true, new: true }
  );

  const Department = require('../models/Department');
  const dept = await Department.findById(pattern.departmentId).select('name code').lean();
  const eventKey = `${type}_${pattern._id}_v${pattern.versionNumber || 1}_${pattern.isActive ? 'on' : 'off'}`;

  for (const t of activeTeachers) {
    await notifyUser({
      senderId: actor._id,
      senderRole: actor.role || 'department',
      recipientId: t._id,
      recipientRole: 'teacher',
      recipientEmail: t.email,
      recipientName: t.name,
      departmentId: pattern.departmentId,
      subjectId: pattern.subjectId,
      title,
      message,
      type,
      category: 'Paper Pattern',
      priority: 'high',
      relatedModel: 'PaperPattern',
      relatedId: pattern._id,
      eventKey,
      template: 'paperPatternEmail',
      templateData: {
        teacherName: t.name,
        patternName: pattern.name,
        departmentName: dept?.name || 'Academic Department',
        departmentCode: dept?.code || '',
        subjectName: subject?.name || '',
        subjectCode: subject?.code || '',
        academicYear: pattern.academicYear || '2025-26',
        semester: pattern.semester || subject?.semester || '',
        totalMarks: pattern.totalMarks,
        duration: `${pattern.durationMinutes} Minutes`,
      },
      sendEmail: true,
    });
  }

  return activeTeachers.length;
};

const saveVersionSnapshot = async (pattern, actorId, changeNote = '') => {
  return PaperPatternVersion.create({
    patternId: pattern._id,
    versionNumber: pattern.versionNumber || 1,
    versionLabel: pattern.version || `${pattern.versionNumber || 1}.0`,
    departmentId: pattern.departmentId,
    subjectId: pattern.subjectId,
    academicYear: pattern.academicYear || '2025-26',
    semester: pattern.semester || '',
    examType: pattern.examType || 'End Semester Examination',
    name: pattern.name,
    totalMarks: pattern.totalMarks,
    durationMinutes: pattern.durationMinutes,
    sections: pattern.sections,
    unitDistribution: pattern.unitDistribution || [],
    weightageConfig: pattern.weightageConfig || { enabled: false, mode: 'percentage', allowDeviation: false, maxDeviationMarks: 0 },
    changeNote,
    createdBy: actorId,
    publishedAt: new Date(),
  });
};

const computePatternReadiness = async (pattern) => {
  const questions = await Question.find({
    departmentId: pattern.departmentId,
    subjectId: pattern.subjectId,
    syllabusVersion: pattern.syllabusVersion,
  })
    .select('questionType marks approvalStatus')
    .lean();

  const sectionReadiness = (pattern.sections || []).map((sec) => {
    const matchingApproved = questions.filter(
      (q) =>
        q.approvalStatus === 'Approved' &&
        (sec.questionType === 'Any' || q.questionType === sec.questionType) &&
        q.marks === sec.marksPerQuestion
    ).length;
    const matchingPending = questions.filter(
      (q) =>
        q.approvalStatus === 'Pending' &&
        (sec.questionType === 'Any' || q.questionType === sec.questionType) &&
        q.marks === sec.marksPerQuestion
    ).length;
    const requiredSingleSet = sec.numQuestions;
    const requiredThreeSets = pattern.preventRepeatAcrossSets !== false ? sec.numQuestions * 3 : sec.numQuestions;
    return {
      sectionName: sec.sectionName,
      questionType: sec.questionType,
      marksPerQuestion: sec.marksPerQuestion,
      requiredSingleSet,
      requiredThreeSets,
      approvedAvailable: matchingApproved,
      pendingCount: matchingPending,
      isReadyFor3Sets: matchingApproved >= requiredThreeSets,
    };
  });

  // Aggregate by marks category (e.g., 1m: 6 required, 2m: 4 required, etc.)
  const marksMap = new Map();
  for (const sr of sectionReadiness) {
    const prev = marksMap.get(sr.marksPerQuestion) || {
      marks: sr.marksPerQuestion,
      requiredSingleSet: 0,
      requiredThreeSets: 0,
      approvedAvailable: 0,
      pendingCount: 0,
    };
    prev.requiredSingleSet += sr.requiredSingleSet;
    prev.requiredThreeSets += sr.requiredThreeSets;
    prev.approvedAvailable = questions.filter(
      (q) => q.approvalStatus === 'Approved' && q.marks === sr.marksPerQuestion
    ).length;
    prev.pendingCount = questions.filter(
      (q) => q.approvalStatus === 'Pending' && q.marks === sr.marksPerQuestion
    ).length;
    marksMap.set(sr.marksPerQuestion, prev);
  }

  return {
    sectionReadiness,
    marksSummary: Array.from(marksMap.values()).sort((a, b) => a.marks - b.marks),
    isReadyFor3Sets: sectionReadiness.every((s) => s.isReadyFor3Sets),
  };
};

const getPatterns = asyncHandler(async (req, res) => {
  const { subjectId } = req.query;
  const filter = { departmentId: req.user.departmentId };

  if (req.user.role === 'teacher') {
    filter.status = 'approved';
    filter.isActive = { $ne: false };
    filter.$or = [{ isPublished: true }, { isPublished: { $exists: false } }];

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
      return res.json({ success: true, patterns: [] });
    }
  } else if (subjectId) {
    filter.subjectId = subjectId;
  }

  const patterns = await PaperPattern.find(filter)
    .populate('subjectId', 'name code semester')
    .populate('syllabusId', 'version title')
    .sort({ createdAt: -1 })
    .lean();

  const patternIds = patterns.map((p) => p._id);
  const [usageCounts, patternAssignments] = await Promise.all([
    PaperBatch.aggregate([
      { $match: { patternId: { $in: patternIds } } },
      { $group: { _id: '$patternId', count: { $sum: 1 } } },
    ]),
    PaperPatternAssignment.find({ patternId: { $in: patternIds } }).lean(),
  ]);
  const usageMap = new Map(usageCounts.map((u) => [String(u._id), u.count]));
  const assignMap = new Map(patternAssignments.map((a) => [String(a.patternId), a.assignedTeachers?.length || 0]));

  const enriched = patterns.map((p) => ({
    ...p,
    isPublished: p.isPublished !== undefined ? p.isPublished : p.status === 'approved',
    isActive: p.isActive !== undefined ? p.isActive : p.status !== 'archived',
    paperUsageCount: usageMap.get(String(p._id)) || 0,
    assignedTeacherCount: assignMap.get(String(p._id)) || 0,
  }));

  res.json({ success: true, patterns: enriched });
});

const getMyAssignedPatterns = asyncHandler(async (req, res) => {
  const assignments = await TeacherSubjectAssignment.find({
    teacherId: req.user._id,
    status: 'active',
  }).select('subjectId');
  const assignedIds = assignments.map((a) => a.subjectId);

  if (assignedIds.length === 0) {
    return res.json({ success: true, patterns: [] });
  }

  const filter = {
    departmentId: req.user.departmentId,
    subjectId: req.query.subjectId
      ? assignedIds.some((id) => String(id) === req.query.subjectId)
        ? req.query.subjectId
        : null
      : { $in: assignedIds },
    status: 'approved',
    isActive: { $ne: false },
    $or: [{ isPublished: true }, { isPublished: { $exists: false } }],
  };

  if (filter.subjectId === null) {
    return res.json({ success: true, patterns: [] });
  }

  const patterns = await PaperPattern.find(filter)
    .populate('subjectId', 'name code semester')
    .populate('syllabusId', 'version title')
    .sort({ updatedAt: -1 })
    .lean();

  const enriched = await Promise.all(
    patterns.map(async (p) => ({
      ...p,
      readiness: await computePatternReadiness(p),
    }))
  );

  res.json({ success: true, patterns: enriched });
});

const getPatternById = asyncHandler(async (req, res) => {
  const pattern = await PaperPattern.findOne({
    _id: req.params.id,
    departmentId: req.user.departmentId,
  })
    .populate('subjectId', 'name code semester')
    .populate('syllabusId', 'version title')
    .lean();

  if (!pattern) throw new AppError('Pattern not found.', 404);

  if (req.user.role === 'teacher') {
    const assigned = await TeacherSubjectAssignment.findOne({
      teacherId: req.user._id,
      subjectId: pattern.subjectId._id || pattern.subjectId,
      status: 'active',
    });
    if (!assigned || pattern.status !== 'approved' || pattern.isActive === false || pattern.isPublished === false) {
      throw new AppError('Access denied to this paper pattern.', 403);
    }
  }

  const paperUsageCount = await PaperBatch.countDocuments({ patternId: pattern._id });
  res.json({ success: true, pattern: { ...pattern, paperUsageCount } });
});

const createPattern = asyncHandler(async (req, res) => {
  const {
    name,
    version,
    subjectId,
    syllabusId,
    academicYear,
    semester,
    examType,
    durationMinutes,
    totalMarks,
    instructions,
    sections,
    unitDistribution,
    weightageConfig,
    difficultyDistribution,
    preventRepeatAcrossSets,
    status,
    isPublished,
  } = req.body;

  if (!name || !name.trim()) throw new AppError('Pattern name is required.', 400);

  const deptId = req.user.departmentId;
  const duplicateName = await PaperPattern.findOne({
    departmentId: deptId,
    name: { $regex: `^${name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
  });
  if (duplicateName) {
    throw new AppError(`A paper pattern named "${name.trim()}" already exists in your department.`, 409);
  }

  const [subject, syllabus] = await Promise.all([
    Subject.findOne({ _id: subjectId, departmentId: deptId }),
    Syllabus.findOne({ _id: syllabusId, departmentId: deptId, subjectId }),
  ]);

  if (!subject) throw new AppError('Subject not found in your department.', 404);
  if (!syllabus) throw new AppError('Syllabus not found for the selected subject.', 404);

  const normalizedSections = validatePatternTotals(sections, totalMarks);
  const { normalizedUnits, normalizedConfig } = normalizeAndValidateWeightage({
    unitDistribution,
    weightageConfig,
    totalMarks,
    syllabus,
  });
  const publishNow = isPublished === true || status === 'approved';

  const pattern = await PaperPattern.create({
    name: name.trim(),
    version: version || '1.0',
    versionNumber: 1,
    departmentId: deptId,
    subjectId,
    syllabusId,
    syllabusVersion: syllabus.version,
    academicYear: academicYear || '2025-26',
    semester: semester || subject.semester || '',
    examType: examType || 'End Semester Examination',
    durationMinutes: Number(durationMinutes) || 180,
    totalMarks: Number(totalMarks),
    instructions: instructions?.length ? instructions : undefined,
    sections: normalizedSections,
    unitDistribution: normalizedUnits,
    weightageConfig: normalizedConfig,
    difficultyDistribution: difficultyDistribution || { Easy: 0, Medium: 0, Hard: 0 },
    preventRepeatAcrossSets: preventRepeatAcrossSets !== false,
    status: publishNow ? 'approved' : 'draft',
    isPublished: publishNow,
    isActive: true,
    publishedAt: publishNow ? new Date() : null,
    publishedBy: publishNow ? req.user._id : null,
    createdBy: req.user._id,
    approvedBy: publishNow ? req.user._id : null,
  });

  await saveVersionSnapshot(pattern, req.user._id, 'Initial version');

  if (publishNow) {
    await syncAssignmentAndNotify({
      pattern,
      subject,
      actor: req.user,
      type: 'pattern_published',
      title: `New Paper Pattern Published: ${subject.code}`,
      message: `Department published "${pattern.name}" (v${pattern.version}, ${pattern.totalMarks} Marks) for ${subject.name} (${subject.code}).`,
    });
  }

  await logAudit({
    user: req.user,
    action: 'PATTERN_CREATED',
    recordType: 'PaperPattern',
    recordId: pattern._id,
    details: { name: pattern.name, totalMarks: pattern.totalMarks, isPublished: publishNow },
    req,
  });

  res.status(201).json({ success: true, message: 'Paper pattern created.', pattern });
});

const updatePattern = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const deptId = req.user.departmentId;
  const pattern = await PaperPattern.findOne({ _id: id, departmentId: deptId });
  if (!pattern) throw new AppError('Pattern not found.', 404);

  const {
    name,
    subjectId,
    syllabusId,
    academicYear,
    semester,
    examType,
    durationMinutes,
    totalMarks,
    instructions,
    sections,
    unitDistribution,
    weightageConfig,
    difficultyDistribution,
    preventRepeatAcrossSets,
    status,
    isPublished,
    isActive,
  } = req.body;

  if (!name || !name.trim()) throw new AppError('Pattern name is required.', 400);

  const duplicateName = await PaperPattern.findOne({
    _id: { $ne: id },
    departmentId: deptId,
    name: { $regex: `^${name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
  });
  if (duplicateName) {
    throw new AppError(`Another paper pattern named "${name.trim()}" already exists.`, 409);
  }

  const targetSubjectId = subjectId || pattern.subjectId;
  const targetSyllabusId = syllabusId || pattern.syllabusId;

  const [subject, syllabus] = await Promise.all([
    Subject.findOne({ _id: targetSubjectId, departmentId: deptId }),
    Syllabus.findOne({ _id: targetSyllabusId, departmentId: deptId, subjectId: targetSubjectId }),
  ]);

  if (!subject) throw new AppError('Subject not found in your department.', 404);
  if (!syllabus) throw new AppError('Syllabus not found for the selected subject.', 404);

  const normalizedSections = validatePatternTotals(sections, totalMarks);

  const nextVersionNumber = (pattern.versionNumber || 1) + 1;
  pattern.name = name.trim();
  pattern.versionNumber = nextVersionNumber;
  pattern.version = `${nextVersionNumber}.0`;
  pattern.subjectId = targetSubjectId;
  pattern.syllabusId = targetSyllabusId;
  pattern.syllabusVersion = syllabus.version;
  if (academicYear !== undefined) pattern.academicYear = academicYear;
  if (semester !== undefined) pattern.semester = semester;
  if (examType !== undefined) pattern.examType = examType;
  pattern.durationMinutes = Number(durationMinutes) || pattern.durationMinutes;
  pattern.totalMarks = Number(totalMarks);
  if (Array.isArray(instructions) && instructions.length > 0) {
    pattern.instructions = instructions;
  }
  pattern.sections = normalizedSections;
  if (unitDistribution !== undefined || weightageConfig !== undefined) {
    const { normalizedUnits, normalizedConfig } = normalizeAndValidateWeightage({
      unitDistribution: unitDistribution !== undefined ? unitDistribution : pattern.unitDistribution,
      weightageConfig: weightageConfig !== undefined ? weightageConfig : pattern.weightageConfig,
      totalMarks,
      syllabus,
    });
    pattern.unitDistribution = normalizedUnits;
    pattern.weightageConfig = normalizedConfig;
  }
  if (difficultyDistribution !== undefined) pattern.difficultyDistribution = difficultyDistribution;
  if (typeof preventRepeatAcrossSets === 'boolean') {
    pattern.preventRepeatAcrossSets = preventRepeatAcrossSets;
  }
  if (typeof isActive === 'boolean') pattern.isActive = isActive;
  if (typeof isPublished === 'boolean') {
    pattern.isPublished = isPublished;
    if (isPublished) {
      pattern.status = 'approved';
      pattern.publishedAt = new Date();
      pattern.publishedBy = req.user._id;
    }
  }
  if (status && ['draft', 'approved', 'archived'].includes(status)) {
    pattern.status = status;
    if (status === 'approved') {
      pattern.isPublished = true;
      pattern.approvedBy = req.user._id;
      if (!pattern.publishedAt) pattern.publishedAt = new Date();
    }
  }

  await pattern.save();
  await saveVersionSnapshot(pattern, req.user._id, 'Pattern updated by Department');

  if (pattern.isPublished && pattern.isActive) {
    await syncAssignmentAndNotify({
      pattern,
      subject,
      actor: req.user,
      type: 'pattern_updated',
      title: `Updated Paper Pattern: ${subject.code} (v${pattern.version})`,
      message: `Paper pattern "${pattern.name}" for ${subject.name} (${subject.code}) was updated to version ${pattern.version} (${pattern.totalMarks} Marks).`,
    });
  }

  await logAudit({
    user: req.user,
    action: 'PATTERN_UPDATED',
    recordType: 'PaperPattern',
    recordId: pattern._id,
    details: { name: pattern.name, version: pattern.version, totalMarks: pattern.totalMarks },
    req,
  });

  res.json({ success: true, message: `Paper pattern updated to v${pattern.version}.`, pattern });
});

const publishPattern = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const pattern = await PaperPattern.findOne({ _id: id, departmentId: req.user.departmentId });
  if (!pattern) throw new AppError('Pattern not found.', 404);

  validatePatternTotals(pattern.sections, pattern.totalMarks);
  const subject = await Subject.findById(pattern.subjectId);

  pattern.status = 'approved';
  pattern.isPublished = true;
  pattern.isActive = true;
  pattern.approvedBy = req.user._id;
  pattern.publishedBy = req.user._id;
  pattern.publishedAt = new Date();
  await pattern.save();

  const notifiedCount = await syncAssignmentAndNotify({
    pattern,
    subject,
    actor: req.user,
    type: 'pattern_published',
    title: `Paper Pattern Published: ${subject?.code || ''}`,
    message: `"${pattern.name}" (v${pattern.version}, ${pattern.totalMarks} Marks) is now published for ${subject?.name || 'your subject'}.`,
  });

  await logAudit({
    user: req.user,
    action: 'PATTERN_PUBLISHED',
    recordType: 'PaperPattern',
    recordId: pattern._id,
    details: { name: pattern.name, notifiedTeachers: notifiedCount },
    req,
  });

  res.json({
    success: true,
    message: `Pattern published and assigned to ${notifiedCount} teacher(s).`,
    pattern,
  });
});

const togglePatternActive = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const pattern = await PaperPattern.findOne({ _id: id, departmentId: req.user.departmentId });
  if (!pattern) throw new AppError('Pattern not found.', 404);

  pattern.isActive = !pattern.isActive;
  await pattern.save();

  const subject = await Subject.findById(pattern.subjectId);
  await syncAssignmentAndNotify({
    pattern,
    subject,
    actor: req.user,
    type: pattern.isActive ? 'pattern_published' : 'pattern_deactivated',
    title: `Paper Pattern ${pattern.isActive ? 'Activated' : 'Deactivated'}: ${subject?.code || ''}`,
    message: `Paper pattern "${pattern.name}" for ${subject?.name || ''} has been ${pattern.isActive ? 'activated' : 'deactivated'} by Department.`,
  });

  await logAudit({
    user: req.user,
    action: pattern.isActive ? 'PATTERN_ACTIVATED' : 'PATTERN_DEACTIVATED',
    recordType: 'PaperPattern',
    recordId: pattern._id,
    req,
  });

  res.json({
    success: true,
    message: `Paper pattern ${pattern.isActive ? 'activated' : 'deactivated'}.`,
    pattern,
  });
});

const getPatternVersions = asyncHandler(async (req, res) => {
  const versions = await PaperPatternVersion.find({
    patternId: req.params.id,
    departmentId: req.user.departmentId,
  })
    .populate('createdBy', 'name email')
    .sort({ versionNumber: -1 })
    .lean();
  res.json({ success: true, versions });
});

const getPatternReadiness = asyncHandler(async (req, res) => {
  const pattern = await PaperPattern.findOne({
    _id: req.params.id,
    departmentId: req.user.departmentId,
  }).lean();
  if (!pattern) throw new AppError('Pattern not found.', 404);

  const readiness = await computePatternReadiness(pattern);
  res.json({ success: true, readiness });
});

/**
 * POST /api/patterns/ai-detect
 * Detects official examination pattern from the selected subject's syllabus PDF.
 * Returns structured preview for the existing Create Paper Pattern form (never auto-saves or auto-publishes).
 */
const aiDetectPattern = asyncHandler(async (req, res) => {
  const { subjectId, syllabusId } = req.body;
  if (!subjectId) {
    throw new AppError('Please select a subject first.', 400);
  }
  const deptId = req.user.departmentId;
  const subject = await Subject.findOne({ _id: subjectId, departmentId: deptId }).lean();
  if (!subject) throw new AppError('Subject not found in your department.', 404);

  let syllabus = null;
  if (syllabusId) {
    syllabus = await Syllabus.findOne({ _id: syllabusId, departmentId: deptId, subjectId }).lean();
  }
  if (!syllabus) {
    syllabus = await Syllabus.findOne({ departmentId: deptId, subjectId })
      .sort({ isActive: -1, updatedAt: -1 })
      .lean();
  }

  let pdfPath = syllabus?.documentPath || '';
  if (!pdfPath || !fs.existsSync(pdfPath)) {
    const SyllabusImportDraft = require('../models/SyllabusImportDraft');
    const latestDraft = await SyllabusImportDraft.findOne({ departmentId: deptId })
      .sort({ createdAt: -1 })
      .select('filePath')
      .lean();
    if (latestDraft?.filePath && fs.existsSync(latestDraft.filePath)) {
      pdfPath = latestDraft.filePath;
    }
  }

  if (!pdfPath || !fs.existsSync(pdfPath)) {
    return res.json({
      success: true,
      found: false,
      method: 'none',
      message: 'No official examination pattern was found in the selected syllabus.',
      warnings: ['No syllabus PDF file is linked to this subject. You can create the pattern manually using the form below.'],
    });
  }

  const result = await detectPaperPatternFromPdf({ filePath: pdfPath, subject });
  const pdfUrl = syllabus?._id ? `/api/syllabi/${syllabus._id}/document` : null;

  res.json({
    success: true,
    ...result,
    syllabusId: syllabus?._id || null,
    syllabusVersion: syllabus?.version || '',
    academicYear: syllabus?.academicYear || subject.academicYear || '',
    semester: syllabus?.semester || subject.semester || '',
    pdfUrl,
  });
});

const updatePatternWeightage = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const deptId = req.user.departmentId;
  const pattern = await PaperPattern.findOne({ _id: id, departmentId: deptId });
  if (!pattern) throw new AppError('Pattern not found.', 404);

  const { unitDistribution, weightageConfig } = req.body;
  const syllabus = await Syllabus.findOne({
    _id: pattern.syllabusId,
    departmentId: deptId,
  }).lean();

  const { normalizedUnits, normalizedConfig } = normalizeAndValidateWeightage({
    unitDistribution,
    weightageConfig,
    totalMarks: pattern.totalMarks,
    syllabus,
  });

  const nextVersionNumber = (pattern.versionNumber || 1) + 1;
  pattern.versionNumber = nextVersionNumber;
  pattern.version = `${nextVersionNumber}.0`;
  pattern.unitDistribution = normalizedUnits;
  pattern.weightageConfig = normalizedConfig;
  await pattern.save();

  await saveVersionSnapshot(
    pattern,
    req.user._id,
    normalizedConfig.enabled
      ? `Unit-wise weightage configured (${normalizedUnits.map((u) => `U${u.unitNumber}:${u.percentage}%`).join(', ')})`
      : 'Unit-wise weightage disabled'
  );

  await logAudit({
    user: req.user,
    action: 'PATTERN_WEIGHTAGE_UPDATED',
    recordType: 'PaperPattern',
    recordId: pattern._id,
    details: { name: pattern.name, version: pattern.version, weightageEnabled: normalizedConfig.enabled },
    req,
  });

  res.json({
    success: true,
    message: normalizedConfig.enabled
      ? `Unit-wise weightage saved (v${pattern.version}).`
      : `Unit-wise weightage disabled (v${pattern.version}).`,
    pattern,
  });
});

const approvePattern = asyncHandler(async (req, res) => {
  req.params.id = req.params.id;
  return publishPattern(req, res);
});

const archivePattern = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const pattern = await PaperPattern.findOne({ _id: id, departmentId: req.user.departmentId });
  if (!pattern) throw new AppError('Pattern not found.', 404);

  pattern.status = 'archived';
  pattern.isActive = false;
  await pattern.save();
  res.json({ success: true, message: 'Paper pattern archived.', pattern });
});

const deletePattern = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const pattern = await PaperPattern.findOne({ _id: id, departmentId: req.user.departmentId });
  if (!pattern) throw new AppError('Pattern not found.', 404);

  const usedCount = await PaperBatch.countDocuments({ patternId: pattern._id });
  if (usedCount > 0) {
    pattern.status = 'archived';
    pattern.isActive = false;
    await pattern.save();

    await logAudit({
      user: req.user,
      action: 'PATTERN_ARCHIVED_ON_DELETE',
      recordType: 'PaperPattern',
      recordId: pattern._id,
      details: { name: pattern.name, usedByPapers: usedCount },
      req,
    });

    return res.json({
      success: true,
      archived: true,
      message: `Pattern is referenced by ${usedCount} generated paper batch(es), so it was safely archived instead of deleted.`,
      pattern,
    });
  }

  await PaperPattern.deleteOne({ _id: pattern._id });
  await PaperPatternAssignment.deleteMany({ patternId: pattern._id });

  await logAudit({
    user: req.user,
    action: 'PATTERN_DELETED',
    recordType: 'PaperPattern',
    recordId: pattern._id,
    details: { name: pattern.name },
    req,
  });

  res.json({ success: true, archived: false, message: 'Paper pattern deleted permanently.' });
});

const bulkDeletePatterns = asyncHandler(async (req, res) => {
  const { patternIds } = req.body;
  if (!Array.isArray(patternIds) || patternIds.length === 0) {
    throw new AppError('Please select at least one paper pattern to delete.', 400);
  }

  const patterns = await PaperPattern.find({
    _id: { $in: patternIds },
    departmentId: req.user.departmentId,
  });

  if (patterns.length === 0) {
    throw new AppError('No matching paper patterns found.', 404);
  }

  let deletedCount = 0;
  let archivedCount = 0;

  for (const pattern of patterns) {
    const usedCount = await PaperBatch.countDocuments({ patternId: pattern._id });
    if (usedCount > 0) {
      pattern.status = 'archived';
      pattern.isActive = false;
      await pattern.save();
      archivedCount += 1;
    } else {
      await PaperPattern.deleteOne({ _id: pattern._id });
      await PaperPatternAssignment.deleteMany({ patternId: pattern._id });
      deletedCount += 1;
    }
  }

  await logAudit({
    user: req.user,
    action: 'PATTERNS_BULK_DELETED',
    recordType: 'PaperPattern',
    details: { deletedCount, archivedCount },
    req,
  });

  const parts = [];
  if (deletedCount > 0) parts.push(`Deleted ${deletedCount} pattern(s) permanently.`);
  if (archivedCount > 0) parts.push(`Archived ${archivedCount} pattern(s) referenced by generated papers.`);

  res.json({
    success: true,
    deletedCount,
    archivedCount,
    message: parts.join(' '),
  });
});

module.exports = {
  getPatterns,
  getMyAssignedPatterns,
  getPatternById,
  createPattern,
  updatePattern,
  publishPattern,
  togglePatternActive,
  getPatternVersions,
  getPatternReadiness,
  aiDetectPattern,
  updatePatternWeightage,
  approvePattern,
  archivePattern,
  deletePattern,
  bulkDeletePatterns,
};
