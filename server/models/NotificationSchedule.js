const mongoose = require('mongoose');

const notificationScheduleSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    category: { type: String, default: 'Announcements' },
    priority: { type: String, enum: ['normal', 'high', 'urgent'], default: 'normal' },
    senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    senderRole: { type: String, enum: ['admin', 'department'], required: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    targetRole: { type: String, enum: ['department', 'teacher', 'all'], default: 'teacher' },
    targetUserIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    scheduledFor: { type: Date, required: true },
    recurrence: { type: String, enum: ['once', 'daily', 'weekly'], default: 'once' },
    status: { type: String, enum: ['pending', 'sent', 'cancelled'], default: 'pending' },
    sentAt: { type: Date, default: null },
  },
  { timestamps: true }
);

notificationScheduleSchema.index({ status: 1, scheduledFor: 1 });

module.exports = mongoose.model('NotificationSchedule', notificationScheduleSchema);
