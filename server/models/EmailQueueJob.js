const mongoose = require('mongoose');

const emailQueueJobSchema = new mongoose.Schema(
  {
    emailLogId: { type: mongoose.Schema.Types.ObjectId, ref: 'EmailLog', default: null },
    idempotencyKey: { type: String, default: '', index: true },
    payload: { type: mongoose.Schema.Types.Mixed, required: true },
    status: {
      type: String,
      enum: ['pending', 'processing', 'completed', 'failed', 'retry_scheduled'],
      default: 'pending',
    },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 3 },
    permanentFailure: { type: Boolean, default: false },
    nextRunAt: { type: Date, default: Date.now },
    lastError: { type: String, default: '' },
  },
  { timestamps: true }
);

emailQueueJobSchema.index({ status: 1, nextRunAt: 1 });

module.exports = mongoose.model('EmailQueueJob', emailQueueJobSchema);
