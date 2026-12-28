const Syllabus = require('../models/Syllabus');
const Subject = require('../models/Subject');
const TeacherSubjectAssignment = require('../models/TeacherSubjectAssignment');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { logAudit } = require('../utils/auditLogger');
const { notifyUser } = require('../services/notificationService');
const { getSystemConfig } = require('../utils/configService');

const ACTIVE_STATUSES = ['active', 'approved'];
const ALL_STATUSES = ['draft', 'pending_approval', 'active', 'approved', 'archived'];

const bumpVersionString = (ver = '1.0') => {
  const parts = String(ver).split('.');
  const major = Number(parts[0]) || 1;
  const minor = Number(parts[1]);
  if (!Number.isNaN(minor)) return `${major}.${minor + 1}`;
  return `${major + 1}.0`;
};

const normalizeUnits = (units) => {
  if (!Array.isArray(units)) return [];
  return units.map((u, idx) => {
    const unitNum = Number(u.unitNumber) || idx + 1;
    const title = String(u.title || '').trim();
    if (!title) throw new AppError(`Module ${unitNum} title is required.`, 400);
    const topics = Array.isArray(u.topics)
      ? u.topics
          .filter((t) => t && String(t.title || '').trim())
          .map((t, tIdx) => ({
            topicNumber: String(t.topicNumber || `${unitNum}.${tIdx + 1}`).trim(),
            title: String(t.title).trim(),
            subtopics: Array.isArray(t.subtopics)
              ? t.subtopics.map((s) => String(s || '').trim()).filter(Boolean)
              : typeof t.subtopics === 'string'
              ? t.subtopics.split(',').map((s) => s.trim()).filter(Boolean)
              : [],
            learningOutcomes: Array.isArray(t.learningOutcomes) ? t.learningOutcomes : [],
          }))
      : [];
    return {
      unitNumber: unitNum,
      title,
      description: String(u.description || '').trim(),
      hours: Math.max(0, Number(u.hours) || 0),
      marksWeightage: Math.max(0, Number(u.marksWeightage) || 0),
      topics,
    };
  });
};

const notifyAssignedTeachersOnPublish = async (syllabus, subject) => {
  const assignments = await TeacherSubjectAssignment.find({
    departmentId: syllabus.departmentId,
    subjectId: syllabus.subjectId,
    status: 'active',
  })
    .populate('teacherId', 'name email accountStatus approvalStatus')
    .lean();

  for (const a of assignments) {
    const t = a.teacherId;
    if (t && t.accountStatus === 'active' && t.approvalStatus === 'approved') {
      await notifyUser({
        recipientId: t._id,
        recipientEmail: t.email,
        departmentId: syllabus.departmentId,
        title: `New Active Syllabus Published (${subject?.code || ''})`,
        message: `Syllabus v${syllabus.version} for "${subject?.name || syllabus.title}" is now active for Academic Year ${syllabus.academicYear}.`,
        type: 'syllabus_published',
        relatedModel: 'Syllabus',
        relatedId: syllabus._id,
        sendEmail: true,
      });
    }
  }
};

const getSyllabi = asyncHandler(async (req, res) => {
  const { subjectId, status } = req.query;
  const filter = { departmentId: req.user.departmentId };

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
      return res.json({ success: true, syllabi: [] });
    }
    // Teachers see only currently active, department-approved syllabi
    filter.status = { $in: ACTIVE_STATUSES };
    filter.isActive = true;
  } else {
    if (subjectId) filter.subjectId = subjectId;
    if (status && ALL_STATUSES.includes(status)) filter.status = status;
  }

  const syllabi = await Syllabus.find(filter)
    .populate('subjectId', 'name code courseProgram semester')
    .sort({ createdAt: -1 })
    .lean();

  res.json({ success: true, syllabi });
});

