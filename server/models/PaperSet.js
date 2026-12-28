const mongoose = require('mongoose');

const paperQuestionItemSchema = new mongoose.Schema(
  {
    questionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Question', required: true },
    questionCode: { type: String, default: '' },
    questionNumber: { type: String, required: true },
    questionText: { type: String, required: true },
    questionType: { type: String, required: true },
    options: { type: [String], default: [] },
    marks: { type: Number, required: true },
    unitNumber: { type: Number, required: true },
    topic: { type: String, default: '' },
    difficulty: { type: String, default: '' },
    bloomLevel: { type: String, default: '' },
  },
  { _id: false }
);

const paperSectionSchema = new mongoose.Schema(
  {
    sectionName: { type: String, required: true },
    title: { type: String, default: '' },
    questionType: { type: String, default: '' },
    instructions: { type: String, default: '' },
    marksPerQuestion: { type: Number, required: true },
    compulsoryCount: { type: Number, required: true },
    optionalCount: { type: Number, default: 0 },
    totalSectionMarks: { type: Number, required: true },
    questions: { type: [paperQuestionItemSchema], default: [] },
  },
  { _id: false }
);

const validationCheckSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    passed: { type: Boolean, required: true },
    detail: { type: String, default: '' },
  },
  { _id: false }
);

const paperSetSchema = new mongoose.Schema(
  {
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'PaperBatch', required: true },
    setName: { type: String, required: true, trim: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    totalMarks: { type: Number, required: true },
    durationMinutes: { type: Number, required: true },
    sections: { type: [paperSectionSchema], required: true },
    validationReport: {
      isValid: { type: Boolean, default: true },
      checks: { type: [validationCheckSchema], default: [] },
    },
    weightageSummary: { type: mongoose.Schema.Types.Mixed, default: null },
    pdfPath: { type: String, default: '' },
    pdfGeneratedAt: { type: Date, default: null },
    version: { type: Number, default: 1 },
  },
  { timestamps: true }
);

paperSetSchema.index({ batchId: 1, setName: 1 });

module.exports = mongoose.model('PaperSet', paperSetSchema);
