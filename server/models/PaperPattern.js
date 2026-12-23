const mongoose = require('mongoose');

const sectionSchema = new mongoose.Schema(
  {
    sectionName: { type: String, required: true, trim: true },
    title: { type: String, trim: true, default: '' },
    questionType: {
      type: String,
      required: true,
      trim: true,
    },
    selectionType: {
      type: String,
      enum: ['Compulsory', 'Optional', 'Internal Choice'],
      default: 'Compulsory',
    },
    numQuestions: { type: Number, required: true, min: 1 },
    compulsoryCount: { type: Number, required: true, min: 1 },
    optionalCount: { type: Number, default: 0, min: 0 },
    marksPerQuestion: { type: Number, required: true, min: 1 },
    totalSectionMarks: { type: Number, required: true, min: 1 },
    instructions: { type: String, trim: true, default: '' },
    internalChoices: { type: String, trim: true, default: '' },
    allowedUnits: { type: [Number], default: [] },
    allowedDifficulties: { type: [String], default: [] },
    advancedSettings: {
      difficultyDistribution: {
        enabled: { type: Boolean, default: false },
        Easy: { type: Number, default: 0, min: 0 },
        Medium: { type: Number, default: 0, min: 0 },
        Hard: { type: Number, default: 0, min: 0 },
      },
      unitDistribution: {
        enabled: { type: Boolean, default: false },
        units: [
          {
            unitNumber: { type: Number, required: true, min: 1 },
            count: { type: Number, required: true, min: 0 },
          },
        ],
      },
      questionSelection: {
        enabled: { type: Boolean, default: false },
        mode: { type: String, enum: ['balanced', 'random', 'manual'], default: 'balanced' },
        avoidRepeatedTopics: { type: Boolean, default: false },
      },
      questionOrdering: {
        enabled: { type: Boolean, default: false },
        mode: { type: String, enum: ['bank_order', 'shuffle', 'shuffle_within_type'], default: 'shuffle' },
      },
      internalChoiceSettings: {
        enabled: { type: Boolean, default: false },
        groups: [
          {
            label: { type: String, trim: true, default: '' },
            optionCount: { type: Number, default: 2, min: 2 },
          },
        ],
      },
      topicRestrictions: {
        enabled: { type: Boolean, default: false },
        maxPerTopic: { type: Number, default: 2, min: 1 },
        avoidRepeatedTopics: { type: Boolean, default: false },
      },
      additionalInstructions: {
        enabled: { type: Boolean, default: false },
        text: { type: String, trim: true, default: '' },
      },
      negativeMarking: {
        enabled: { type: Boolean, default: false },
        marksPerWrong: { type: Number, default: 0.25, min: 0 },
      },
    },
  },
  { _id: false }
);

const topicWeightageSchema = new mongoose.Schema(
  {
    topic: { type: String, required: true, trim: true },
    percentage: { type: Number, default: 0, min: 0, max: 100 },
    targetMarks: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const unitDistSchema = new mongoose.Schema(
  {
    unitNumber: { type: Number, required: true },
    unitTitle: { type: String, trim: true, default: '' },
    minQuestions: { type: Number, default: 0, min: 0 },
    maxQuestions: { type: Number, default: 0, min: 0 },
    targetMarks: { type: Number, default: 0, min: 0 },
    percentage: { type: Number, default: 0, min: 0, max: 100 },
    topics: { type: [topicWeightageSchema], default: [] },
  },
  { _id: false }
);

const paperPatternSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    version: { type: String, default: '1.0', trim: true },
    versionNumber: { type: Number, default: 1, min: 1 },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    syllabusId: { type: mongoose.Schema.Types.ObjectId, ref: 'Syllabus', required: true },
    syllabusVersion: { type: String, required: true, trim: true },
    academicYear: { type: String, default: '2025-26', trim: true },
    semester: { type: String, default: '', trim: true },
    examType: { type: String, default: 'End Semester Examination', trim: true },
    durationMinutes: { type: Number, required: true, min: 15 },
    totalMarks: { type: Number, required: true, min: 1 },
    instructions: {
      type: [String],
      default: [
        'All sections are compulsory unless specified otherwise.',
        'Figures to the right indicate full marks.',
        'Assume suitable data wherever necessary and state it clearly.',
      ],
    },
    sections: { type: [sectionSchema], required: true },
    unitDistribution: { type: [unitDistSchema], default: [] },
    weightageConfig: {
      enabled: { type: Boolean, default: false },
      mode: { type: String, enum: ['percentage', 'marks'], default: 'percentage' },
      allowDeviation: { type: Boolean, default: false },
      maxDeviationMarks: { type: Number, default: 0, min: 0 },
    },
    difficultyDistribution: {
      Easy: { type: Number, default: 0, min: 0 },
      Medium: { type: Number, default: 0, min: 0 },
      Hard: { type: Number, default: 0, min: 0 },
    },
    preventRepeatAcrossSets: { type: Boolean, default: true },
    status: {
      type: String,
      enum: ['draft', 'approved', 'archived'],
      default: 'draft',
    },
    isPublished: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    publishedAt: { type: Date, default: null },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

paperPatternSchema.index({ departmentId: 1, subjectId: 1, status: 1 });

module.exports = mongoose.model('PaperPattern', paperPatternSchema);
