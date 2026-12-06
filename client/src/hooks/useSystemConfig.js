import { useState, useEffect } from 'react';
import api from '../services/api';

const DEFAULT_CONFIG = {
  institutionName: '',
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
};

export function useSystemConfig() {
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [configLoading, setConfigLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .get('/auth/config')
      .then(({ data }) => {
        if (active && data?.config) {
          const incoming = data.config;
          const next = { ...DEFAULT_CONFIG, ...incoming };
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
            if (!Array.isArray(incoming[key]) || incoming[key].length === 0) {
              next[key] = DEFAULT_CONFIG[key];
            }
          }
          setConfig(next);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setConfigLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return { config, configLoading };
}
