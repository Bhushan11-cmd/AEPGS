const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const EmailLog = require('../models/EmailLog');
const EmailTemplate = require('../models/EmailTemplate');
const NotificationPreference = require('../models/NotificationPreference');
const NotificationSchedule = require('../models/NotificationSchedule');
const TeacherSubjectAssignment = require('../models/TeacherSubjectAssignment');
const User = require('../models/User');
const Department = require('../models/Department');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { verifyEmailConfiguration } = require('../config/mailer');
const { sendEmail, retryFailedEmailLog } = require('../services/emailService');
const { renderEmailTemplate, DEFAULT_TEMPLATE_DEFINITIONS } = require('../services/emailTemplateService');
const { notifyUser } = require('../services/notificationService');
const { escapeRegex } = require('../middleware/security');
const { EMAIL_REGEX } = require('../utils/validators');

const hasHeaderInjection = (val = '') => /[\r\n]/.test(String(val));

const sanitizeHtmlContent = (html = '') =>
  String(html)
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?>[\s\S]*?<\/object>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');

const parseArrayField = (val) => {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [val];
    } catch {
      return val.split(',').map((s) => s.trim()).filter(Boolean);
    }
  }
  return [];
};

const getMyNotifications = asyncHandler(async (req, res) => {
  const { category, search, sort = 'desc' } = req.query;
  const filter = { recipientId: req.user._id, clearedAt: null };
  if (req.user.role !== 'admin' && req.user.departmentId) {
    filter.$or = [{ departmentId: req.user.departmentId }, { departmentId: null }];
  }
  if (category) filter.category = category;
  if (search) {
    const safe = escapeRegex(search);
    filter.$and = [
      {
        $or: [
          { title: { $regex: safe, $options: 'i' } },
          { message: { $regex: safe, $options: 'i' } },
        ],
      },
    ];
  }

  const sortOrder = sort === 'asc' ? 1 : -1;
  const [notifications, unreadCount] = await Promise.all([
    Notification.find(filter)
      .populate('subjectId', 'name code')
      .sort({ createdAt: sortOrder })
      .limit(100)
      .lean(),
    Notification.countDocuments({ recipientId: req.user._id, isRead: false, clearedAt: null }),
  ]);

  res.json({ success: true, notifications, unreadCount });
});

const getUnreadCount = asyncHandler(async (req, res) => {
  const unreadCount = await Notification.countDocuments({ recipientId: req.user._id, isRead: false, clearedAt: null });
  res.json({ success: true, unreadCount });
});

const markAsRead = asyncHandler(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    throw new AppError('Invalid notification ID.', 400);
  }
  const updated = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipientId: req.user._id, clearedAt: null },
    { isRead: true },
    { new: true }
  );
  if (!updated) throw new AppError('Notification not found.', 404);
  res.json({ success: true, notification: updated });
});

const markAsUnread = asyncHandler(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    throw new AppError('Invalid notification ID.', 400);
  }
  const updated = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipientId: req.user._id, clearedAt: null },
    { isRead: false },
    { new: true }
  );
  if (!updated) throw new AppError('Notification not found.', 404);
  res.json({ success: true, notification: updated });
});

const markAllAsRead = asyncHandler(async (req, res) => {
  await Notification.updateMany({ recipientId: req.user._id, isRead: false, clearedAt: null }, { isRead: true });
  res.json({ success: true, message: 'All notifications marked as read.' });
});

const deleteNotification = asyncHandler(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    throw new AppError('Invalid notification ID.', 400);
  }
  const cleared = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipientId: req.user._id, clearedAt: null },
    { $set: { clearedAt: new Date() } },
    { new: true }
  );
  if (!cleared) throw new AppError('Notification not found or access denied.', 404);
  const unreadCount = await Notification.countDocuments({ recipientId: req.user._id, isRead: false, clearedAt: null });
  res.json({ success: true, message: 'Notification removed.', unreadCount });
});

