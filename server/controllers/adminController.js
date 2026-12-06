const path = require('path');
const Department = require('../models/Department');
const User = require('../models/User');
const Subject = require('../models/Subject');
const TeacherSubjectAssignment = require('../models/TeacherSubjectAssignment');
const TeacherApproval = require('../models/TeacherApproval');
const TeacherQualification = require('../models/TeacherQualification');
const Syllabus = require('../models/Syllabus');
const QuestionBankTemplate = require('../models/QuestionBankTemplate');
const QuestionBankUpload = require('../models/QuestionBankUpload');
const QuestionImportError = require('../models/QuestionImportError');
const Question = require('../models/Question');
const PaperPattern = require('../models/PaperPattern');
const PaperPatternVersion = require('../models/PaperPatternVersion');
const PaperPatternAssignment = require('../models/PaperPatternAssignment');
const PaperBatch = require('../models/PaperBatch');
const PaperSet = require('../models/PaperSet');
const Notification = require('../models/Notification');
const NotificationPreference = require('../models/NotificationPreference');
const NotificationSchedule = require('../models/NotificationSchedule');
const EmailLog = require('../models/EmailLog');
const AuditLog = require('../models/AuditLog');
const SystemSetting = require('../models/SystemSetting');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { logAudit } = require('../utils/auditLogger');
const { notifyUser } = require('../services/notificationService');
const { escapeRegex } = require('../middleware/security');
const { safeUnlink } = require('../middleware/upload');
const { validateEmail, validateStrongPassword } = require('../utils/validators');
const { createDatabaseBackup, listDatabaseBackups, restoreDatabaseBackup } = require('../utils/backupService');

const getDashboardStats = asyncHandler(async (_req, res) => {
  const [
    totalDepartments,
    activeDepartments,
    totalTeachers,
    activeTeachers,
    totalSubjects,
    totalQuestions,
    totalGeneratedPapers,
    recentLogs,
  ] = await Promise.all([
    Department.countDocuments(),
    Department.countDocuments({ isActive: true }),
    User.countDocuments({ role: 'teacher' }),
    User.countDocuments({ role: 'teacher', accountStatus: 'active', approvalStatus: 'approved' }),
    Subject.countDocuments({ status: 'active' }),
    Question.countDocuments(),
    PaperBatch.countDocuments(),
    AuditLog.find().sort({ createdAt: -1 }).limit(12).lean(),
  ]);

  res.json({
    success: true,
    stats: {
      totalDepartments,
      activeDepartments,
      totalTeachers,
      activeTeachers,
      totalSubjects,
      totalQuestions,
      totalGeneratedPapers,
    },
    recentLogs,
  });
});

const getDepartments = asyncHandler(async (_req, res) => {
  const departments = await Department.find().sort({ createdAt: -1 }).lean();
  const deptIds = departments.map((d) => d._id);

  const [deptUsers, teacherCounts, subjectCounts] = await Promise.all([
    User.find({ role: 'department', departmentId: { $in: deptIds } }).select('name email departmentId accountStatus lastLogin').lean(),
    User.aggregate([
      { $match: { role: 'teacher', departmentId: { $in: deptIds } } },
      { $group: { _id: '$departmentId', count: { $sum: 1 } } },
    ]),
    Subject.aggregate([
      { $match: { departmentId: { $in: deptIds }, status: 'active' } },
      { $group: { _id: '$departmentId', count: { $sum: 1 } } },
    ]),
  ]);

  const userMap = new Map(deptUsers.map((u) => [String(u.departmentId), u]));
  const teacherMap = new Map(teacherCounts.map((t) => [String(t._id), t.count]));
  const subjectMap = new Map(subjectCounts.map((s) => [String(s._id), s.count]));

  const enriched = departments.map((d) => ({
    ...d,
    departmentAccount: userMap.get(String(d._id)) || null,
    teacherCount: teacherMap.get(String(d._id)) || 0,
    subjectCount: subjectMap.get(String(d._id)) || 0,
  }));

  res.json({ success: true, departments: enriched });
});

