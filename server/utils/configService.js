const SystemSetting = require('../models/SystemSetting');

const CONFIG_DEFAULTS = {
  institutionName: 'University Department of Computer Science',
  academicYear: '2025-26',
  defaultCourseProgram: 'BCS',
  defaultSemester: 'Sem V',
  defaultDesignation: 'Assistant Professor',
  defaultEmploymentType: 'Permanent',
  defaultDurationMinutes: 120,
  minMarks: 1,
  maxMarks: 100,
  qualificationLevels: ['BCA', 'BCS', 'MCA', 'MSc', 'BE', 'ME', 'PhD', 'Other'],
  employmentTypes: ['Permanent', 'Contract', 'Visiting Faculty'],
  subjectTypes: ['Theory', 'Practical', 'Project', 'Elective'],
  questionTypes: ['MCQ', 'Short Answer', 'Long Answer', 'Numerical', 'Proof-Based'],
  difficultyLevels: ['Easy', 'Medium', 'Hard'],
  bloomLevels: ['Remember', 'Understand', 'Apply', 'Analyze', 'Evaluate', 'Create'],
  languages: ['English', 'Marathi', 'Mixed'],
  coursePrograms: ['BCS', 'BCA', 'MSc', 'MCA'],
  semesters: ['Sem I', 'Sem II', 'Sem III', 'Sem IV', 'Sem V', 'Sem VI'],
  similarityThreshold: 0.75,
  defaultSetCount: 3,
  maxUploadSizeMB: 10,
};

/**
 * Fetch the active global SystemSetting document from MongoDB,
 * filling in any missing fields on older documents with schema defaults.
 */
const getSystemConfig = async () => {
  let settings = await SystemSetting.findOne({ key: 'global' }).lean();
  if (!settings) {
    const created = await SystemSetting.create({ key: 'global' });
    settings = created.toObject();
  }

  const merged = { ...CONFIG_DEFAULTS, ...settings };
  for (const key of [
    'qualificationLevels',
    'employmentTypes',
    'subjectTypes',
    'questionTypes',
    'difficultyLevels',
    'bloomLevels',
    'languages',
    'coursePrograms',
    'semesters',
  ]) {
    if (!Array.isArray(settings[key]) || settings[key].length === 0) {
      merged[key] = CONFIG_DEFAULTS[key];
    }
  }
  return merged;
};

module.exports = { getSystemConfig, CONFIG_DEFAULTS };