const createSyllabus = asyncHandler(async (req, res) => {
  const { subjectId, version, title, academicYear, courseProgram, semester, effectiveDate, status, units } = req.body;
  const deptId = req.user.departmentId;

  if (!subjectId) throw new AppError('Subject selection is required.', 400);
  const subject = await Subject.findOne({ _id: subjectId, departmentId: deptId });
  if (!subject) throw new AppError('Subject not found in your department.', 404);

  const ver = String(version || '1.0').trim();
  const dup = await Syllabus.findOne({ departmentId: deptId, subjectId, version: ver });
  if (dup) {
    throw new AppError(`Syllabus version "v${ver}" already exists for ${subject.code}.`, 409);
  }

  let parsedUnits = units;
  if (typeof units === 'string') {
    try {
      parsedUnits = JSON.parse(units);
    } catch {
      throw new AppError('Invalid modules JSON format.', 400);
    }
  }
  const normalizedUnits = normalizeUnits(parsedUnits);

  const requestedStatus = status && ALL_STATUSES.includes(status) ? status : 'active';
  const isPublishing = ACTIVE_STATUSES.includes(requestedStatus);

  if (isPublishing) {
    await Syllabus.updateMany(
      { departmentId: deptId, subjectId, status: { $in: ACTIVE_STATUSES } },
      { status: 'archived', isActive: false }
    );
  }

  const cfg = await getSystemConfig();
  const syllabus = await Syllabus.create({
    departmentId: deptId,
    subjectId,
    courseProgram: courseProgram || subject.courseProgram || cfg.defaultCourseProgram || '',
    semester: semester || subject.semester || cfg.defaultSemester || '',
    version: ver,
    title: String(title || `${subject.name} Syllabus v${ver}`).trim(),
    academicYear: academicYear || cfg.academicYear || '2025-26',
    effectiveDate: effectiveDate ? new Date(effectiveDate) : null,
    units: normalizedUnits,
    documentPath: req.file ? req.file.path : '',
    documentName: req.file ? req.file.originalname : '',
    status: requestedStatus,
    isActive: isPublishing,
    createdBy: req.user._id,
    approvedBy: isPublishing ? req.user._id : null,
    publishedAt: isPublishing ? new Date() : null,
  });

  if (isPublishing) {
    await notifyAssignedTeachersOnPublish(syllabus, subject);
  }

  await logAudit({
    user: req.user,
    action: 'SYLLABUS_CREATED',
    recordType: 'Syllabus',
    recordId: syllabus._id,
    details: { subject: subject.code, version: syllabus.version, status: syllabus.status },
    req,
  });

  res.status(201).json({ success: true, message: `Syllabus v${syllabus.version} created (${syllabus.status}).`, syllabus });
});