const clearAllNotifications = asyncHandler(async (req, res) => {
  const result = await Notification.updateMany(
    { recipientId: req.user._id, clearedAt: null },
    { $set: { clearedAt: new Date() } }
  );
  res.json({
    success: true,
    clearedCount: result.modifiedCount || 0,
    unreadCount: 0,
    message: `Cleared ${result.modifiedCount || 0} notification(s).`,
  });
});

const clearSelectedNotifications = asyncHandler(async (req, res) => {
  const { notificationIds } = req.body;
  if (!Array.isArray(notificationIds) || notificationIds.length === 0) {
    throw new AppError('Please select at least one notification to clear.', 400);
  }
  const invalidIds = notificationIds.filter((id) => !mongoose.Types.ObjectId.isValid(id));
  if (invalidIds.length > 0) {
    throw new AppError('One or more notification IDs are invalid.', 400);
  }
  const result = await Notification.updateMany(
    { _id: { $in: notificationIds }, recipientId: req.user._id, clearedAt: null },
    { $set: { clearedAt: new Date() } }
  );
  const unreadCount = await Notification.countDocuments({ recipientId: req.user._id, isRead: false, clearedAt: null });
  res.json({
    success: true,
    clearedCount: result.modifiedCount || 0,
    unreadCount,
    message: `Cleared ${result.modifiedCount || 0} selected notification(s).`,
  });
});

