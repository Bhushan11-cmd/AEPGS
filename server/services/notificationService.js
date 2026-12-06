const Notification = require('../models/Notification');
const NotificationPreference = require('../models/NotificationPreference');
const SystemSetting = require('../models/SystemSetting');
const Department = require('../models/Department');
const User = require('../models/User');
const { sendEmail } = require('./emailService');

const TYPE_TO_TEMPLATE = {
  teacher_registration: 'teacherApprovalEmail',
  teacher_approval: 'teacherApprovalEmail',
  account_status: 'teacherApprovalEmail',
  question_approval: 'questionReviewEmail',
  upload_status: 'questionReviewEmail',
  paper_submission: 'paperSubmissionEmail',
  paper_revision: 'paperApprovalEmail',
  paper_approval: 'paperApprovalEmail',
  pattern_assigned: 'paperPatternEmail',
  pattern_published: 'paperPatternEmail',
  pattern_updated: 'paperPatternEmail',
  pattern_deactivated: 'paperPatternEmail',
  template_assignment: 'questionBankEmail',
  subject_assignment: 'subjectAssignmentEmail',
  syllabus_published: 'syllabusEmail',
  password_reset: 'passwordResetEmail',
  security_event: 'passwordResetEmail',
  system: 'welcomeEmail',
};

const TYPE_TO_CATEGORY = {
  pattern_assigned: 'Paper Pattern',
  pattern_published: 'Paper Pattern',
  pattern_updated: 'Paper Pattern',
  pattern_deactivated: 'Paper Pattern',
  template_assignment: 'Question Bank',
  question_approval: 'Question Bank',
  upload_status: 'Question Bank',
  syllabus_published: 'Syllabus',
  exam_schedule: 'Examination',
  paper_submission: 'Examination',
  paper_revision: 'Examination',
  paper_approval: 'Examination',
  subject_assignment: 'Subject Assignment',
  teacher_registration: 'Department',
  teacher_approval: 'Department',
  account_status: 'Department',
  announcement: 'Announcements',
  password_reset: 'System',
  security_event: 'System',
  system: 'System',
};

const CATEGORY_TO_PREF_KEY = {
  'Paper Pattern': 'paperPattern',
  'Question Bank': 'questionBank',
  Syllabus: 'syllabus',
  Examination: 'examination',
  Announcements: 'announcements',
  System: 'system',
};

const CATEGORY_ALIASES = {
  Announcement: 'Announcements',
};

const MANDATORY_TYPES = new Set([
  'password_reset',
  'security_event',
  'account_status',
  'teacher_approval',
  'pattern_published',
]);

const resolveActionUrl = (type, role = '') => {
  if (type === 'teacher_registration') return '/department/approvals';
  if (type === 'teacher_approval' || type === 'account_status') return '/teacher';
  if (type === 'question_approval') return '/teacher/questions';
  if (type === 'upload_status') return '/department/questions';
  if (type === 'paper_submission') return '/department/papers';
  if (type === 'paper_revision' || type === 'paper_approval') return '/teacher/papers';
  if (type === 'subject_assignment' || type === 'syllabus_published') return '/teacher/subjects';
  if (type === 'template_assignment') return '/teacher/templates';
  if (type?.startsWith('pattern_')) return '/teacher/patterns';
  return role ? `/${role}` : '/login';
};

/**
 * Centralized notification dispatcher (in-app + email via Nodemailer).
 */
