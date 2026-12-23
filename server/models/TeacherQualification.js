const mongoose = require('mongoose');

const teacherQualificationSchema = new mongoose.Schema(
  {
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    highestQualification: {
      type: String,
      enum: ['BCA', 'BCS', 'MCA', 'MSc', 'BE', 'ME', 'PhD', 'Other'],
      required: true,
    },
    degreeName: { type: String, required: true, trim: true },
    specialization: { type: String, trim: true, default: '' },
    university: { type: String, required: true, trim: true },
    passingYear: { type: Number, required: true, min: 1960, max: 2035 },
    additionalQualifications: { type: String, trim: true, default: '' },
    certifications: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

teacherQualificationSchema.index({ teacherId: 1 });
teacherQualificationSchema.index({ departmentId: 1 });

module.exports = mongoose.model('TeacherQualification', teacherQualificationSchema);
