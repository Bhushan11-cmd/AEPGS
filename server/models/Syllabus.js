const mongoose = require('mongoose');

const learningOutcomeSchema = new mongoose.Schema(
  {
    code: { type: String, trim: true, default: '' },
    description: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const SOURCE_ENUM = ['official_pdf', 'ai_suggested', 'manual', 'none'];
const VERIFY_ENUM = ['pending', 'verified', 'needs_review'];
const DIST_APPROVAL_ENUM = ['draft', 'pending', 'approved', 'published'];

const topicSchema = new mongoose.Schema(
  {
    topicNumber: { type: String, trim: true, default: '' },
    title: { type: String, required: true, trim: true },
    subtopics: { type: [String], default: [] },
    learningOutcomes: { type: [learningOutcomeSchema], default: [] },
    weightagePercentage: { type: Number, default: null, min: 0, max: 100 },
    weightageSource: { type: String, enum: SOURCE_ENUM, default: 'none' },
    examMarks: { type: Number, default: null, min: 0 },
    marksSource: { type: String, enum: SOURCE_ENUM, default: 'none' },
    pageRef: { type: String, trim: true, default: '' },
    verificationStatus: { type: String, enum: VERIFY_ENUM, default: 'pending' },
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
    weightagePercentage: { type: Number, default: null, min: 0, max: 100 },
    weightageSource: { type: String, enum: SOURCE_ENUM, default: 'none' },
    examMarks: { type: Number, default: null, min: 0 },
    marksSource: { type: String, enum: SOURCE_ENUM, default: 'none' },
    pageRef: { type: String, trim: true, default: '' },
    verificationStatus: { type: String, enum: VERIFY_ENUM, default: 'pending' },
    topics: { type: [topicSchema], default: [] },
  },
  { _id: true }
);

const distributionHistorySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true },
    section: { type: String, enum: ['weightage', 'marks', 'both'], default: 'both' },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    role: { type: String, default: '' },
    note: { type: String, trim: true, default: '' },
    timestamp: { type: Date, default: Date.now },
    snapshot: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { _id: false }
);

const syllabusSchema = new mongoose.Schema(
  {
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    courseProgram: { type: String, trim: true, default: '' },
    yearLevel: { type: String, enum: ['', 'FY', 'SY', 'TY', 'Other'], default: '' },
    semester: { type: String, trim: true, default: '' },
    examType: { type: String, trim: true, default: '' },
    totalExamMarks: { type: Number, default: null, min: 0 },
    examSchemeNote: { type: String, trim: true, default: '' },
    weightageApprovalStatus: { type: String, enum: DIST_APPROVAL_ENUM, default: 'draft' },
    marksApprovalStatus: { type: String, enum: DIST_APPROVAL_ENUM, default: 'draft' },
    weightageApprovedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    weightageApprovedAt: { type: Date, default: null },
    marksApprovedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    marksApprovedAt: { type: Date, default: null },
    distributionHistory: { type: [distributionHistorySchema], default: [] },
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