const notifyUser = async ({
  senderId = null,
  senderRole = 'system',
  recipientId,
  recipientRole = '',
  recipientEmail = null,
  recipientName = null,
  departmentId = null,
  subjectId = null,
  title,
  message,
  type = 'system',
  category = '',
  priority = 'normal',
  relatedModel = '',
  relatedId = null,
  actionUrl = '',
  eventKey = '',
  template = '',
  templateData = {},
  sendEmail: shouldSendEmail = true,
  attachments = [],
}) => {
  let notification = null;
  let userDoc = null;

  if (recipientId && (!recipientName || !recipientEmail || !recipientRole || !templateData?.teacherId)) {
    userDoc = await User.findById(recipientId).select('name email role departmentId employeeId').lean();
  }

  const finalDeptId = departmentId || userDoc?.departmentId || null;
  let deptName = templateData?.departmentName || '';
  if (finalDeptId && !deptName) {
    const deptDoc = await Department.findById(finalDeptId).select('name').lean();
    deptName = deptDoc?.name || '';
  }

  const emailTo = recipientEmail || userDoc?.email || '';
  const finalRole = recipientRole || userDoc?.role || '';
  const rawCategory = category || TYPE_TO_CATEGORY[type] || 'System';
  const finalCategory = CATEGORY_ALIASES[rawCategory] || rawCategory;
  const finalUrl = actionUrl || resolveActionUrl(type, finalRole);

  if (recipientId) {
    if (eventKey) {
      notification = await Notification.findOne({ recipientId, eventKey });
    }
    if (!notification) {
      notification = await Notification.create({
        senderId,
        senderRole,
        recipientId,
        recipientRole: finalRole,
        recipientEmail: emailTo,
        departmentId: departmentId || userDoc?.departmentId || null,
        subjectId,
        title,
        message,
        type,
        category: finalCategory,
        priority,
        relatedModel,
        relatedId,
        actionUrl: finalUrl,
        eventKey,
        emailDeliveryStatus: shouldSendEmail && emailTo ? 'pending' : 'disabled',
      });
    }
  }

  if (shouldSendEmail && emailTo) {
    const settings = await SystemSetting.findOne({ key: 'global' }).select('emailNotificationsEnabled').lean();
    if (settings && settings.emailNotificationsEnabled === false) {
      if (notification) {
        notification.emailDeliveryStatus = 'disabled';
        await notification.save();
      }
      return notification;
    }

    // Check user notification preferences unless this is a mandatory institutional/security alert
    if (recipientId && !MANDATORY_TYPES.has(type)) {
      const prefKey = CATEGORY_TO_PREF_KEY[finalCategory];
      const pref = await NotificationPreference.findOne({ userId: recipientId }).lean();
      if (pref && (pref.emailEnabled === false || (prefKey && pref[prefKey] === false))) {
        if (notification) {
          notification.emailDeliveryStatus = 'disabled';
          await notification.save();
        }
        return notification;
      }
    }

    const chosenTemplate =
      template ||
      (finalRole === 'department' && senderRole === 'admin' ? 'adminDepartmentEmail' : '') ||
      TYPE_TO_TEMPLATE[type] ||
      'welcomeEmail';

    const emailLog = await sendEmail({
      notificationId: notification?._id || null,
      senderId,
      recipientEmail: emailTo,
      recipientId,
      recipientName: recipientName || userDoc?.name || 'User',
      recipientRole: finalRole,
      departmentId: departmentId || userDoc?.departmentId || null,
      template: chosenTemplate,
      templateData: {
        category: finalCategory,
        priority,
        teacherName: recipientName || userDoc?.name || 'User',
        teacherEmail: emailTo,
        teacherId: userDoc?.employeeId || '',
        departmentName: deptName || 'Department',
        ...templateData,
      },
      title,
      message,
      ctaUrl: finalUrl,
      relatedEntityType: relatedModel,
      relatedEntityId: relatedId,
      eventKey,
      attachments,
    });

    if (notification && emailLog) {
      notification.emailDeliveryStatus = emailLog.status || 'logged_dev';
      notification.emailMessageId = emailLog.messageId || '';
      notification.emailError = emailLog.errorMessage || '';
      await notification.save();
    }
  }

  return notification;
};

/**
 * Fan-out notification to multiple recipients cleanly without one failure blocking others.
 */
const notifyMany = async (recipients = [], basePayload = {}) => {
  const results = [];
  for (const r of recipients) {
    try {
      const res = await notifyUser({
        ...basePayload,
        recipientId: r._id || r.recipientId,
        recipientEmail: r.email || r.recipientEmail,
        recipientName: r.name || r.recipientName,
        recipientRole: r.role || r.recipientRole || basePayload.recipientRole || '',
        departmentId: r.departmentId || basePayload.departmentId || null,
      });
      results.push({ ok: true, notification: res });
    } catch (err) {
      results.push({ ok: false, error: err.message });
    }
  }
  return results;
};

module.exports = { notifyUser, notifyMany };