const createDepartment = asyncHandler(async (req, res) => {
  const { name, code, description, headName, contactEmail, contactPhone, accountName, accountEmail, accountPassword } = req.body;

  if (!name || !code || !accountEmail || !accountPassword) {
    throw new AppError('Department name, code, account email, and account password are required.', 400);
  }
  const validEmail = validateEmail(accountEmail, 'department account email');
  validateStrongPassword(accountPassword, 'Department account password');

  const existingEmail = await User.findOne({ email: validEmail });
  if (existingEmail) {
    throw new AppError('Department account email is already registered.', 409);
  }

  const department = await Department.create({
    name: name.trim(),
    code: code.toUpperCase().trim(),
    description: description || '',
    headName: headName || '',
    contactEmail: contactEmail || accountEmail,
    contactPhone: contactPhone || '',
    createdBy: req.user._id,
  });

  const passwordHash = await User.hashPassword(accountPassword);
  const deptUser = await User.create({
    name: accountName || `${department.name} Department`,
    email: accountEmail.toLowerCase().trim(),
    passwordHash,
    role: 'department',
    departmentId: department._id,
    designation: 'Department Coordinator',
    approvalStatus: 'approved',
    accountStatus: 'active',
  });

  await notifyUser({
    recipientId: deptUser._id,
    recipientEmail: deptUser.email,
    recipientName: deptUser.name,
    departmentId: department._id,
    title: 'Department Account Created',
    message: `Your department "${department.name} (${department.code})" has been provisioned. Sign in to manage teachers, subjects, and question banks.`,
    type: 'system',
    relatedModel: 'Department',
    relatedId: department._id,
    actionUrl: '/department',
    eventKey: `dept_created_${department._id}`,
    sendEmail: true,
  });

  await logAudit({
    user: req.user,
    action: 'DEPARTMENT_CREATED',
    recordType: 'Department',
    recordId: department._id,
    details: { name: department.name, code: department.code, accountEmail: deptUser.email },
    req,
  });

  res.status(201).json({
    success: true,
    message: 'Department and department account created successfully.',
    department,
    departmentAccount: { id: deptUser._id, name: deptUser.name, email: deptUser.email },
  });
});

const updateDepartment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name, code, description, headName, contactEmail, contactPhone, accountName, accountEmail } = req.body;

  const department = await Department.findById(id);
  if (!department) throw new AppError('Department not found.', 404);

  const nextName = name !== undefined ? String(name).trim() : department.name;
  const nextCode = code !== undefined ? String(code).toUpperCase().trim() : department.code;

  if (!nextName || !nextCode) {
    throw new AppError('Department name and code are required.', 400);
  }

  const duplicateDept = await Department.findOne({
    _id: { $ne: department._id },
    $or: [{ code: nextCode }, { name: { $regex: `^${escapeRegex(nextName)}$`, $options: 'i' } }],
  });
  if (duplicateDept) {
    throw new AppError('Another department with this name or code already exists.', 409);
  }

  department.name = nextName;
  department.code = nextCode;
  if (description !== undefined) department.description = String(description).trim();
  if (headName !== undefined) department.headName = String(headName).trim();
  if (contactEmail !== undefined) {
    department.contactEmail = String(contactEmail).trim()
      ? validateEmail(contactEmail, 'contact email')
      : '';
  }
  if (contactPhone !== undefined) department.contactPhone = String(contactPhone).trim();

  const deptUser = await User.findOne({ departmentId: department._id, role: 'department' }).select('+tokenVersion');
  if (deptUser && (accountName !== undefined || accountEmail !== undefined)) {
    if (accountName !== undefined && String(accountName).trim()) {
      deptUser.name = String(accountName).trim();
    }
    if (accountEmail !== undefined && String(accountEmail).trim()) {
      const normalizedAccountEmail = validateEmail(accountEmail, 'department account email');
      if (normalizedAccountEmail !== deptUser.email) {
        const emailTaken = await User.findOne({ email: normalizedAccountEmail, _id: { $ne: deptUser._id } });
        if (emailTaken) {
          throw new AppError('Department login email is already registered to another user.', 409);
        }
        deptUser.email = normalizedAccountEmail;
        deptUser.tokenVersion = (deptUser.tokenVersion || 0) + 1;
      }
    }
    await deptUser.save();
  }

  await department.save();

  const deptUsers = await User.find({ role: 'department', departmentId: department._id }).lean();
  for (const du of deptUsers) {
    await notifyUser({
      senderId: req.user._id,
      senderRole: 'admin',
      recipientId: du._id,
      recipientRole: 'department',
      recipientEmail: du.email,
      recipientName: du.name,
      departmentId: department._id,
      title: `Department Details Updated (${department.code})`,
      message: `Department profile for ${department.name} (${department.code}) has been updated by System Administration.`,
      type: 'system',
      category: 'Department',
      relatedModel: 'Department',
      relatedId: department._id,
      template: 'adminDepartmentEmail',
      templateData: { departmentName: department.name, departmentCode: department.code },
      sendEmail: true,
    });
  }

  await logAudit({
    user: req.user,
    action: 'DEPARTMENT_UPDATED',
    recordType: 'Department',
    recordId: department._id,
    details: { name: department.name, code: department.code, accountEmail: deptUser?.email || null },
    req,
  });

  res.json({
    success: true,
    message: 'Department updated successfully.',
    department,
    departmentAccount: deptUser ? { id: deptUser._id, name: deptUser.name, email: deptUser.email } : null,
  });
});