const updateSyllabus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const deptId = req.user.departmentId;
  const existing = await Syllabus.findOne({ _id: id, departmentId: deptId }).populate('subjectId', 'name code courseProgram semester');
  if (!existing) throw new AppError('Syllabus not found.', 404);

  const { title, academicYear, courseProgram, semester, effectiveDate, units, status, newVersion } = req.body;

  let parsedUnits = units;
  if (typeof units === 'string') {
    try {
      parsedUnits = JSON.parse(units);
    } catch {
      throw new AppError('Invalid modules JSON format.', 400);
    }
  }
  const normalizedUnits = parsedUnits !== undefined ? normalizeUnits(parsedUnits) : existing.units;

  // Never overwrite an already published (active/approved) or archived syllabus; create a new version instead
  if (ACTIVE_STATUSES.includes(existing.status) || existing.status === 'archived') {
    let nextVer = String(newVersion || bumpVersionString(existing.version)).trim();
    while (await Syllabus.exists({ departmentId: deptId, subjectId: existing.subjectId._id, version: nextVer })) {
      nextVer = bumpVersionString(nextVer);
    }

    const nextStatus = status && ['draft', 'pending_approval', 'active', 'approved'].includes(status) ? status : 'active';
    const isPublishing = ACTIVE_STATUSES.includes(nextStatus);

    if (isPublishing) {
      await Syllabus.updateMany(
        { departmentId: deptId, subjectId: existing.subjectId._id, status: { $in: ACTIVE_STATUSES } },
        { status: 'archived', isActive: false }
      );
    }

    const createdVersion = await Syllabus.create({
      departmentId: deptId,
      subjectId: existing.subjectId._id,
      courseProgram: courseProgram !== undefined ? courseProgram : existing.courseProgram,
      semester: semester !== undefined ? semester : existing.semester,
      version: nextVer,
      title: title ? String(title).trim() : `${existing.subjectId.name} Syllabus v${nextVer}`,
      academicYear: academicYear || existing.academicYear,
      effectiveDate: effectiveDate ? new Date(effectiveDate) : existing.effectiveDate,
      units: normalizedUnits,
      documentPath: req.file ? req.file.path : existing.documentPath,
      documentName: req.file ? req.file.originalname : existing.documentName,
      status: nextStatus,
      isActive: isPublishing,
      parentVersionId: existing._id,
      createdBy: req.user._id,
      approvedBy: isPublishing ? req.user._id : null,
      publishedAt: isPublishing ? new Date() : null,
    });

    if (isPublishing) {
      await notifyAssignedTeachersOnPublish(createdVersion, existing.subjectId);
    }

    await logAudit({
      user: req.user,
      action: 'SYLLABUS_VERSION_CREATED',
      recordType: 'Syllabus',
      recordId: createdVersion._id,
      details: { subject: existing.subjectId.code, fromVersion: existing.version, newVersion: nextVer, status: nextStatus },
      req,
    });

    return res.status(201).json({
      success: true,
      message: `Published syllabus preserved. Created new version v${nextVer} (${nextStatus}).`,
      syllabus: createdVersion,
      createdNewVersion: true,
    });
  }

  // Draft or Pending Approval can be edited in place
  if (title) existing.title = String(title).trim();
  if (academicYear) existing.academicYear = academicYear;
  if (courseProgram !== undefined) existing.courseProgram = courseProgram;
  if (semester !== undefined) existing.semester = semester;
  if (effectiveDate !== undefined) existing.effectiveDate = effectiveDate ? new Date(effectiveDate) : null;
  if (parsedUnits !== undefined) existing.units = normalizedUnits;
  if (status && ALL_STATUSES.includes(status)) {
    const isPublishing = ACTIVE_STATUSES.includes(status);
    if (isPublishing) {
      await Syllabus.updateMany(
        { departmentId: deptId, subjectId: existing.subjectId._id, _id: { $ne: existing._id }, status: { $in: ACTIVE_STATUSES } },
        { status: 'archived', isActive: false }
      );
      existing.approvedBy = req.user._id;
      existing.publishedAt = new Date();
    }
    existing.status = status;
    existing.isActive = isPublishing;
  }
  if (req.file) {
    existing.documentPath = req.file.path;
    existing.documentName = req.file.originalname;
  }

  await existing.save();

  if (ACTIVE_STATUSES.includes(existing.status)) {
    await notifyAssignedTeachersOnPublish(existing, existing.subjectId);
  }

  await logAudit({
    user: req.user,
    action: 'SYLLABUS_UPDATED',
    recordType: 'Syllabus',
    recordId: existing._id,
    details: { version: existing.version, status: existing.status },
    req,
  });

  res.json({ success: true, message: 'Syllabus draft updated.', syllabus: existing });
});

const publishSyllabus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const syllabus = await Syllabus.findOne({ _id: id, departmentId: req.user.departmentId }).populate('subjectId', 'name code');
  if (!syllabus) throw new AppError('Syllabus not found.', 404);

  await Syllabus.updateMany(
    { departmentId: req.user.departmentId, subjectId: syllabus.subjectId._id, _id: { $ne: syllabus._id }, status: { $in: ACTIVE_STATUSES } },
    { status: 'archived', isActive: false }
  );

  syllabus.status = 'active';
  syllabus.isActive = true;
  syllabus.approvedBy = req.user._id;
  syllabus.publishedAt = new Date();
  await syllabus.save();

  await notifyAssignedTeachersOnPublish(syllabus, syllabus.subjectId);

  await logAudit({
    user: req.user,
    action: 'SYLLABUS_PUBLISHED',
    recordType: 'Syllabus',
    recordId: syllabus._id,
    details: { subject: syllabus.subjectId?.code, version: syllabus.version },
    req,
  });

  res.json({ success: true, message: `Syllabus v${syllabus.version} is now active and published to teachers.`, syllabus });
});

