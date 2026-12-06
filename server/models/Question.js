const mongoose = require('mongoose');

const similarMatchSchema = new mongoose.Schema(
  {
    matchedQuestionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Question' },
    score: { type: Number, min: 0, max: 1 },
    matchType: { type: String, enum: ['exact', 'near_text', 'semantic'] },
  },
  { _id: false }
);

const questionSchema = new mongoose.Schema(
  {
    questionCode: { type: String, required: true, trim: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    syllabusId: { type: mongoose.Schema.Types.ObjectId, ref: 'Syllabus', default: null },
    syllabusVersion: { type: String, required: true, trim: true },
    unitNumber: { type: Number, required: true, min: 1 },
    unitTitle: { type: String, trim: true, default: '' },
    topic: { type: String, required: true, trim: true },
    questionText: { type: String, required: true, trim: true },
    normalizedText: { type: String, required: true, index: true },
    questionType: {
      type: String,
      required: true,
      trim: true,
    },
    options: { type: [String], default: [] },
    language: {
      type: String,
      enum: ['English', 'Marathi', 'Mixed'],
      default: 'English',
    },
    marks: { type: Number, required: true, min: 1 },
    difficulty: {
      type: String,
      enum: ['Easy', 'Medium', 'Hard'],
      required: true,
    },
    bloomLevel: {
      type: String,
      enum: ['Remember', 'Understand', 'Apply', 'Analyze', 'Evaluate', 'Create'],
      required: true,
    },
    answer: { type: String, default: '' },
    markingRubric: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    uploadBatchId: { type: mongoose.Schema.Types.ObjectId, ref: 'QuestionBankUpload', default: null },
    approvalStatus: {
      type: String,
      enum: ['Draft', 'Pending', 'Approved', 'Rejected', 'Needs Revision', 'Archived'],
      default: 'Pending',
    },
    reviewComment: { type: String, default: '' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    similarityStatus: {
      type: String,
      enum: ['Unique', 'Possible Duplicate', 'Reviewed - Kept', 'Confirmed Duplicate'],
      default: 'Unique',
    },
    similarMatches: { type: [similarMatchSchema], default: [] },
  },
  { timestamps: true }
);

questionSchema.index({ departmentId: 1, subjectId: 1, syllabusVersion: 1, approvalStatus: 1 });
questionSchema.index({ departmentId: 1, questionCode: 1 });

module.exports = mongoose.model('Question', questionSchema);
