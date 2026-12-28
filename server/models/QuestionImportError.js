const mongoose = require('mongoose');

const questionImportErrorSchema = new mongoose.Schema(
  {
    uploadId: { type: mongoose.Schema.Types.ObjectId, ref: 'QuestionBankUpload', required: true },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    rowNumber: { type: Number, required: true },
    rawRowData: { type: mongoose.Schema.Types.Mixed, default: {} },
    errors: { type: [String], default: [] },
    warnings: { type: [String], default: [] },
    resolved: { type: Boolean, default: false },
  },
  { timestamps: true, suppressReservedKeysWarning: true }
);

questionImportErrorSchema.index({ uploadId: 1 });

module.exports = mongoose.model('QuestionImportError', questionImportErrorSchema);
