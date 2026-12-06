const mongoose = require('mongoose');

const questionBankUploadSchema = new mongoose.Schema(
  {
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    syllabusId: { type: mongoose.Schema.Types.ObjectId, ref: 'Syllabus', default: null },
    syllabusVersion: { type: String, required: true, trim: true },
    templateId: { type: mongoose.Schema.Types.ObjectId, ref: 'QuestionBankTemplate', default: null },
    fileName: { type: String, required: true },
    originalName: { type: String, required: true },
    fileFormat: { type: String, enum: ['xlsx', 'csv', 'docx'], required: true },
    fileHash: { type: String, required: true },
    fileSize: { type: Number, required: true },
    totalRows: { type: Number, default: 0 },
    validCount: { type: Number, default: 0 },
    invalidCount: { type: Number, default: 0 },
    duplicateCount: { type: Number, default: 0 },
    importedCount: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['preview', 'completed', 'failed'],
      default: 'preview',
    },
  },
  { timestamps: true }
);

questionBankUploadSchema.index({ departmentId: 1, teacherId: 1, fileHash: 1 });

module.exports = mongoose.model('QuestionBankUpload', questionBankUploadSchema);
