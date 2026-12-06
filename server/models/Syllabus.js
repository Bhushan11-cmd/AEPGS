const mongoose = require('mongoose');

const learningOutcomeSchema = new mongoose.Schema(
  {
    code: { type: String, trim: true, default: '' },
    description: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const topicSchema = new mongoose.Schema(
  {
    topicNumber: { type: String, trim: true, default: '' },
    title: { type: String, required: true, trim: true },
    subtopics: { type: [String], default: [] },
    learningOutcomes: { type: [learningOutcomeSchema], default: [] },
  },
  { _id: true }
);

const unitSchema = new mongoose.Schema(
  {
    unitNumber: { type: Number, required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: '' },
    hours: { type: Number, default: 0, min: 0 },
    marksWeightage: { type: Number, default: 0, min: 0 },
    topics: { type: [topicSchema], default: [] },
  },
  { _id: true }
);

const syllabusSchema = new mongoose.Schema(
  {
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    courseProgram: { type: String, trim: true, default: '' },
    semester: { type: String, trim: true, default: '' },
    version: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    academicYear: { type: String, trim: true, default: '2025-26' },
    effectiveDate: { type: Date, default: null },
    documentPath: { type: String, default: '' },
    documentName: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
    status: {
      type: String,
      enum: ['draft', 'pending_approval', 'active', 'approved', 'archived'],
      default: 'approved',
    },
    parentVersionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Syllabus', default: null },
    units: { type: [unitSchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

syllabusSchema.index({ departmentId: 1, subjectId: 1, version: 1 }, { unique: true });

module.exports = mongoose.model('Syllabus', syllabusSchema);
