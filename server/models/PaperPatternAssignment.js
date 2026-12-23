const mongoose = require('mongoose');

const paperPatternAssignmentSchema = new mongoose.Schema(
  {
    patternId: { type: mongoose.Schema.Types.ObjectId, ref: 'PaperPattern', required: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    assignedTeachers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  },
  { timestamps: true }
);

paperPatternAssignmentSchema.index({ patternId: 1, subjectId: 1 }, { unique: true });

module.exports = mongoose.model('PaperPatternAssignment', paperPatternAssignmentSchema);
