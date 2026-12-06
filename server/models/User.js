const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { USER_ROLES, APPROVAL_STATUSES, ACCOUNT_STATUSES } = require('../utils/constants');

const loginHistorySchema = new mongoose.Schema(
  {
    timestamp: { type: Date, default: Date.now },
    ip: { type: String, default: '' },
    userAgent: { type: String, default: '' },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: USER_ROLES,
      required: true,
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      default: null,
    },
    employeeId: { type: String, trim: true, default: '' },
    designation: { type: String, trim: true, default: '' },
    phone: { type: String, trim: true, default: '' },
    dateOfBirth: { type: Date, default: null },
    gender: { type: String, trim: true, default: '' },
    residentialAddress: { type: String, trim: true, default: '' },
    teachingExperienceYears: { type: Number, default: 0, min: 0 },
    previousInstitution: { type: String, trim: true, default: '' },
    areasOfExpertise: { type: [String], default: [] },
    employmentType: {
      type: String,
      enum: ['Permanent', 'Contract', 'Visiting Faculty', ''],
      default: 'Permanent',
    },
    highestQualificationSummary: { type: String, trim: true, default: '' },
    approvalStatus: {
      type: String,
      enum: APPROVAL_STATUSES,
      default: 'approved',
    },
    accountStatus: {
      type: String,
      enum: ACCOUNT_STATUSES,
      default: 'active',
    },
    lastLogin: { type: Date, default: null },
    loginHistory: { type: [loginHistorySchema], default: [] },
    resetPasswordToken: { type: String, select: false },
    resetPasswordExpires: { type: Date, select: false },
    failedLoginAttempts: { type: Number, default: 0, select: false },
    lockUntil: { type: Date, default: null, select: false },
    tokenVersion: { type: Number, default: 0, select: false },
  },
  { timestamps: true }
);

userSchema.index({ role: 1, departmentId: 1 });
userSchema.index({ approvalStatus: 1, accountStatus: 1 });

userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

userSchema.statics.hashPassword = async function (plainPassword) {
  const salt = await bcrypt.genSalt(12);
  return bcrypt.hash(plainPassword, salt);
};

module.exports = mongoose.model('User', userSchema);