const deleteDepartment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const department = await Department.findById(id);
  if (!department) throw new AppError('Department not found.', 404);

  const [sets, uploads, templates, deptUserIds] = await Promise.all([
    PaperSet.find({ departmentId: id }).select('pdfPath').lean(),
    QuestionBankUpload.find({ departmentId: id }).select('fileName').lean(),
    QuestionBankTemplate.find({ departmentId: id }).select('filePath').lean(),
    User.find({ departmentId: id }).distinct('_id'),
  ]);

  for (const s of sets) {
    if (s.pdfPath) safeUnlink(s.pdfPath);
  }
  const uploadDir = path.join(__dirname, '..', 'uploads', 'question-banks');
  for (const u of uploads) {
    if (u.fileName) safeUnlink(path.join(uploadDir, u.fileName));
  }
  for (const t of templates) {
    if (t.filePath) safeUnlink(t.filePath);
  }

  await Promise.all([
    PaperSet.deleteMany({ departmentId: id }),
    PaperBatch.deleteMany({ departmentId: id }),
    PaperPatternAssignment.deleteMany({ departmentId: id }),
    PaperPatternVersion.deleteMany({ departmentId: id }),
    PaperPattern.deleteMany({ departmentId: id }),
    Question.deleteMany({ departmentId: id }),
    QuestionImportError.deleteMany({ departmentId: id }),
    QuestionBankUpload.deleteMany({ departmentId: id }),
    QuestionBankTemplate.deleteMany({ departmentId: id }),
    Syllabus.deleteMany({ departmentId: id }),
    TeacherSubjectAssignment.deleteMany({ departmentId: id }),
    TeacherQualification.deleteMany({ departmentId: id }),
    TeacherApproval.deleteMany({ departmentId: id }),
    Notification.deleteMany({
      $or: [
        { departmentId: id },
        ...(deptUserIds.length ? [{ recipientId: { $in: deptUserIds } }, { senderId: { $in: deptUserIds } }] : []),
      ],
    }),
    NotificationSchedule.deleteMany({
      $or: [
        { departmentId: id },
        ...(deptUserIds.length ? [{ createdBy: { $in: deptUserIds } }] : []),
      ],
    }),
    deptUserIds.length ? NotificationPreference.deleteMany({ userId: { $in: deptUserIds } }) : Promise.resolve(),
    EmailLog.deleteMany({ departmentId: id }),
    Subject.deleteMany({ departmentId: id }),
    User.deleteMany({ departmentId: id }),
    Department.deleteOne({ _id: id }),
  ]);

  await logAudit({
    user: req.user,
    action: 'DEPARTMENT_DELETED',
    recordType: 'Department',
    recordId: department._id,
    details: { name: department.name, code: department.code, removedUsers: deptUserIds.length },
    req,
  });

  res.json({
    success: true,
    message: `Department "${department.name} (${department.code})" and all associated records deleted permanently.`,
  });
});

const toggleDepartmentStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const department = await Department.findById(id);
  if (!department) throw new AppError('Department not found.', 404);

  department.isActive = !department.isActive;
  await department.save();

  const statusLabel = department.isActive ? 'Activated' : 'Deactivated';
  const deptUsers = await User.find({ role: 'department', departmentId: department._id }).lean();
  for (const du of deptUsers) {
    await notifyUser({
      senderId: req.user._id,
      senderRole: 'admin',
      recipientId: du._id,
      recipientRole: 'department',
      recipientEmail: du.email,
      recipientName: du.name,
      departmentId: department._id,
      title: `Department Account ${statusLabel} (${department.code})`,
      message: `Your department account for ${department.name} (${department.code}) has been ${statusLabel.toLowerCase()} by System Administration.`,
      type: 'system',
      category: 'Department',
      priority: 'high',
      relatedModel: 'Department',
      relatedId: department._id,
      template: 'adminDepartmentEmail',
      templateData: { departmentName: department.name, departmentCode: department.code },
      sendEmail: true,
    });
  }

  await logAudit({
    user: req.user,
    action: department.isActive ? 'DEPARTMENT_ACTIVATED' : 'DEPARTMENT_DEACTIVATED',
    recordType: 'Department',
    recordId: department._id,
    req,
  });

  res.json({
    success: true,
    message: `Department ${department.isActive ? 'activated' : 'deactivated'}.`,
    department,
  });
});

