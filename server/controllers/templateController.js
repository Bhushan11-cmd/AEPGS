const fs = require('fs');
const mongoose = require('mongoose');
const QuestionBankTemplate = require('../models/QuestionBankTemplate');
const QuestionBankUpload = require('../models/QuestionBankUpload');
const { DEFAULT_QUESTION_FIELDS } = require('../models/QuestionBankTemplate');
const Subject = require('../models/Subject');
const Syllabus = require('../models/Syllabus');
const Department = require('../models/Department');
const User = require('../models/User');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { logAudit } = require('../utils/auditLogger');
const { notifyUser } = require('../services/notificationService');
const { generateTemplateWorkbook, STANDARD_COLUMNS } = require('../services/questionParserService');

const syncColumnsFromFields = (fields) => {
  const ordered = [...fields]
    .filter((f) => f && f.enabled !== false && f.label)
    .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  return {
    requiredColumns: ordered.filter((f) => f.required).map((f) => f.label),
    optionalColumns: ordered.filter((f) => !f.required).map((f) => f.label),
  };
};

const getTemplates = asyncHandler(async (req, res) => {
  const filter = { departmentId: req.user.departmentId };
  if (req.user.role === 'teacher') {
    filter.status = 'active';
    filter.$or = [
      { assignedTeachers: req.user._id },
      { assignedTeachers: { $size: 0 } },
    ];
  }

  const templates = await QuestionBankTemplate.find(filter)
    .populate('subjectId', 'name code courseProgram academicYear yearLevel semester description')
    .populate('assignedTeachers', 'name email')
    .sort({ createdAt: -1 })
    .lean();

  // Check if a newer syllabus version exists for each template's subject
  const subjectIds = templates
    .map((t) => t.subjectId?._id || t.subjectId)
    .filter(Boolean);
  let latestSylMap = new Map();
  if (subjectIds.length > 0) {
    const syllabi = await Syllabus.find({
      departmentId: req.user.departmentId,
      subjectId: { $in: subjectIds },
    })
      .select('_id subjectId version status isActive updatedAt')
      .sort({ isActive: -1, updatedAt: -1 })
      .lean();
    for (const sy of syllabi) {
      const k = String(sy.subjectId);
      if (!latestSylMap.has(k)) latestSylMap.set(k, sy);
    }
  }

  const enriched = templates.map((t) => {
    const sid = String(t.subjectId?._id || t.subjectId || '');
    const latest = sid ? latestSylMap.get(sid) : null;
    const pinnedVer = t.syllabusConfig?.syllabusVersion || '';
    const newerSyllabusAvailable = Boolean(latest && pinnedVer && latest.version !== pinnedVer);
    return {
      ...t,
      newerSyllabusAvailable,
      latestSyllabusVersion: latest?.version || '',
      latestSyllabusId: latest?._id || null,
    };
  });

  res.json({ success: true, templates: enriched });
});

