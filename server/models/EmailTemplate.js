const mongoose = require('mongoose');

const emailTemplateSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, default: 'System', trim: true },
    subjectTemplate: { type: String, required: true, trim: true },
    htmlTemplate: { type: String, required: true },
    textTemplate: { type: String, default: '' },
    variables: { type: [String], default: [] },
    isActive: { type: Boolean, default: true },
    isDefault: { type: Boolean, default: false },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('EmailTemplate', emailTemplateSchema);
