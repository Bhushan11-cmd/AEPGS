const mongoose = require('mongoose');

const systemSettingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, trim: true },
    institutionName: {
      type: String,
      default: 'University Department of Computer Science',
      trim: true,
    },
    academicYear: { type: String, default: '2025-26', trim: true },
    defaultCourseProgram: { type: String, default: 'BCS', trim: true },
    defaultSemester: { type: String, default: 'Sem V', trim: true },
    defaultDesignation: { type: String, default: 'Assistant Professor', trim: true },
    defaultEmploymentType: { type: String, default: 'Permanent', trim: true },
    defaultDurationMinutes: { type: Number, default: 120, min: 15, max: 360 },
    minMarks: { type: Number, default: 1, min: 1 },
    maxMarks: { type: Number, default: 100, min: 1 },
    qualificationLevels: {
      type: [String],
      default: ['BCA', 'BCS', 'MCA', 'MSc', 'BE', 'ME', 'PhD', 'Other'],
    },
    employmentTypes: {
      type: [String],
      default: ['Permanent', 'Contract', 'Visiting Faculty'],
    },
    subjectTypes: {
      type: [String],
      default: ['Theory', 'Practical', 'Project', 'Elective'],
    },
    questionTypes: {
      type: [String],
      default: ['MCQ', 'Short Answer', 'Long Answer', 'Numerical', 'Proof-Based'],
    },
    difficultyLevels: {
      type: [String],
      default: ['Easy', 'Medium', 'Hard'],
    },
    bloomLevels: {
      type: [String],
      default: ['Remember', 'Understand', 'Apply', 'Analyze', 'Evaluate', 'Create'],
    },
    languages: {
      type: [String],
      default: ['English', 'Marathi', 'Mixed'],
    },
    coursePrograms: {
      type: [String],
      default: ['BCS', 'BCA', 'MSc', 'MCA'],
    },
    semesters: {
      type: [String],
      default: ['Sem I', 'Sem II', 'Sem III', 'Sem IV', 'Sem V', 'Sem VI'],
    },
    allowTeacherSelfRegistration: { type: Boolean, default: true },
    allowTeacherDraftPdfDownload: { type: Boolean, default: true },
    emailNotificationsEnabled: { type: Boolean, default: true },
    similarityThreshold: { type: Number, default: 0.75, min: 0.3, max: 1.0 },
    maxUploadSizeMB: { type: Number, default: 10, min: 1, max: 50 },
    defaultSetCount: { type: Number, default: 3, min: 3, max: 6 },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('SystemSetting', systemSettingSchema);