const createTemplate = asyncHandler(async (req, res) => {
  const {
    name,
    version,
    subjectId,
    syllabusConfig,
    subjectInfo,
    assignedTeachers,
    questionFields,
    requiredColumns,
    optionalColumns,
    permittedQuestionTypes,
    allowedMarks,
    allowedLanguages,
    allowedDifficulties,
    allowedBloomLevels,
    instructions,
  } = req.body;

  if (!name) throw new AppError('Template name is required.', 400);

  const normalizedFields =
    Array.isArray(questionFields) && questionFields.length > 0
      ? questionFields.map((f, idx) => ({
          key: String(f.key || f.label || `custom_${idx + 1}`).trim(),
          label: String(f.label || '').trim(),
          enabled: f.enabled !== false,
          required: Boolean(f.required),
          order: Number(f.order) || idx + 1,
          isCustom: Boolean(f.isCustom),
          validationNote: String(f.validationNote || '').trim(),
        }))
      : DEFAULT_QUESTION_FIELDS;

  const cols = syncColumnsFromFields(normalizedFields);

  let resolvedSubjectInfo = subjectInfo || {};
  if (subjectId) {
    const subj = await Subject.findOne({ _id: subjectId, departmentId: req.user.departmentId }).lean();
    if (subj) {
      resolvedSubjectInfo = {
        courseName: resolvedSubjectInfo.courseName || subj.courseProgram || '',
        academicYear: resolvedSubjectInfo.academicYear || subj.academicYear || '',
        yearLevel: resolvedSubjectInfo.yearLevel || subj.yearLevel || '',
        semester: resolvedSubjectInfo.semester || subj.semester || '',
        subjectName: resolvedSubjectInfo.subjectName || subj.name || '',
        subjectCode: resolvedSubjectInfo.subjectCode || subj.code || '',
        description: resolvedSubjectInfo.description || subj.description || '',
      };
    }
  }

  const template = await QuestionBankTemplate.create({
    name: name.trim(),
    version: version || '1.0',
    departmentId: req.user.departmentId,
    subjectId: subjectId || null,
    syllabusConfig: syllabusConfig || undefined,
    subjectInfo: resolvedSubjectInfo,
    assignedTeachers: Array.isArray(assignedTeachers) ? assignedTeachers : [],
    questionFields: normalizedFields,
    requiredColumns: requiredColumns?.length ? requiredColumns : cols.requiredColumns,
    optionalColumns: optionalColumns?.length ? optionalColumns : cols.optionalColumns,
    permittedQuestionTypes: permittedQuestionTypes?.length ? permittedQuestionTypes : undefined,
    allowedMarks: allowedMarks?.length ? allowedMarks.map(Number) : [1, 2, 5, 10],
    allowedLanguages: allowedLanguages?.length ? allowedLanguages : undefined,
    allowedDifficulties: allowedDifficulties?.length ? allowedDifficulties : undefined,
    allowedBloomLevels: allowedBloomLevels?.length ? allowedBloomLevels : undefined,
    instructions: instructions || '',
    filePath: req.file ? req.file.path : '',
    createdBy: req.user._id,
    versionHistory: [
      {
        version: version || '1.0',
        changeNote: 'Initial version created',
        updatedBy: req.user._id,
        updatedAt: new Date(),
      },
    ],
  });

  if (Array.isArray(assignedTeachers) && assignedTeachers.length > 0) {
    const [teachers, subject, dept] = await Promise.all([
      User.find({ _id: { $in: assignedTeachers }, departmentId: req.user.departmentId }).lean(),
      Subject.findById(template.subjectId).select('name code').lean(),
      Department.findById(req.user.departmentId).select('name').lean(),
    ]);
    for (const t of teachers) {
      await notifyUser({
        senderId: req.user._id,
        senderRole: 'department',
        recipientId: t._id,
        recipientRole: 'teacher',
        recipientEmail: t.email,
        recipientName: t.name,
        departmentId: req.user.departmentId,
        subjectId: template.subjectId,
        title: 'New Question Bank Template Assigned',
        message: `Template "${template.name} (v${template.version})" has been assigned to you.`,
        type: 'template_assignment',
        category: 'Question Bank',
        relatedModel: 'QuestionBankTemplate',
        relatedId: template._id,
        eventKey: `template_assigned:${template._id}:${t._id}:v${template.version}`,
        template: 'questionBankEmail',
        templateData: {
          questionBankName: `${template.name} (v${template.version})`,
          departmentName: dept?.name || 'Department',
          subjectName: subject?.name || 'Subject',
          subjectCode: subject?.code || '',
          marksCategories: (template.allowedMarks || []).join(', '),
        },
        sendEmail: true,
      });
    }
  }

  await logAudit({
    user: req.user,
    action: 'TEMPLATE_CREATED',
    recordType: 'QuestionBankTemplate',
    recordId: template._id,
    details: { name: template.name, version: template.version },
    req,
  });

  res.status(201).json({ success: true, message: 'Template created.', template });
});

