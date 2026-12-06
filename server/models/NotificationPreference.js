const mongoose = require('mongoose');

const notificationPreferenceSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    emailEnabled: { type: Boolean, default: true },
    inAppEnabled: { type: Boolean, default: true },
    paperPattern: { type: Boolean, default: true },
    questionBank: { type: Boolean, default: true },
    syllabus: { type: Boolean, default: true },
    examination: { type: Boolean, default: true },
    announcements: { type: Boolean, default: true },
    system: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('NotificationPreference', notificationPreferenceSchema);
