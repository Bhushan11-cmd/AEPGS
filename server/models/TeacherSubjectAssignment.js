const mongoose = require('mongoose');

const teacherSubjectAssignmentSchema = new mongoose.Schema(
  {
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    assignedDate: { type: Date, default: Date.now },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
  },
  { timestamps: true }
);

teacherSubjectAssignmentSchema.index({ teacherId: 1, subjectId: 1 }, { unique: true });
teacherSubjectAssignmentSchema.index({ departmentId: 1, subjectId: 1, status: 1 });

module.exports = mongoose.model('TeacherSubjectAssignment', teacherSubjectAssignmentSchema);
