const mongoose = require('mongoose');

const attemptEntrySchema = new mongoose.Schema(
  {
    attempt: { type: Number, required: true },
    status: { type: String, required: true },
    smtpResponse: { type: String, default: '' },
    errorCode: { type: String, default: '' },
    errorMessage: { type: String, default: '' },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const emailLogSchema = new mongoose.Schema(
  {
    notificationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Notification', default: null },
    senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    recipientEmail: { type: String, required: true, lowercase: true, trim: true },
    recipientName: { type: String, default: '' },
    recipientRole: { type: String, default: '' },
    recipientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null },
    subject: { type: String, required: true },
    template: { type: String, default: 'welcomeEmail' },
    relatedEntityType: { type: String, default: '' },
    relatedEntityId: { type: mongoose.Schema.Types.ObjectId, default: null },
    eventKey: { type: String, default: '' },
    idempotencyKey: { type: String, default: '' },
    bodySummary: { type: String, default: '' },
    hasAttachment: { type: Boolean, default: false },
    attachmentPath: { type: String, default: '' },
    status: {
      type: String,
      enum: ['queued', 'sending', 'sent', 'failed', 'retrying', 'logged_dev', 'pending', 'processing', 'retry_scheduled'],
      default: 'queued',
    },
    attempts: { type: Number, default: 0, min: 0 },
    attemptHistory: { type: [attemptEntrySchema], default: [] },
    smtpResponse: { type: String, default: '' },
    errorCode: { type: String, default: '' },
    errorMessage: { type: String, default: '' },
    nextRetryAt: { type: Date, default: null },
    messageId: { type: String, default: '' },
    sentAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

emailLogSchema.index({ departmentId: 1, createdAt: -1 });
emailLogSchema.index({ recipientEmail: 1, eventKey: 1, status: 1 });

module.exports = mongoose.model('EmailLog', emailLogSchema);
