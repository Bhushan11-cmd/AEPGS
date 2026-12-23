const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    senderRole: { type: String, enum: ['admin', 'department', 'teacher', 'system'], default: 'system' },
    recipientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    recipientRole: { type: String, enum: ['admin', 'department', 'teacher', ''], default: '' },
    recipientEmail: { type: String, lowercase: true, trim: true, default: '' },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: [
        'Paper Pattern',
        'Question Bank',
        'Syllabus',
        'Examination',
        'Subject Assignment',
        'Department',
        'Announcements',
        'System',
      ],
      default: 'System',
    },
    priority: { type: String, enum: ['normal', 'high', 'urgent'], default: 'normal' },
    type: {
      type: String,
      enum: [
        'teacher_registration',
        'teacher_approval',
        'subject_assignment',
        'template_assignment',
        'question_approval',
        'upload_status',
        'paper_submission',
        'paper_revision',
        'paper_approval',
        'pattern_assigned',
        'pattern_published',
        'pattern_updated',
        'pattern_deactivated',
        'syllabus_published',
        'exam_schedule',
        'announcement',
        'account_status',
        'password_reset',
        'security_event',
        'system',
      ],
      default: 'system',
    },
    relatedModel: { type: String, default: '' },
    relatedId: { type: mongoose.Schema.Types.ObjectId, default: null },
    actionUrl: { type: String, default: '' },
    eventKey: { type: String, default: '' },
    emailDeliveryStatus: {
      type: String,
      enum: ['pending', 'processing', 'sent', 'logged_dev', 'failed', 'retry_scheduled', 'disabled'],
      default: 'pending',
    },
    emailMessageId: { type: String, default: '' },
    emailError: { type: String, default: '' },
    isRead: { type: Boolean, default: false },
    clearedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

notificationSchema.index({ recipientId: 1, clearedAt: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ recipientId: 1, eventKey: 1 });

module.exports = mongoose.model('Notification', notificationSchema);
