const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { validationResult } = require('express-validator');
const User = require('../models/User');
const Department = require('../models/Department');
const TeacherApproval = require('../models/TeacherApproval');
const SystemSetting = require('../models/SystemSetting');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { logAudit } = require('../utils/auditLogger');
const { notifyUser } = require('../services/notificationService');
const {
  validateFullName,
  validateEmail,
  validateMobile,
  validateEmployeeId,
  validateStrongPassword,
} = require('../utils/validators');

const signToken = (user) =>
  jwt.sign(
    { id: user._id, role: user.role, departmentId: user.departmentId, tokenVersion: user.tokenVersion || 0 },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    }
  );

const getPublicDepartments = asyncHandler(async (_req, res) => {
  const departments = await Department.find({ isActive: true }).select('name code').sort('name');
  res.json({ success: true, departments });
});

const getPublicConfig = asyncHandler(async (_req, res) => {
  const { getSystemConfig } = require('../utils/configService');
  const config = await getSystemConfig();
  res.json({ success: true, config });
});

const getSetupStatus = asyncHandler(async (_req, res) => {
  const adminCount = await User.countDocuments({ role: 'admin' });
  res.json({ success: true, needsAdminSetup: adminCount === 0 });
});

const setupAdmin = asyncHandler(async (req, res) => {
  const adminCount = await User.countDocuments({ role: 'admin' });
  if (adminCount > 0) {
    throw new AppError('Administrator account already exists. Please sign in.', 403);
  }

  const { name, email, password, confirmPassword } = req.body;
  const validName = validateFullName(name, 'Full Name');
  const validEmail = validateEmail(email);
  validateStrongPassword(password, 'Password');
  if (confirmPassword !== undefined && password !== confirmPassword) {
    throw new AppError('Password and Confirm Password do not match.', 400);
  }

  const existing = await User.findOne({ email: validEmail });
  if (existing) {
    throw new AppError('An account with this email already exists.', 409);
  }

  const passwordHash = await User.hashPassword(password);
  const admin = await User.create({
    name: validName,
    email: validEmail,
    passwordHash,
    role: 'admin',
    designation: 'System Administrator',
    approvalStatus: 'approved',
    accountStatus: 'active',
  });

  await SystemSetting.findOneAndUpdate(
    { key: 'global' },
    { $setOnInsert: { key: 'global', updatedBy: admin._id } },
    { upsert: true, new: true }
  );

  const token = signToken(admin);

  await logAudit({
    user: admin,
    action: 'ADMIN_SETUP_COMPLETED',
    recordType: 'User',
    recordId: admin._id,
    details: { email: admin.email },
    req,
  });

  res.status(201).json({
    success: true,
    message: 'Administrator account created successfully.',
    token,
    user: {
      id: admin._id,
      name: admin.name,
      email: admin.email,
      role: admin.role,
      departmentId: null,
      departmentName: null,
      departmentCode: null,
      approvalStatus: admin.approvalStatus,
      accountStatus: admin.accountStatus,
    },
  });
});