const resetDepartmentAccess = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { newPassword } = req.body;
  validateStrongPassword(newPassword, 'New password');

  const deptUser = await User.findOne({ departmentId: id, role: 'department' }).select('+passwordHash +tokenVersion');
  if (!deptUser) throw new AppError('Department account not found.', 404);

  deptUser.passwordHash = await User.hashPassword(newPassword);
  deptUser.accountStatus = 'active';
  deptUser.failedLoginAttempts = 0;
  deptUser.lockUntil = null;
  deptUser.tokenVersion = (deptUser.tokenVersion || 0) + 1;
  await deptUser.save();

  await notifyUser({
    recipientId: deptUser._id,
    recipientEmail: deptUser.email,
    departmentId: id,
    title: 'Department Access Reset',
    message: 'Your department account password has been reset by the System Administrator.',
    type: 'system',
    sendEmail: true,
  });

  await logAudit({
    user: req.user,
    action: 'DEPARTMENT_ACCESS_RESET',
    recordType: 'User',
    recordId: deptUser._id,
    req,
  });

  res.json({ success: true, message: 'Department access password reset successfully.' });
});

const getGlobalSettings = asyncHandler(async (_req, res) => {
  let settings = await SystemSetting.findOne({ key: 'global' });
  if (!settings) {
    settings = await SystemSetting.create({ key: 'global' });
  }
  res.json({ success: true, settings });
});

const updateGlobalSettings = asyncHandler(async (req, res) => {
  const updates = req.body;
  const settings = await SystemSetting.findOneAndUpdate(
    { key: 'global' },
    { ...updates, updatedBy: req.user._id },
    { new: true, upsert: true }
  );

  await logAudit({
    user: req.user,
    action: 'GLOBAL_SETTINGS_UPDATED',
    recordType: 'SystemSetting',
    recordId: settings._id,
    req,
  });

  res.json({ success: true, message: 'Global settings updated.', settings });
});

const getAuditLogs = asyncHandler(async (req, res) => {
  const { page = 1, limit = 30, action, role } = req.query;
  const filter = {};
  if (action) filter.action = { $regex: escapeRegex(action), $options: 'i' };
  if (role) filter.role = role;

  const skip = (Number(page) - 1) * Number(limit);
  const [logs, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(Number(limit)).lean(),
    AuditLog.countDocuments(filter),
  ]);

  res.json({ success: true, logs, total, page: Number(page), pages: Math.ceil(total / Number(limit)) });
});

const createBackup = asyncHandler(async (req, res) => {
  const backup = await createDatabaseBackup(req.user._id);
  await logAudit({
    user: req.user,
    action: 'DATABASE_BACKUP_CREATED',
    recordType: 'System',
    details: { fileName: backup.fileName, counts: backup.counts },
    req,
  });
  res.status(201).json({ success: true, message: 'Database backup created successfully.', backup });
});

const getBackups = asyncHandler(async (_req, res) => {
  const backups = listDatabaseBackups();
  res.json({ success: true, backups });
});

const restoreBackup = asyncHandler(async (req, res) => {
  const { fileName } = req.body;
  const result = await restoreDatabaseBackup(fileName);
  await logAudit({
    user: req.user,
    action: 'DATABASE_BACKUP_RESTORED',
    recordType: 'System',
    details: { fileName: result.fileName, restoredCounts: result.restoredCounts },
    req,
  });
  res.json({ success: true, message: 'Database restored from backup.', result });
});

module.exports = {
  getDashboardStats,
  getDepartments,
  createDepartment,
  updateDepartment,
  deleteDepartment,
  toggleDepartmentStatus,
  resetDepartmentAccess,
  getGlobalSettings,
  updateGlobalSettings,
  getAuditLogs,
  createBackup,
  getBackups,
  restoreBackup,
};
