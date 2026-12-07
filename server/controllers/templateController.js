const fs = require('fs');
const mongoose = require('mongoose');
const QuestionBankTemplate = require('../models/QuestionBankTemplate');
const QuestionBankUpload = require('../models/QuestionBankUpload');
const Subject = require('../models/Subject');
const Department = require('../models/Department');
const User = require('../models/User');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { logAudit } = require('../utils/auditLogger');
const { notifyUser } = require('../services/notificationService');
const { generateTemplateWorkbook, STANDARD_COLUMNS } = require('../services/questionParserService');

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
    .populate('subjectId', 'name code')
    .populate('assignedTeachers', 'name email')
    .sort({ createdAt: -1 })
    .lean();

  res.json({ success: true, templates });
});

const createTemplate = asyncHandler(async (req, res) => {
  const {
    name,
    version,
    subjectId,
    assignedTeachers,
    requiredColumns,
    optionalColumns,
    permittedQuestionTypes,
    allowedMarks,
    instructions,
  } = req.body;

  if (!name) throw new AppError('Template name is required.', 400);

  const template = await QuestionBankTemplate.create({
    name: name.trim(),
    version: version || '1.0',
    departmentId: req.user.departmentId,
    subjectId: subjectId || null,
    assignedTeachers: Array.isArray(assignedTeachers) ? assignedTeachers : [],
    requiredColumns: requiredColumns?.length ? requiredColumns : undefined,
    optionalColumns: optionalColumns?.length ? optionalColumns : undefined,
    permittedQuestionTypes: permittedQuestionTypes?.length ? permittedQuestionTypes : undefined,
    allowedMarks: allowedMarks?.length ? allowedMarks.map(Number) : [1, 2, 5, 10],
    instructions: instructions || '',
    filePath: req.file ? req.file.path : '',
    createdBy: req.user._id,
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
    'name', 'version', 'subjectId', 'requiredColumns', 'optionalColumns',
    'permittedQuestionTypes', 'allowedMarks', 'instructions', 'status',
  ];
  fields.forEach((f) => {
    if (req.body[f] !== undefined) {
      template[f] = f === 'allowedMarks' && Array.isArray(req.body[f]) ? req.body[f].map(Number) : req.body[f];
    }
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

  const subjectName = template.subjectId ? `${template.subjectId.name} (${template.subjectId.code})` : 'Subject';

  if (format === 'csv') {
    const headerLine = STANDARD_COLUMNS.join(',');
    const sampleRow = [
      'Q-001',
      '"Explain the ACID properties of a database transaction."',
      `"${subjectName}"`,
      '1',
      '"Transaction Management"',
      template.permittedQuestionTypes?.[0] || 'Short Answer',
      'English',
      template.allowedMarks?.[1] || 5,
      'Medium',
      'Understand',
      '"Atomicity, Consistency, Isolation, Durability..."',
      '"1m each property + 1m example"',
    ].join(',');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${template.name.replace(/\s+/g, '_')}.csv"`);
    return res.send(`${headerLine}\n${sampleRow}\n`);
  }

  const workbook = await generateTemplateWorkbook(template, subjectName);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${template.name.replace(/\s+/g, '_')}.xlsx"`);
  await workbook.xlsx.write(res);
  res.end();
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

module.exports = { getTemplates, createTemplate, updateTemplate, deleteTemplate, assignTemplate, downloadTemplate };
