const mongoose = require('mongoose');

const subjectSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, uppercase: true, trim: true, default: null },
    isCodeSystemGenerated: { type: Boolean, default: false },
    codeMissingWarning: { type: Boolean, default: false },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    description: { type: String, trim: true, default: '' },
    courseProgram: { type: String, trim: true, default: 'BCS' },
    academicYear: { type: String, trim: true, default: '' },
    yearLevel: {
      type: String,
      enum: ['', 'FY', 'SY', 'TY', 'Other'],
      default: '',
    },
    semester: { type: String, trim: true, default: '' },
    subjectType: {
      type: String,
      enum: ['Theory', 'Practical', 'Project', 'Elective'],
      default: 'Theory',
    },
    credits: { type: Number, default: 4 },
    totalMarks: { type: Number, default: 0, min: 0 },
    examPatternNote: { type: String, trim: true, default: '' },
    sourcePdfName: { type: String, trim: true, default: '' },
    sourcePageRef: { type: String, trim: true, default: '' },
    status: {
      type: String,
      enum: ['active', 'archived'],
      default: 'active',
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

subjectSchema.index(
  { departmentId: 1, code: 1 },
  {
    unique: true,
    partialFilterExpression: { code: { $type: 'string', $gt: '' } },
  }
);

module.exports = mongoose.model('Subject', subjectSchema);