const getEmailLogs = asyncHandler(async (req, res) => {
  const { status, search, recipient, fromDate, toDate } = req.query;
  const baseFilter = req.user.role === 'admin' ? {} : { departmentId: req.user.departmentId };
  const filter = { ...baseFilter };
  if (status && ['queued', 'sending', 'sent', 'retrying', 'logged_dev', 'failed', 'pending', 'retry_scheduled'].includes(status)) {
    filter.status = status;
  }
  if (recipient) {
    filter.recipientEmail = { $regex: escapeRegex(recipient), $options: 'i' };
  }
  if (fromDate || toDate) {
    filter.createdAt = {};
    if (fromDate) filter.createdAt.$gte = new Date(fromDate);
    if (toDate) {
      const end = new Date(toDate);
      end.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
  }
  if (search) {
    const safe = escapeRegex(search);
    filter.$or = [
      { recipientEmail: { $regex: safe, $options: 'i' } },
      { subject: { $regex: safe, $options: 'i' } },
      { messageId: { $regex: safe, $options: 'i' } },
    ];
  }

  const [logs, total, sent, failed, pendingOrDev, totalNotifications, unreadNotifications] = await Promise.all([
    EmailLog.find(filter)
      .populate('senderId', 'name email role')
      .populate('notificationId', 'category priority')
      .sort({ createdAt: -1 })
      .limit(150)
      .lean(),
    EmailLog.countDocuments(baseFilter),
    EmailLog.countDocuments({ ...baseFilter, status: 'sent' }),
    EmailLog.countDocuments({ ...baseFilter, status: 'failed' }),
    EmailLog.countDocuments({ ...baseFilter, status: { $in: ['queued', 'sending', 'retrying', 'logged_dev', 'pending', 'retry_scheduled'] } }),
    Notification.countDocuments(baseFilter),
    Notification.countDocuments({ ...baseFilter, isRead: false }),
  ]);

  res.json({
    success: true,
    summary: {
      total,
      sent,
      failed,
      pendingOrDev,
      totalNotifications,
      unreadNotifications,
    },
    logs,
  });
});

const resolveRecipients = async ({
  actor,
  targetRole,
  targetScope,
  recipientGroups = [],
  departmentId,
  departmentIds = [],
  subjectId,
  subjectIds = [],
  recipientIds = [],
}) => {
  const groups = new Set(parseArrayField(recipientGroups));
  if (groups.size === 0) {
    const scope = targetScope || targetRole;
    if (scope === 'departments' || scope === 'department') groups.add('department');
    else if (scope === 'all_teachers' || scope === 'teacher') groups.add('teacher');
    else if (scope === 'admin') groups.add('admin');
    else if (scope === 'all') groups.add('all');
    else if (scope === 'subject_teachers') groups.add('subject_teachers');
    else if (scope === 'specific_users') groups.add('specific_users');
    else groups.add('teacher');
  }

  const baseActive = { accountStatus: 'active', approvalStatus: 'approved' };
  const deptIds = parseArrayField(departmentIds);
  if (departmentId && !deptIds.includes(String(departmentId))) deptIds.push(String(departmentId));
  const subjIds = parseArrayField(subjectIds);
  if (subjectId && !subjIds.includes(String(subjectId))) subjIds.push(String(subjectId));
  const recIds = parseArrayField(recipientIds);

  const userMap = new Map();
  const addUsers = (list) => {
    for (const u of list) {
      if (u?.email) userMap.set(u.email.toLowerCase().trim(), u);
    }
  };

  if (groups.has('admin') || (groups.has('all') && actor.role === 'admin')) {
    const admins = await User.find({ ...baseActive, role: 'admin' }).select('name email role departmentId employeeId').lean();
    addUsers(admins);
  }

  if (groups.has('department') || groups.has('all')) {
    const deptFilter = { ...baseActive, role: 'department' };
    if (actor.role === 'department') deptFilter.departmentId = actor.departmentId;
    else if (deptIds.length > 0 && !groups.has('all')) deptFilter.departmentId = { $in: deptIds };
    const depts = await User.find(deptFilter).select('name email role departmentId employeeId').lean();
    addUsers(depts);
  }

  if (groups.has('teacher') || groups.has('all')) {
    const teacherFilter = { ...baseActive, role: 'teacher' };
    if (actor.role === 'department') teacherFilter.departmentId = actor.departmentId;
    else if (deptIds.length > 0 && !groups.has('all')) teacherFilter.departmentId = { $in: deptIds };
    const teachers = await User.find(teacherFilter).select('name email role departmentId employeeId').lean();
    addUsers(teachers);
  }

  if (groups.has('subject_teachers') && subjIds.length > 0) {
    const assigns = await TeacherSubjectAssignment.find({
      subjectId: { $in: subjIds },
      status: 'active',
      ...(actor.role === 'department' ? { departmentId: actor.departmentId } : {}),
    })
      .select('teacherId')
      .lean();
    const tIds = assigns.map((a) => a.teacherId);
    if (tIds.length > 0) {
      const sTeachers = await User.find({ ...baseActive, role: 'teacher', _id: { $in: tIds } })
        .select('name email role departmentId employeeId')
        .lean();
      addUsers(sTeachers);
    }
  }

  if (groups.has('specific_users') && recIds.length > 0) {
    const specFilter = { ...baseActive, _id: { $in: recIds } };
    if (actor.role === 'department') specFilter.departmentId = actor.departmentId;
    const specUsers = await User.find(specFilter).select('name email role departmentId employeeId').lean();
    addUsers(specUsers);
  }

  return Array.from(userMap.values());
};

const searchEligibleRecipients = asyncHandler(async (req, res) => {
  const { search = '', role = '', departmentId = '', subjectId = '' } = req.query;
  const filter = { accountStatus: 'active', approvalStatus: 'approved' };

  if (req.user.role === 'department') {
    filter.departmentId = req.user.departmentId;
    filter.role = { $in: ['department', 'teacher'] };
  } else if (departmentId) {
    filter.departmentId = departmentId;
  }

  if (role && ['admin', 'department', 'teacher'].includes(role)) {
    if (req.user.role === 'department' && role === 'admin') {
      return res.json({ success: true, users: [] });
    }
    filter.role = role;
  }

  if (subjectId) {
    const assigns = await TeacherSubjectAssignment.find({
      subjectId,
      status: 'active',
      ...(req.user.role === 'department' ? { departmentId: req.user.departmentId } : {}),
    })
      .select('teacherId')
      .lean();
    filter._id = { $in: assigns.map((a) => a.teacherId) };
    filter.role = 'teacher';
  }

  const [users, depts, assignments] = await Promise.all([
    User.find(filter)
      .select('name email employeeId role departmentId')
      .sort({ role: 1, name: 1 })
      .limit(200)
      .lean(),
    Department.find().select('name code').lean(),
    TeacherSubjectAssignment.find({
      status: 'active',
      ...(req.user.role === 'department' ? { departmentId: req.user.departmentId } : {}),
    })
      .populate('subjectId', 'name code')
      .lean(),
  ]);

  const deptMap = new Map(depts.map((d) => [String(d._id), d]));
  const subjByTeacher = new Map();
  for (const a of assignments) {
    if (!a.subjectId) continue;
    const key = String(a.teacherId);
    const list = subjByTeacher.get(key) || [];
    list.push({ _id: a.subjectId._id, name: a.subjectId.name, code: a.subjectId.code });
    subjByTeacher.set(key, list);
  }

  let enriched = users.map((u) => {
    const dept = u.departmentId ? deptMap.get(String(u.departmentId)) : null;
    return {
      _id: u._id,
      userId: u.employeeId || String(u._id),
      employeeId: u.employeeId || '',
      name: u.name,
      email: u.email,
      role: u.role,
      departmentId: u.departmentId || null,
      departmentName: dept?.name || (u.role === 'admin' ? 'System Administration' : ''),
      departmentCode: dept?.code || '',
      subjects: u.role === 'teacher' ? subjByTeacher.get(String(u._id)) || [] : [],
    };
  });

  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    enriched = enriched.filter(
      (u) =>
        u.name?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        String(u.userId).toLowerCase().includes(q) ||
        String(u._id).toLowerCase().includes(q) ||
        u.role?.toLowerCase().includes(q) ||
        u.departmentName?.toLowerCase().includes(q) ||
        u.departmentCode?.toLowerCase().includes(q) ||
        u.subjects.some((s) => s.name?.toLowerCase().includes(q) || s.code?.toLowerCase().includes(q))
    );
  }

  res.json({ success: true, users: enriched });
});