const updateTemplate = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const template = await QuestionBankTemplate.findOne({ _id: id, departmentId: req.user.departmentId });
  if (!template) throw new AppError('Template not found.', 404);

  const fields = [
    'name', 'version', 'subjectId', 'syllabusConfig', 'subjectInfo', 'questionFields',
    'requiredColumns', 'optionalColumns', 'permittedQuestionTypes',
    'allowedMarks', 'allowedLanguages', 'allowedDifficulties',
    'allowedBloomLevels', 'instructions', 'status',
  ];
  fields.forEach((f) => {
    if (req.body[f] !== undefined) {
      template[f] = f === 'allowedMarks' && Array.isArray(req.body[f]) ? req.body[f].map(Number) : req.body[f];
    }
  });
  if (Array.isArray(req.body.questionFields) && req.body.questionFields.length > 0) {
    const cols = syncColumnsFromFields(req.body.questionFields);
    template.requiredColumns = cols.requiredColumns;
    template.optionalColumns = cols.optionalColumns;
  }
  template.versionHistory.push({
    version: template.version,
    changeNote: req.body.changeNote || 'Template configuration updated',
    updatedBy: req.user._id,
    updatedAt: new Date(),
  });
  await template.save();

  if (Array.isArray(template.assignedTeachers) && template.assignedTeachers.length > 0 && template.status === 'active') {
    const [teachers, subject, dept] = await Promise.all([
      User.find({ _id: { $in: template.assignedTeachers }, departmentId: req.user.departmentId }).lean(),
      Subject.findById(template.subjectId).select('name code').lean(),
      Department.findById(req.user.departmentId).select('name').lean(),
    ]);
    for (const t of teachers) {
      await notifyUser({
        senderId: req.user._id,
        senderRole: 'department',
        recipientId: t._id,
        recipientRole: 'teacher',
        recipientEmail: t.email,
        recipientName: t.name,
        departmentId: req.user.departmentId,
        subjectId: template.subjectId,
        title: 'Question Bank Template Updated',
        message: `Template "${template.name} (v${template.version})" has been updated by your Department.`,
        type: 'template_assignment',
        category: 'Question Bank',
        relatedModel: 'QuestionBankTemplate',
        relatedId: template._id,
        template: 'questionBankEmail',
        templateData: {
          templateName: `${template.name} (v${template.version})`,
          questionBankName: `${template.name} (v${template.version})`,
          departmentName: dept?.name || 'Department',
          subjectName: subject?.name || 'Subject',
          subjectCode: subject?.code || '',
          marksCategories: (template.allowedMarks || []).join(', '),
        },
        sendEmail: true,
      });
    }
  }

  await logAudit({
    user: req.user,
    action: 'TEMPLATE_UPDATED',
    recordType: 'QuestionBankTemplate',
    recordId: template._id,
    details: { name: template.name, version: template.version },
    req,
  });

  res.json({ success: true, message: 'Template updated successfully.', template });
});

const assignTemplate = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { teacherIds } = req.body;
  const template = await QuestionBankTemplate.findOne({ _id: id, departmentId: req.user.departmentId });
  if (!template) throw new AppError('Template not found.', 404);

  template.assignedTeachers = Array.isArray(teacherIds) ? teacherIds : [];
  await template.save();

  const [teachers, subject, dept] = await Promise.all([
    User.find({ _id: { $in: template.assignedTeachers }, departmentId: req.user.departmentId }).lean(),
    Subject.findById(template.subjectId).select('name code').lean(),
    Department.findById(req.user.departmentId).select('name').lean(),
  ]);
  for (const t of teachers) {
    await notifyUser({
      senderId: req.user._id,
      senderRole: 'department',
      recipientId: t._id,
      recipientRole: 'teacher',
      recipientEmail: t.email,
      recipientName: t.name,
      departmentId: req.user.departmentId,
      subjectId: template.subjectId,
      title: 'Question Bank Template Assigned',
      message: `Template "${template.name}" has been assigned to you for question bank upload.`,
      type: 'template_assignment',
      category: 'Question Bank',
      relatedModel: 'QuestionBankTemplate',
      relatedId: template._id,
      template: 'questionBankEmail',
      templateData: {
        questionBankName: `${template.name} (v${template.version})`,
        departmentName: dept?.name || 'Department',
        subjectName: subject?.name || 'Subject',
        subjectCode: subject?.code || '',
        marksCategories: (template.allowedMarks || []).join(', '),
      },
      sendEmail: true,
    });
  }

  await logAudit({
    user: req.user,
    action: 'TEMPLATE_ASSIGNED',
    recordType: 'QuestionBankTemplate',
    recordId: template._id,
    details: { teacherCount: teachers.length },
    req,
  });

  res.json({ success: true, message: 'Template assigned to teachers.', template });
});