const archiveSyllabus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const syllabus = await Syllabus.findOne({ _id: id, departmentId: req.user.departmentId });
  if (!syllabus) throw new AppError('Syllabus not found.', 404);

  syllabus.status = 'archived';
  syllabus.isActive = false;
  await syllabus.save();

  await logAudit({
    user: req.user,
    action: 'SYLLABUS_ARCHIVED',
    recordType: 'Syllabus',
    recordId: syllabus._id,
    details: { version: syllabus.version },
    req,
  });

  res.json({ success: true, message: `Syllabus v${syllabus.version} archived.`, syllabus });
});

const compareSyllabi = asyncHandler(async (req, res) => {
  const { baseId, targetId } = req.query;
  if (!baseId || !targetId) {
    throw new AppError('Both baseId and targetId are required for comparison.', 400);
  }

  const [base, target] = await Promise.all([
    Syllabus.findOne({ _id: baseId, departmentId: req.user.departmentId }).populate('subjectId', 'name code').lean(),
    Syllabus.findOne({ _id: targetId, departmentId: req.user.departmentId }).populate('subjectId', 'name code').lean(),
  ]);

  if (!base || !target) throw new AppError('One or both syllabus versions were not found.', 404);

  const baseMap = new Map((base.units || []).map((u) => [u.unitNumber, u]));
  const targetMap = new Map((target.units || []).map((u) => [u.unitNumber, u]));

  const addedModules = [];
  const removedModules = [];
  const modifiedModules = [];

  for (const [num, tMod] of targetMap.entries()) {
    if (!baseMap.has(num)) {
      addedModules.push(tMod);
    } else {
      const bMod = baseMap.get(num);
      const bTopics = (bMod.topics || []).map((t) => t.title);
      const tTopics = (tMod.topics || []).map((t) => t.title);
      const addedTopics = tTopics.filter((t) => !bTopics.includes(t));
      const removedTopics = bTopics.filter((t) => !tTopics.includes(t));

      const changedFields = [];
      if (bMod.title !== tMod.title) changedFields.push(`Title: "${bMod.title}" → "${tMod.title}"`);
      if ((bMod.hours || 0) !== (tMod.hours || 0)) changedFields.push(`Hours: ${bMod.hours || 0} → ${tMod.hours || 0}`);
      if ((bMod.marksWeightage || 0) !== (tMod.marksWeightage || 0)) {
        changedFields.push(`Marks: ${bMod.marksWeightage || 0} → ${tMod.marksWeightage || 0}`);
      }
      if ((bMod.description || '') !== (tMod.description || '')) changedFields.push('Description updated');

      if (addedTopics.length > 0 || removedTopics.length > 0 || changedFields.length > 0) {
        modifiedModules.push({
          unitNumber: num,
          title: tMod.title,
          changedFields,
          addedTopics,
          removedTopics,
        });
      }
    }
  }

  for (const [num, bMod] of baseMap.entries()) {
    if (!targetMap.has(num)) {
      removedModules.push(bMod);
    }
  }

  res.json({
    success: true,
    base: { _id: base._id, version: base.version, title: base.title, status: base.status },
    target: { _id: target._id, version: target.version, title: target.title, status: target.status },
    diff: { addedModules, removedModules, modifiedModules },
  });
});

const deleteSyllabus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const PaperBatch = require('../models/PaperBatch');
  const PaperPattern = require('../models/PaperPattern');

  const filter = { _id: id };
  if (req.user.role !== 'admin') filter.departmentId = req.user.departmentId;

  const syllabus = await Syllabus.findOne(filter).populate('subjectId', 'name code');
  if (!syllabus) throw new AppError('Syllabus not found.', 404);

  const [paperCount, patternCount] = await Promise.all([
    PaperBatch.countDocuments({ syllabusId: syllabus._id }),
    PaperPattern.countDocuments({ syllabusId: syllabus._id }),
  ]);

  if (paperCount > 0 || patternCount > 0) {
    throw new AppError(
      `Cannot delete syllabus v${syllabus.version}: it is referenced by ${paperCount} paper batch(es) and ${patternCount} paper pattern(s). Please archive it instead.`,
      400
    );
  }

  await Syllabus.deleteOne({ _id: syllabus._id });

  await logAudit({
    user: req.user,
    action: 'SYLLABUS_DELETED',
    recordType: 'Syllabus',
    recordId: syllabus._id,
    details: { subject: syllabus.subjectId?.code || '', version: syllabus.version, status: syllabus.status },
    req,
  });

  res.json({
    success: true,
    message: `Syllabus v${syllabus.version} (${syllabus.subjectId?.name || syllabus.title}) deleted.`,
  });
});