const sendTargetedNotification = asyncHandler(async (req, res) => {
  const {
    title,
    message,
    htmlContent = '',
    type = 'announcement',
    category = 'Announcements',
    priority = 'normal',
    targetRole = 'teacher',
    targetScope = '',
    recipientGroups = [],
    departmentId = null,
    departmentIds = [],
    subjectId = null,
    subjectIds = [],
    recipientIds = [],
    customEmails = [],
    sendEmail: shouldSendEmail = true,
  } = req.body;

  if (!title?.trim() || !message?.trim()) {
    throw new AppError('Notification title and message are required.', 400);
  }
  if (hasHeaderInjection(title)) {
    throw new AppError('Invalid characters in email subject/title.', 400);
  }

  const parsedCustomEmails = parseArrayField(customEmails).map((e) => String(e).toLowerCase().trim()).filter(Boolean);
  const invalidCustom = parsedCustomEmails.filter((e) => hasHeaderInjection(e) || !EMAIL_REGEX.test(e));
  if (invalidCustom.length > 0) {
    throw new AppError(`Invalid email address(es): ${invalidCustom.join(', ')}`, 400);
  }

  const groups = parseArrayField(recipientGroups);
  const dbRecipients =
    groups.length === 1 && groups[0] === 'custom'
      ? []
      : await resolveRecipients({
          actor: req.user,
          targetRole,
          targetScope,
          recipientGroups: groups.filter((g) => g !== 'custom'),
          departmentId,
          departmentIds,
          subjectId,
          subjectIds,
          recipientIds,
        });

  // Deduplicate combined DB recipients + custom emails by lowercase email
  const combinedMap = new Map();
  for (const r of dbRecipients) {
    if (r.email) combinedMap.set(r.email.toLowerCase().trim(), { ...r, isCustom: false });
  }
  for (const ce of parsedCustomEmails) {
    if (!combinedMap.has(ce)) {
      combinedMap.set(ce, { email: ce, name: ce.split('@')[0], isCustom: true });
    }
  }

  const recipients = Array.from(combinedMap.values());
  if (recipients.length === 0) {
    throw new AppError('No eligible active recipients or valid custom email addresses selected.', 400);
  }

  const sanitizedHtml = htmlContent && String(htmlContent).trim() ? sanitizeHtmlContent(htmlContent) : '';
  const attachments = Array.isArray(req.files)
    ? req.files.map((f) => ({ filename: f.originalname, path: f.path }))
    : [];
  const allowEmail = shouldSendEmail !== false && shouldSendEmail !== 'false';

  const deptMap = new Map();
  const depts = await Department.find().select('name code').lean();
  depts.forEach((d) => deptMap.set(String(d._id), d));

  const successfulRecipients = [];
  const failedRecipients = [];

  for (const r of recipients) {
    const dept = r.departmentId ? deptMap.get(String(r.departmentId)) : null;
    if (!r.isCustom && r._id) {
      const notif = await notifyUser({
        senderId: req.user._id,
        senderRole: req.user.role,
        recipientId: r._id,
        recipientRole: r.role,
        recipientEmail: r.email,
        recipientName: r.name,
        departmentId: r.departmentId,
        subjectId: subjectId || null,
        title: title.trim(),
        message: message.trim(),
        type,
        category,
        priority,
        relatedModel: 'Announcement',
        template: r.role === 'department' && req.user.role === 'admin' ? 'adminDepartmentEmail' : 'welcomeEmail',
        templateData: {
          departmentName: dept?.name || 'Academic Department',
          departmentCode: dept?.code || '',
          ...(sanitizedHtml ? { customHtml: sanitizedHtml } : {}),
        },
        sendEmail: allowEmail,
        attachments,
      });
      if (allowEmail && notif?.emailDeliveryStatus === 'failed') {
        failedRecipients.push({ email: r.email, error: notif.emailError || 'Delivery failed' });
      } else {
        successfulRecipients.push(r.email);
      }
    } else if (allowEmail) {
      const log = await sendEmail({
        senderId: req.user._id,
        recipientEmail: r.email,
        recipientName: r.name,
        departmentId: req.user.departmentId || null,
        template: 'adminDepartmentEmail',
        templateData: {
          category,
          priority,
          departmentName: req.user.departmentId ? (deptMap.get(String(req.user.departmentId))?.name || 'Examportal') : 'Examportal',
          ...(sanitizedHtml ? { customHtml: sanitizedHtml } : {}),
        },
        title: title.trim(),
        message: message.trim(),
        relatedEntityType: 'CustomEmail',
        attachments,
      });
      if (log.status === 'failed') {
        failedRecipients.push({ email: r.email, error: log.errorMessage || 'Delivery failed' });
      } else {
        successfulRecipients.push(r.email);
      }
    }
  }

  res.json({
    success: true,
    message: `Processed ${recipients.length} recipient(s): ${successfulRecipients.length} succeeded, ${failedRecipients.length} failed.`,
    sentCount: successfulRecipients.length,
    failedCount: failedRecipients.length,
    successfulRecipients,
    failedRecipients,
  });
});