const downloadTemplate = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const format = (req.query.format || 'xlsx').toLowerCase();

  const template = await QuestionBankTemplate.findOne({ _id: id, departmentId: req.user.departmentId }).populate('subjectId', 'name code');
  if (!template) throw new AppError('Template not found.', 404);

  template.downloadCount += 1;
  template.usageHistory.push({
    teacherId: req.user._id,
    action: 'downloaded',
    timestamp: new Date(),
  });
  await template.save();

  const subjectName = template.subjectId
    ? `${template.subjectId.name}${template.subjectId.code ? ` (${template.subjectId.code})` : ''}`
    : template.subjectInfo?.subjectName
    ? `${template.subjectInfo.subjectName}${template.subjectInfo.subjectCode ? ` (${template.subjectInfo.subjectCode})` : ''}`
    : 'Subject';

  let syllabus = null;
  if (template.syllabusConfig?.syllabusId) {
    syllabus = await Syllabus.findOne({
      _id: template.syllabusConfig.syllabusId,
      departmentId: req.user.departmentId,
    }).lean();
  }
  if (!syllabus && (template.subjectId?._id || template.subjectId)) {
    syllabus = await Syllabus.findOne({
      departmentId: req.user.departmentId,
      subjectId: template.subjectId._id || template.subjectId,
    })
      .sort({ isActive: -1, updatedAt: -1 })
      .lean();
  }

  if (format === 'csv') {
    const activeLabels =
      Array.isArray(template.questionFields) && template.questionFields.length > 0
        ? [...template.questionFields]
            .filter((f) => f && f.enabled !== false && f.label)
            .sort((a, b) => Number(a.order || 0) - Number(b.order || 0))
            .map((f) => f.label)
        : STANDARD_COLUMNS;
    const headerLine = activeLabels.join(',');
    const sampleMap = {
      'Question ID': 'Q-001',
      'Question Text': '"Explain the ACID properties of a database transaction."',
      Subject: `"${subjectName}"`,
      Unit: syllabus?.units?.[0]?.unitNumber || '1',
      Topic: `"${syllabus?.units?.[0]?.topics?.[0]?.title || 'Transaction Management'}"`,
      'Question Type': template.permittedQuestionTypes?.[0] || 'Short Answer',
      Language: template.allowedLanguages?.[0] || 'English',
      Marks: template.allowedMarks?.[1] || template.allowedMarks?.[0] || 5,
      Difficulty: template.allowedDifficulties?.[1] || template.allowedDifficulties?.[0] || 'Medium',
      'Bloom Level': template.allowedBloomLevels?.[1] || template.allowedBloomLevels?.[0] || 'Understand',
      Answer: '"Atomicity, Consistency, Isolation, Durability..."',
      'Marking Rubric': '"1m each property + 1m example"',
    };
    const sampleRow = activeLabels.map((l) => (sampleMap[l] !== undefined ? sampleMap[l] : '')).join(',');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${template.name.replace(/\s+/g, '_')}.csv"`);
    return res.send(`${headerLine}\n${sampleRow}\n`);
  }

  const workbook = await generateTemplateWorkbook(template, subjectName, syllabus);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${template.name.replace(/\s+/g, '_')}.xlsx"`);
  await workbook.xlsx.write(res);
  res.end();
});

const duplicateTemplate = asyncHandler(async (req, res) => {
  const src = await QuestionBankTemplate.findOne({ _id: req.params.id, departmentId: req.user.departmentId }).lean();
  if (!src) throw new AppError('Template not found.', 404);

  const copy = await QuestionBankTemplate.create({
    name: `${src.name} (Copy)`,
    version: '1.0',
    departmentId: req.user.departmentId,
    subjectId: src.subjectId || null,
    syllabusConfig: src.syllabusConfig || undefined,
    subjectInfo: src.subjectInfo || {},
    assignedTeachers: [],
    requiredColumns: src.requiredColumns,
    optionalColumns: src.optionalColumns,
    questionFields: src.questionFields?.length ? src.questionFields : DEFAULT_QUESTION_FIELDS,
    permittedQuestionTypes: src.permittedQuestionTypes,
    allowedMarks: src.allowedMarks,
    allowedLanguages: src.allowedLanguages,
    allowedDifficulties: src.allowedDifficulties,
    allowedBloomLevels: src.allowedBloomLevels,
    instructions: src.instructions,
    status: 'active',
    createdBy: req.user._id,
    versionHistory: [
      {
        version: '1.0',
        changeNote: `Duplicated from "${src.name}" (v${src.version})`,
        updatedBy: req.user._id,
        updatedAt: new Date(),
      },
    ],
  });

  res.status(201).json({ success: true, message: 'Template duplicated.', template: copy });
});

