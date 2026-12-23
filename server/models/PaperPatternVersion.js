const mongoose = require('mongoose');

const paperPatternVersionSchema = new mongoose.Schema(
  {
    patternId: { type: mongoose.Schema.Types.ObjectId, ref: 'PaperPattern', required: true },
    versionNumber: { type: Number, required: true, min: 1 },
    versionLabel: { type: String, required: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    academicYear: { type: String, default: '2025-26' },
    semester: { type: String, default: '' },
    examType: { type: String, default: 'End Semester Examination' },
    name: { type: String, required: true },
    totalMarks: { type: Number, required: true },
    durationMinutes: { type: Number, required: true },
    sections: { type: [mongoose.Schema.Types.Mixed], default: [] },
    unitDistribution: { type: [mongoose.Schema.Types.Mixed], default: [] },
    weightageConfig: { type: mongoose.Schema.Types.Mixed, default: null },
    changeNote: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    publishedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

paperPatternVersionSchema.index({ patternId: 1, versionNumber: -1 });

module.exports = mongoose.model('PaperPatternVersion', paperPatternVersionSchema);