const sendAnnouncement = asyncHandler(async (req, res) => {
  return sendTargetedNotification(req, res);
});

const scheduleNotification = asyncHandler(async (req, res) => {
  const {
    title,
    message,
    category = 'Examination',
    priority = 'normal',
    targetRole = 'teacher',
    departmentId = null,
    subjectId = null,
    targetUserIds = [],
    scheduledFor,
    recurrence = 'once',
  } = req.body;

  if (!title?.trim() || !message?.trim() || !scheduledFor) {
    throw new AppError('Title, message, and scheduled date/time are required.', 400);
  }

  const schedule = await NotificationSchedule.create({
    title: title.trim(),
    message: message.trim(),
    category,
    priority,
    senderId: req.user._id,
    senderRole: req.user.role,
    departmentId: req.user.role === 'department' ? req.user.departmentId : departmentId || null,
    subjectId: subjectId || null,
    targetRole: req.user.role === 'department' ? 'teacher' : targetRole,
    targetUserIds: Array.isArray(targetUserIds) ? targetUserIds : [],
    scheduledFor: new Date(scheduledFor),
    recurrence,
    status: 'pending',
  });

  res.status(201).json({ success: true, message: 'Notification scheduled.', schedule });
});

const getScheduledNotifications = asyncHandler(async (req, res) => {
  const filter = req.user.role === 'admin' ? {} : { departmentId: req.user.departmentId };
  const schedules = await NotificationSchedule.find(filter).sort({ scheduledFor: 1 }).limit(50).lean();
  res.json({ success: true, schedules });
});

