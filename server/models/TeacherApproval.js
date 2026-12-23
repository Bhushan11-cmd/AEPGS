const mongoose = require('mongoose');

const teacherApprovalSchema = new mongoose.Schema(
  {
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    remarks: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

teacherApprovalSchema.index({ departmentId: 1, status: 1 });
teacherApprovalSchema.index({ teacherId: 1 });

module.exports = mongoose.model('TeacherApproval', teacherApprovalSchema);
