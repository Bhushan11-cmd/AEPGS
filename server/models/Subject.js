const mongoose = require('mongoose');

const subjectSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    description: { type: String, trim: true, default: '' },
    courseProgram: { type: String, trim: true, default: 'BCS' },
    semester: { type: String, trim: true, default: '' },
    subjectType: {
      type: String,
      enum: ['Theory', 'Practical', 'Project', 'Elective'],
      default: 'Theory',
    },
    credits: { type: Number, default: 4 },
    status: {
      type: String,
      enum: ['active', 'archived'],
      default: 'active',
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

subjectSchema.index({ departmentId: 1, code: 1 }, { unique: true });

module.exports = mongoose.model('Subject', subjectSchema);