const cancelScheduledNotification = asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id };
  if (req.user.role === 'department') filter.departmentId = req.user.departmentId;

  const schedule = await NotificationSchedule.findOne(filter);
  if (!schedule) throw new AppError('Scheduled notification not found.', 404);
  if (schedule.status !== 'pending') {
    throw new AppError(`Cannot cancel a schedule in "${schedule.status}" status.`, 400);
  }
  schedule.status = 'cancelled';
  await schedule.save();
  res.json({ success: true, message: 'Scheduled notification cancelled.', schedule });
});

const getPreferences = asyncHandler(async (req, res) => {
  let pref = await NotificationPreference.findOne({ userId: req.user._id }).lean();
  if (!pref) {
    pref = await NotificationPreference.create({ userId: req.user._id });
  }
  res.json({ success: true, preferences: pref });
});

const updatePreferences = asyncHandler(async (req, res) => {
  const allowed = ['emailEnabled', 'inAppEnabled', 'paperPattern', 'questionBank', 'syllabus', 'examination', 'announcements', 'system'];
  const updates = {};
  for (const k of allowed) {
    if (typeof req.body[k] === 'boolean') updates[k] = req.body[k];
  }
  const preferences = await NotificationPreference.findOneAndUpdate(
    { userId: req.user._id },
    { $set: updates },
    { upsert: true, new: true }
  );
  res.json({ success: true, message: 'Notification preferences saved.', preferences });
});

const getEmailTemplates = asyncHandler(async (_req, res) => {
  const dbTemplates = await EmailTemplate.find().sort({ key: 1 }).lean();
  const dbMap = new Map(dbTemplates.map((t) => [t.key, t]));

  const merged = Object.values(DEFAULT_TEMPLATE_DEFINITIONS).map((def) => {
    const custom = dbMap.get(def.key);
    return custom ? { ...def, ...custom, customized: true } : { ...def, isActive: true, customized: false };
  });

  for (const t of dbTemplates) {
    if (!DEFAULT_TEMPLATE_DEFINITIONS[t.key]) merged.push({ ...t, customized: true });
  }

  res.json({ success: true, templates: merged });
});

const saveEmailTemplate = asyncHandler(async (req, res) => {
  const { key, name, category, subjectTemplate, htmlTemplate, textTemplate, isActive } = req.body;
  if (!key || !subjectTemplate || !htmlTemplate) {
    throw new AppError('Template key, subjectTemplate, and htmlTemplate are required.', 400);
  }
  const tpl = await EmailTemplate.findOneAndUpdate(
    { key: key.trim() },
    {
      key: key.trim(),
      name: name || key.trim(),
      category: category || 'System',
      subjectTemplate,
      htmlTemplate,
      textTemplate: textTemplate || '',
      isActive: isActive !== false,
      updatedBy: req.user._id,
    },
    { upsert: true, new: true }
  );
  res.json({ success: true, message: 'Email template saved.', template: tpl });
});

const restoreDefaultTemplate = asyncHandler(async (req, res) => {
  const { key } = req.params;
  await EmailTemplate.deleteOne({ key });
  res.json({ success: true, message: `Template "${key}" restored to default.` });
});

