const mongoose = require('mongoose');

const batchHistorySchema = new mongoose.Schema(
  {
    action: { type: String, required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    role: { type: String },
    comment: { type: String, default: '' },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const paperBatchSchema = new mongoose.Schema(
  {
    batchCode: { type: String, required: true, unique: true, trim: true },
    title: { type: String, required: true, trim: true },
    examType: { type: String, default: 'End Semester Examination', trim: true },
    examDate: { type: Date, default: null },
    institutionName: {
      type: String,
      default: 'University Department of Computer Science',
      trim: true,
    },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    syllabusId: { type: mongoose.Schema.Types.ObjectId, ref: 'Syllabus', required: true },
    syllabusVersion: { type: String, required: true, trim: true },
    patternId: { type: mongoose.Schema.Types.ObjectId, ref: 'PaperPattern', required: true },
    patternVersionNumber: { type: Number, default: 1 },
    patternSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    language: { type: String, enum: ['English', 'Marathi', 'Mixed'], default: 'English' },
    numSets: { type: Number, default: 3, min: 3 },
    useWeightage: { type: Boolean, default: false },
    weightageSummary: { type: mongoose.Schema.Types.Mixed, default: null },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: {
      type: String,
      enum: ['Draft', 'Submitted', 'Needs Revision', 'Approved', 'Rejected'],
      default: 'Draft',
    },
    submittedAt: { type: Date, default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    revisionComments: { type: String, default: '' },
    version: { type: Number, default: 1 },
    history: { type: [batchHistorySchema], default: [] },
  },
  { timestamps: true }
);

paperBatchSchema.index({ departmentId: 1, subjectId: 1, status: 1 });
paperBatchSchema.index({ generatedBy: 1 });

module.exports = mongoose.model('PaperBatch', paperBatchSchema);
