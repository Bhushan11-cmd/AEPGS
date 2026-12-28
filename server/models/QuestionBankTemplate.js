const mongoose = require('mongoose');

const usageHistorySchema = new mongoose.Schema(
  {
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, enum: ['downloaded', 'uploaded'], required: true },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const questionFieldSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    enabled: { type: Boolean, default: true },
    required: { type: Boolean, default: false },
    order: { type: Number, default: 0 },
    isCustom: { type: Boolean, default: false },
    validationNote: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const versionHistorySchema = new mongoose.Schema(
  {
    version: { type: String, required: true },
    changeNote: { type: String, default: '' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedAt: { type: Date, default: Date.now },
    snapshot: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { _id: false }
);

const DEFAULT_QUESTION_FIELDS = [
  { key: 'questionCode', label: 'Question ID', enabled: true, required: true, order: 1, isCustom: false, validationNote: 'Unique identifier per question (e.g., Q-001)' },
  { key: 'questionText', label: 'Question Text', enabled: true, required: true, order: 2, isCustom: false, validationNote: 'Complete question wording (min 5 chars)' },
  { key: 'subject', label: 'Subject', enabled: true, required: true, order: 3, isCustom: false, validationNote: 'Subject name and official code, e.g., DBMS (CS301)' },
  { key: 'unitNumber', label: 'Unit', enabled: true, required: true, order: 4, isCustom: false, validationNote: 'Syllabus unit number (positive integer)' },
  { key: 'topic', label: 'Topic', enabled: true, required: true, order: 5, isCustom: false, validationNote: 'Topic matching the selected unit syllabus' },
  { key: 'questionType', label: 'Question Type', enabled: true, required: true, order: 6, isCustom: false, validationNote: 'Must match Permitted Question Types' },
  { key: 'language', label: 'Language', enabled: true, required: true, order: 7, isCustom: false, validationNote: 'English, Marathi, or Mixed' },
  { key: 'marks', label: 'Marks', enabled: true, required: true, order: 8, isCustom: false, validationNote: 'Must match Allowed Marks' },
  { key: 'difficulty', label: 'Difficulty', enabled: true, required: true, order: 9, isCustom: false, validationNote: 'Easy, Medium, or Hard' },
  { key: 'bloomLevel', label: 'Bloom Level', enabled: true, required: true, order: 10, isCustom: false, validationNote: 'Remember, Understand, Apply, Analyze, Evaluate, or Create' },
  { key: 'answer', label: 'Answer', enabled: true, required: false, order: 11, isCustom: false, validationNote: 'Optional model answer for review' },
  { key: 'markingRubric', label: 'Marking Rubric', enabled: true, required: false, order: 12, isCustom: false, validationNote: 'Optional step-wise marking scheme' },
];

const questionBankTemplateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    version: { type: String, default: '1.0', trim: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    syllabusConfig: {
      syllabusId: { type: mongoose.Schema.Types.ObjectId, ref: 'Syllabus', default: null },
      syllabusVersion: { type: String, trim: true, default: '' },
      syllabusStatus: { type: String, trim: true, default: '' },
      includeEntireSyllabus: { type: Boolean, default: true },
      selectedUnits: [
        {
          unitNumber: { type: Number, required: true },
          unitTitle: { type: String, trim: true, default: '' },
          topics: { type: [String], default: [] },
        },
      ],
    },
    subjectInfo: {
      courseName: { type: String, trim: true, default: '' },
      academicYear: { type: String, trim: true, default: '' },
      yearLevel: { type: String, enum: ['', 'FY', 'SY', 'TY', 'Other'], default: '' },
      semester: { type: String, trim: true, default: '' },
      subjectName: { type: String, trim: true, default: '' },
      subjectCode: { type: String, trim: true, default: '' },
      description: { type: String, trim: true, default: '' },
    },
    assignedTeachers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    requiredColumns: {
      type: [String],
      default: [
        'Question ID',
        'Question Text',
        'Subject',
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
      default: ['Answer', 'Marking Rubric'],
    },
    questionFields: {
      type: [questionFieldSchema],
      default: DEFAULT_QUESTION_FIELDS,
    },
    permittedQuestionTypes: {
      type: [String],
      default: ['MCQ', 'Short Answer', 'Long Answer', 'Numerical', 'Proof-Based'],
    },
    allowedMarks: { type: [Number], default: [1, 2, 5, 10] },
    allowedLanguages: { type: [String], default: ['English', 'Marathi', 'Mixed'] },
    allowedDifficulties: { type: [String], default: ['Easy', 'Medium', 'Hard'] },
    allowedBloomLevels: {
      type: [String],
      default: ['Remember', 'Understand', 'Apply', 'Analyze', 'Evaluate', 'Create'],
    },
    instructions: { type: String, default: '' },
    filePath: { type: String, default: '' },
    downloadCount: { type: Number, default: 0 },
    status: { type: String, enum: ['active', 'archived'], default: 'active' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    usageHistory: { type: [usageHistorySchema], default: [] },
    versionHistory: { type: [versionHistorySchema], default: [] },
  },
  { timestamps: true }
);

questionBankTemplateSchema.index({ departmentId: 1, status: 1 });

module.exports = mongoose.model('QuestionBankTemplate', questionBankTemplateSchema);
module.exports.DEFAULT_QUESTION_FIELDS = DEFAULT_QUESTION_FIELDS;