const previewEmail = asyncHandler(async (req, res) => {
  const { template = 'welcomeEmail', title, message, templateData = {} } = req.body;
  const rendered = await renderEmailTemplate(template, {
    recipientName: 'Prof. Anita Sharma',
    teacherName: 'Prof. Anita Sharma',
    departmentName: 'Computer Science',
    subjectName: 'Database Management Systems',
    subjectCode: 'CS301',
    patternName: 'End-Semester 60M Pattern',
    questionBankName: 'DBMS Question Bank v1.0',
    totalMarks: 60,
    duration: '150 Minutes',
    title: title || 'Sample Notification Preview',
    message: message || 'This is a live preview of the email notification.',
    ...templateData,
  });
  res.json({ success: true, preview: rendered });
});

const testEmailSystem = asyncHandler(async (req, res) => {
  const providerStatus = await verifyEmailConfiguration();
  const targetEmail = (req.body?.testEmail || req.user.email || '').trim();

  if (!providerStatus.configured || !providerStatus.verified) {
    return res.status(400).json({
      success: false,
      provider: providerStatus,
      smtp: providerStatus,
      message: providerStatus.message,
    });
  }

  const log = await sendEmail({
    senderId: req.user._id,
    recipientEmail: targetEmail,
    recipientId: req.user._id,
    recipientName: req.user.name,
    template: 'welcomeEmail',
    title: 'Email Provider & Notification System Test',
    message: 'This is a verification email triggered from the Portal to confirm live email provider connectivity and delivery acceptance.',
    ctaUrl: `/${req.user.role}`,
    relatedEntityType: 'System',
  });

  if (log.status !== 'sent') {
    return res.status(400).json({
      success: false,
      provider: providerStatus,
      smtp: providerStatus,
      emailLog: log,
      message: `Email provider test failed: ${log.errorMessage || 'Email request was not accepted by email provider.'}`,
    });
  }

  const endpointDesc =
    providerStatus.provider === 'brevo'
      ? 'Brevo HTTPS API v3 (port 443)'
      : providerStatus.provider === 'sendgrid'
      ? 'SendGrid HTTPS API (port 443)'
      : `${providerStatus.host}:${providerStatus.port}`;

  res.json({
    success: true,
    provider: providerStatus,
    smtp: providerStatus,
    emailLog: log,
    message: `Test email accepted by provider (${endpointDesc}) for ${targetEmail}. Response: ${log.smtpResponse || '202 Accepted'}`,
  });
});

const retryEmailLog = asyncHandler(async (req, res) => {
  const log = await retryFailedEmailLog(req.params.id);
  if (!log) throw new AppError('Email log entry not found.', 404);
  res.json({ success: true, emailLog: log });
});

const deleteEmailLog = asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id };
  if (req.user.role === 'department') filter.departmentId = req.user.departmentId;
  const deleted = await EmailLog.findOneAndDelete(filter);
  if (!deleted) throw new AppError('Email log entry not found.', 404);
  res.json({ success: true, message: 'Email log deleted.' });
});

const clearEmailLogs = asyncHandler(async (req, res) => {
  const filter = req.user.role === 'admin' ? {} : { departmentId: req.user.departmentId };
  const result = await EmailLog.deleteMany(filter);
  res.json({
    success: true,
    deletedCount: result.deletedCount || 0,
    message: `Cleared ${result.deletedCount || 0} email log(s).`,
  });
});

module.exports = {
  getMyNotifications,
  getUnreadCount,
  markAsRead,
  markAsUnread,
  markAllAsRead,
  deleteNotification,
  clearAllNotifications,
  clearSelectedNotifications,
  getEmailLogs,
  sendTargetedNotification,
  sendAnnouncement,
  scheduleNotification,
  getScheduledNotifications,
  cancelScheduledNotification,
  getPreferences,
  updatePreferences,
  getEmailTemplates,
  saveEmailTemplate,
  restoreDefaultTemplate,
  previewEmail,
  testEmailSystem,
  retryEmailLog,
  deleteEmailLog,
  clearEmailLogs,
  searchEligibleRecipients,
};
