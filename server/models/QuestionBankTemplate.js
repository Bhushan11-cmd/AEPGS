const mongoose = require('mongoose');

const usageHistorySchema = new mongoose.Schema(
  {
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, enum: ['downloaded', 'uploaded'], required: true },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const questionBankTemplateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    version: { type: String, default: '1.0', trim: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    assignedTeachers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    requiredColumns: {
      type: [String],
      default: [
        'Question Text',
        'Unit',
        'Topic',
        'Question Type',
        'Language',
        'Marks',
        'Difficulty',
        'Bloom Level',
      ],
    },
    optionalColumns: {
      type: [String],
      default: ['Question ID', 'Subject', 'Answer', 'Marking Rubric'],
    },
    permittedQuestionTypes: {
      type: [String],
      default: ['MCQ', 'Short Answer', 'Long Answer', 'Numerical', 'Proof-Based'],
    },
    allowedMarks: { type: [Number], default: [1, 2, 5, 10] },
    instructions: { type: String, default: '' },
    filePath: { type: String, default: '' },
    downloadCount: { type: Number, default: 0 },
    status: { type: String, enum: ['active', 'archived'], default: 'active' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    usageHistory: { type: [usageHistorySchema], default: [] },
  },
  { timestamps: true }
);

questionBankTemplateSchema.index({ departmentId: 1, status: 1 });

module.exports = mongoose.model('QuestionBankTemplate', questionBankTemplateSchema);