const toggleTemplateStatus = asyncHandler(async (req, res) => {
  const template = await QuestionBankTemplate.findOne({ _id: req.params.id, departmentId: req.user.departmentId });
  if (!template) throw new AppError('Template not found.', 404);

  template.status = template.status === 'active' ? 'archived' : 'active';
  await template.save();

  res.json({
    success: true,
    message: `Template ${template.status === 'active' ? 'activated' : 'deactivated'}.`,
    template,
  });
});

const getTemplateVersions = asyncHandler(async (req, res) => {
  const template = await QuestionBankTemplate.findOne({ _id: req.params.id, departmentId: req.user.departmentId })
    .populate('versionHistory.updatedBy', 'name email')
    .select('name version versionHistory')
    .lean();
  if (!template) throw new AppError('Template not found.', 404);

  res.json({ success: true, versions: template.versionHistory || [], name: template.name, currentVersion: template.version });
});

const deleteTemplate = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid template ID.', 400);
  }

  const template = await QuestionBankTemplate.findOne({ _id: id, departmentId: req.user.departmentId });
  if (!template) throw new AppError('Template not found.', 404);

  if (template.filePath) {
    try {
      if (fs.existsSync(template.filePath)) fs.unlinkSync(template.filePath);
    } catch {
      // Ignore missing/locked local file cleanup errors
    }
  }

  await QuestionBankUpload.updateMany(
    { templateId: template._id },
    { $set: { templateId: null } }
  );

  await QuestionBankTemplate.deleteOne({ _id: template._id, departmentId: req.user.departmentId });

  await logAudit({
    user: req.user,
    action: 'TEMPLATE_DELETED',
    recordType: 'QuestionBankTemplate',
    recordId: template._id,
    details: { name: template.name, version: template.version },
    req,
  });

  res.json({
    success: true,
    message: `Template "${template.name} (v${template.version})" deleted successfully.`,
  });
});

const bulkDeleteTemplates = asyncHandler(async (req, res) => {
  const { templateIds } = req.body;
  if (!Array.isArray(templateIds) || templateIds.length === 0) {
    throw new AppError('Please select at least one template to delete.', 400);
  }

  const validIds = templateIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
  if (validIds.length === 0) {
    throw new AppError('No valid template IDs provided.', 400);
  }

  const templates = await QuestionBankTemplate.find({
    _id: { $in: validIds },
    departmentId: req.user.departmentId,
  });

  if (templates.length === 0) {
    throw new AppError('No matching templates found.', 404);
  }

  for (const template of templates) {
    if (template.filePath) {
      try {
        if (fs.existsSync(template.filePath)) fs.unlinkSync(template.filePath);
      } catch {
        // Ignore missing/locked local file cleanup errors
      }
    }
  }

  const ids = templates.map((t) => t._id);
  await QuestionBankUpload.updateMany({ templateId: { $in: ids } }, { $set: { templateId: null } });
  const result = await QuestionBankTemplate.deleteMany({
    _id: { $in: ids },
    departmentId: req.user.departmentId,
  });

  await logAudit({
    user: req.user,
    action: 'TEMPLATES_BULK_DELETED',
    recordType: 'QuestionBankTemplate',
    details: { deletedCount: result.deletedCount, names: templates.map((t) => t.name) },
    req,
  });

  res.json({
    success: true,
    deletedCount: result.deletedCount,
    message: `Deleted ${result.deletedCount} template(s) successfully.`,
  });
});

module.exports = {
  getTemplates,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  bulkDeleteTemplates,
  assignTemplate,
  downloadTemplate,
  duplicateTemplate,
  toggleTemplateStatus,
  getTemplateVersions,
};
