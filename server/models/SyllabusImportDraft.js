const mongoose = require('mongoose');

const draftTopicSchema = new mongoose.Schema(
  {
    topicNumber: { type: String, trim: true, default: '' },
    title: { type: String, required: true, trim: true },
    subtopics: { type: [String], default: [] },
  },
  { _id: false }
);

const draftUnitSchema = new mongoose.Schema(
  {
    unitNumber: { type: Number, required: true, min: 1 },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: '' },
    hours: { type: Number, default: 0, min: 0 },
    marksWeightage: { type: Number, default: 0, min: 0 },
    topics: { type: [draftTopicSchema], default: [] },
  },
  { _id: false }
);

const draftSubjectSchema = new mongoose.Schema(
  {
    tempId: { type: String, required: true },
    selected: { type: Boolean, default: true },
    name: { type: String, trim: true, default: '' },
    code: { type: String, trim: true, uppercase: true, default: '' },
    isCodeSystemGenerated: { type: Boolean, default: false },
    courseProgram: { type: String, trim: true, default: '' },
    academicYear: { type: String, trim: true, default: '' },
    yearLevel: { type: String, enum: ['', 'FY', 'SY', 'TY', 'Other'], default: '' },
    semester: { type: String, trim: true, default: '' },
    subjectType: {
      type: String,
      enum: ['Theory', 'Practical', 'Project', 'Elective'],
      default: 'Theory',
    },
    credits: { type: Number, default: 0, min: 0 },
    totalMarks: { type: Number, default: 0, min: 0 },
    examPatternNote: { type: String, trim: true, default: '' },
    description: { type: String, trim: true, default: '' },
    pageRef: { type: String, trim: true, default: '' },
    confidence: {
      type: String,
      enum: ['high', 'medium', 'low'],
      default: 'medium',
    },
    confidenceScore: { type: Number, default: 70, min: 0, max: 100 },
    units: { type: [draftUnitSchema], default: [] },
    duplicateStatus: {
      type: String,
      enum: ['new', 'duplicate'],
      default: 'new',
    },
    existingSubjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    existingSubjectSummary: { type: mongoose.Schema.Types.Mixed, default: null },
    conflictAction: {
      type: String,
      enum: ['create', 'update', 'skip', 'review'],
      default: 'create',
    },
    importStatus: {
      type: String,
      enum: ['draft', 'imported', 'updated'],
      default: 'draft',
    },
    importedSubjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    importedAt: { type: Date, default: null },
  },
  { _id: false }
);

const extractionBatchSchema = new mongoose.Schema(
  {
    batchIndex: { type: Number, required: true },
    startPage: { type: Number, required: true },
    endPage: { type: Number, required: true },
    status: {
      type: String,
      enum: ['pending', 'processing', 'completed', 'failed'],
      default: 'pending',
    },
    method: {
      type: String,
      enum: ['none', 'gemini_ai', 'structured_parser'],
      default: 'none',
    },
    subjectsCount: { type: Number, default: 0 },
    attempts: { type: Number, default: 0 },
    error: { type: String, default: '' },
    subjects: { type: [mongoose.Schema.Types.Mixed], default: [] },
    processedAt: { type: Date, default: null },
  },
  { _id: false }
);

const syllabusImportDraftSchema = new mongoose.Schema(
  {
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    originalFileName: { type: String, required: true, trim: true },
    filePath: { type: String, required: true },
    fileSize: { type: Number, default: 0 },
    totalPages: { type: Number, default: 0 },
    extractionMethod: {
      type: String,
      enum: ['gemini_ai', 'mixed', 'structured_parser', 'ocr_needed'],
      default: 'structured_parser',
    },
    extractionWarnings: { type: [String], default: [] },
    courseName: { type: String, trim: true, default: '' },
    academicYear: { type: String, trim: true, default: '' },
    syllabusVersion: { type: String, trim: true, default: '1.0' },
    status: {
      type: String,
      enum: ['Draft', 'Confirmed', 'Cancelled'],
      default: 'Draft',
    },
    jobStatus: {
      type: String,
      enum: ['idle', 'queued', 'processing', 'completed', 'partial', 'failed'],
      default: 'completed',
    },
    progress: {
      stage: { type: String, default: '' },
      completedBatches: { type: Number, default: 0 },
      totalBatches: { type: Number, default: 0 },
      percent: { type: Number, default: 100 },
      currentBatchLabel: { type: String, default: '' },
      updatedAt: { type: Date, default: Date.now },
    },
    batchSizePages: { type: Number, default: 12 },
    batches: { type: [extractionBatchSchema], default: [] },
    subjects: { type: [draftSubjectSchema], default: [] },
    confirmedAt: { type: Date, default: null },
    confirmSummary: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

syllabusImportDraftSchema.index({ departmentId: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('SyllabusImportDraft', syllabusImportDraftSchema);