const clearDraftSyllabi = asyncHandler(async (req, res) => {
  const PaperBatch = require('../models/PaperBatch');
  const PaperPattern = require('../models/PaperPattern');

  const filter = { status: 'draft' };
  if (req.user.role !== 'admin') filter.departmentId = req.user.departmentId;

  const drafts = await Syllabus.find(filter).select('_id').lean();
  const ids = drafts.map((d) => d._id);
  if (ids.length === 0) {
    return res.json({ success: true, deletedCount: 0, message: 'No draft syllabi to clear.' });
  }

  const [usedInPapers, usedInPatterns] = await Promise.all([
    PaperBatch.distinct('syllabusId', { syllabusId: { $in: ids } }),
    PaperPattern.distinct('syllabusId', { syllabusId: { $in: ids } }),
  ]);
  const protectedIds = new Set([...usedInPapers, ...usedInPatterns].map(String));
  const deletableIds = ids.filter((id) => !protectedIds.has(String(id)));

  if (deletableIds.length === 0) {
    return res.json({
      success: true,
      deletedCount: 0,
      message: 'All draft syllabi are referenced by patterns/papers and were preserved.',
    });
  }

  const result = await Syllabus.deleteMany({ _id: { $in: deletableIds } });

  await logAudit({
    user: req.user,
    action: 'SYLLABUS_DRAFTS_CLEARED',
    recordType: 'Syllabus',
    details: { deletedCount: result.deletedCount },
    req,
  });

  res.json({
    success: true,
    deletedCount: result.deletedCount,
    message: `Cleared ${result.deletedCount} draft syllabus record(s).`,
  });
});

const bulkDeleteSyllabi = asyncHandler(async (req, res) => {
  const { syllabusIds } = req.body;
  if (!Array.isArray(syllabusIds) || syllabusIds.length === 0) {
    throw new AppError('Please select at least one syllabus to delete.', 400);
  }

  const PaperBatch = require('../models/PaperBatch');
  const PaperPattern = require('../models/PaperPattern');

  const filter = { _id: { $in: syllabusIds } };
  if (req.user.role !== 'admin') filter.departmentId = req.user.departmentId;

  const syllabi = await Syllabus.find(filter).select('_id version title').lean();
  if (syllabi.length === 0) {
    throw new AppError('No matching syllabi found.', 404);
  }

  const ids = syllabi.map((s) => s._id);
  const [usedInPapers, usedInPatterns] = await Promise.all([
    PaperBatch.distinct('syllabusId', { syllabusId: { $in: ids } }),
    PaperPattern.distinct('syllabusId', { syllabusId: { $in: ids } }),
  ]);
  const protectedIds = new Set([...usedInPapers, ...usedInPatterns].map(String));
  const deletableIds = ids.filter((id) => !protectedIds.has(String(id)));
  const skippedCount = ids.length - deletableIds.length;

  let deletedCount = 0;
  if (deletableIds.length > 0) {
    const result = await Syllabus.deleteMany({ _id: { $in: deletableIds } });
    deletedCount = result.deletedCount;
    await logAudit({
      user: req.user,
      action: 'SYLLABI_BULK_DELETED',
      recordType: 'Syllabus',
      details: { deletedCount, skippedCount },
      req,
    });
  }

  res.json({
    success: true,
    deletedCount,
    skippedCount,
    message:
      skippedCount > 0
        ? `Deleted ${deletedCount} syllabus record(s). ${skippedCount} skipped because they are referenced by patterns or generated papers.`
        : `Deleted ${deletedCount} syllabus record(s).`,
  });
});

module.exports = {
  getSyllabi,
  createSyllabus,
  updateSyllabus,
  publishSyllabus,
  archiveSyllabus,
  deleteSyllabus,
  bulkDeleteSyllabi,
  clearDraftSyllabi,
  compareSyllabi,
};