const login = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new AppError(errors.array()[0].msg, 400);
  }

  const { email, password, expectedRole } = req.body;
  const user = await User.findOne({ email: String(email || '').toLowerCase().trim() }).select(
    '+passwordHash +failedLoginAttempts +lockUntil +tokenVersion'
  );

  if (user && user.lockUntil && user.lockUntil > Date.now()) {
    const minsLeft = Math.ceil((user.lockUntil - Date.now()) / 60000);
    throw new AppError(`Account temporarily locked due to repeated failed logins. Try again in ${minsLeft} minute(s).`, 429);
  }

  if (!user || !(await user.comparePassword(password))) {
    if (user) {
      user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
      if (user.failedLoginAttempts >= 5) {
        user.lockUntil = new Date(Date.now() + 15 * 60 * 1000);
        await notifyUser({
          recipientId: user._id,
          recipientEmail: user.email,
          recipientName: user.name,
          departmentId: user.departmentId,
          title: 'Security Alert: Account Temporarily Locked',
          message: 'Multiple consecutive failed login attempts were detected on your account. Access has been temporarily locked for 15 minutes.',
          type: 'security_event',
          relatedModel: 'User',
          relatedId: user._id,
          eventKey: `lockout_${user._id}_${Math.floor(Date.now() / 900000)}`,
          sendEmail: true,
        });
      }
      await user.save();
    }
    throw new AppError('Invalid email or password.', 401);
  }

  if (user.failedLoginAttempts > 0 || user.lockUntil) {
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
  }

  if (expectedRole && user.role !== expectedRole) {
    throw new AppError(`This login portal is for ${expectedRole} accounts only.`, 403);
  }

  if (user.accountStatus !== 'active') {
    throw new AppError(`Your account is ${user.accountStatus}. Please contact support.`, 403);
  }

  if (user.role === 'teacher' && user.approvalStatus !== 'approved') {
    throw new AppError(
      `Your teacher registration is currently "${user.approvalStatus}". Please wait for Department approval.`,
      403
    );
  }

  let department = null;
  if (user.departmentId) {
    department = await Department.findById(user.departmentId).select('name code isActive');
    if (!department || !department.isActive) {
      throw new AppError('Your department is currently inactive.', 403);
    }
  }

  user.lastLogin = new Date();
  user.loginHistory.unshift({
    timestamp: new Date(),
    ip: req.ip || '',
    userAgent: req.headers['user-agent'] || '',
  });
  if (user.loginHistory.length > 20) user.loginHistory = user.loginHistory.slice(0, 20);
  await user.save();

  const token = signToken(user);

  await logAudit({
    user,
    action: 'USER_LOGIN',
    recordType: 'User',
    recordId: user._id,
    details: { role: user.role },
    req,
  });

  res.json({
    success: true,
    token,
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      departmentId: user.departmentId,
      departmentName: department?.name || null,
      departmentCode: department?.code || null,
      employeeId: user.employeeId,
      designation: user.designation,
      approvalStatus: user.approvalStatus,
      accountStatus: user.accountStatus,
      lastLogin: user.lastLogin,
    },
  });
});

const registerTeacher = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new AppError(errors.array()[0].msg, 400);
  }

  const settings = await SystemSetting.findOne({ key: 'global' });
  if (settings && !settings.allowTeacherSelfRegistration) {
    throw new AppError('Teacher self-registration is currently disabled by administrator.', 403);
  }

  const { name, email, password, departmentId, employeeId, designation, phone } = req.body;
  const validName = validateFullName(name, 'Full Name');
  const validEmail = validateEmail(email);
  validateStrongPassword(password, 'Password');
  const validPhone = validateMobile(phone, false);
  const validEmpId = validateEmployeeId(employeeId);

  const dept = await Department.findById(departmentId);
  if (!dept || !dept.isActive) {
    throw new AppError('Selected department is invalid or inactive.', 400);
  }

  const existing = await User.findOne({ email: validEmail });
  if (existing) {
    throw new AppError('An account with this email already exists.', 409);
  }

  const passwordHash = await User.hashPassword(password);
  const teacher = await User.create({
    name: validName,
    email: validEmail,
    passwordHash,
    role: 'teacher',
    departmentId: dept._id,
    employeeId: validEmpId,
    designation: designation || 'Assistant Professor',
    phone: validPhone,
    approvalStatus: 'pending',
    accountStatus: 'active',
  });

  await TeacherApproval.create({
    teacherId: teacher._id,
    departmentId: dept._id,
    status: 'pending',
  });

  // Notify department users
  const deptUsers = await User.find({ role: 'department', departmentId: dept._id, accountStatus: 'active' });
  for (const du of deptUsers) {
    await notifyUser({
      recipientId: du._id,
      recipientEmail: du.email,
      departmentId: dept._id,
      title: 'New Teacher Registration Request',
      message: `${teacher.name} (${teacher.email}) has registered as a teacher in ${dept.name} and awaits your approval.`,
      type: 'teacher_registration',
      relatedModel: 'User',
      relatedId: teacher._id,
      sendEmail: true,
    });
  }

  await logAudit({
    userId: teacher._id,
    userName: teacher.name,
    role: 'teacher',
    departmentId: dept._id,
    action: 'TEACHER_REGISTERED',
    recordType: 'User',
    recordId: teacher._id,
    details: { email: teacher.email },
    req,
  });

  res.status(201).json({
    success: true,
    message: 'Registration submitted successfully. Please wait for Department approval before logging in.',
  });
});

const getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).populate('departmentId', 'name code isActive');
  res.json({ success: true, user });
});

const updateProfile = asyncHandler(async (req, res) => {
  const { name, phone, designation } = req.body;
  const user = await User.findById(req.user._id);
  if (name !== undefined) user.name = validateFullName(name, 'Full Name');
  if (phone !== undefined) user.phone = validateMobile(phone, false);
  if (designation !== undefined) user.designation = String(designation).trim().slice(0, 100);
  await user.save();

  res.json({ success: true, message: 'Profile updated.', user });
});

const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) {
    throw new AppError('Current password and new password are required.', 400);
  }
  validateStrongPassword(newPassword, 'New password');
  const user = await User.findById(req.user._id).select('+passwordHash +tokenVersion');
  if (!(await user.comparePassword(currentPassword))) {
    throw new AppError('Current password is incorrect.', 401);
  }
  user.passwordHash = await User.hashPassword(newPassword);
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();

  await logAudit({
    user,
    action: 'PASSWORD_CHANGED',
    recordType: 'User',
    recordId: user._id,
    req,
  });

  res.json({ success: true, message: 'Password updated successfully.' });
});

const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const user = await User.findOne({ email: (email || '').toLowerCase().trim() });
  if (!user) {
    return res.json({
      success: true,
      message: 'If that email exists in our system, password reset instructions have been issued.',
    });
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  user.resetPasswordToken = crypto.createHash('sha256').update(rawToken).digest('hex');
  user.resetPasswordExpires = Date.now() + 30 * 60 * 1000;
  await user.save();

  await notifyUser({
    recipientId: user._id,
    recipientEmail: user.email,
    departmentId: user.departmentId,
    title: 'Password Reset Request',
    message: `Use this reset token within 30 minutes to reset your password: ${rawToken}`,
    type: 'system',
    sendEmail: true,
  });

  res.json({
    success: true,
    message: 'If that email exists in our system, password reset instructions have been issued.',
    ...(process.env.NODE_ENV === 'development' ? { devResetToken: rawToken } : {}),
  });
});

const resetPassword = asyncHandler(async (req, res) => {
  const { token, newPassword } = req.body;
  if (!token || !newPassword) {
    throw new AppError('Reset token and new password are required.', 400);
  }
  validateStrongPassword(newPassword, 'New password');
  const hashed = crypto.createHash('sha256').update(token).digest('hex');
  const user = await User.findOne({
    resetPasswordToken: hashed,
    resetPasswordExpires: { $gt: Date.now() },
  }).select('+passwordHash +tokenVersion');

  if (!user) {
    throw new AppError('Invalid or expired password reset token.', 400);
  }

  user.passwordHash = await User.hashPassword(newPassword);
  user.resetPasswordToken = undefined;
  user.resetPasswordExpires = undefined;
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();

  await logAudit({
    user,
    action: 'PASSWORD_RESET',
    recordType: 'User',
    recordId: user._id,
    req,
  });

  res.json({ success: true, message: 'Password has been reset successfully. You may now log in.' });
});

const logout = asyncHandler(async (req, res) => {
  await User.findByIdAndUpdate(req.user._id, { $inc: { tokenVersion: 1 } });
  await logAudit({
    user: req.user,
    action: 'USER_LOGOUT',
    recordType: 'User',
    recordId: req.user._id,
    req,
  });
  res.json({ success: true, message: 'Logged out successfully.' });
});

module.exports = {
  getPublicDepartments,
  getPublicConfig,
  getSetupStatus,
  setupAdmin,
  login,
  registerTeacher,
  getMe,
  updateProfile,
  changePassword,
  forgotPassword,
  resetPassword,
  logout,
};
