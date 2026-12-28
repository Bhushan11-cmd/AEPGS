const User = require('../models/User');
const TeacherApproval = require('../models/TeacherApproval');
const TeacherQualification = require('../models/TeacherQualification');
const Subject = require('../models/Subject');
const TeacherSubjectAssignment = require('../models/TeacherSubjectAssignment');
const Question = require('../models/Question');
const PaperBatch = require('../models/PaperBatch');
const PaperPattern = require('../models/PaperPattern');
const Syllabus = require('../models/Syllabus');
const QuestionBankUpload = require('../models/QuestionBankUpload');
const AuditLog = require('../models/AuditLog');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { logAudit } = require('../utils/auditLogger');
const { notifyUser } = require('../services/notificationService');
const { getSystemConfig } = require('../utils/configService');
const {
  validateFullName,
  validateEmail,
  validateMobile,
  validateEmployeeId,
  validateSubjectCode,
  validateSubjectName,
  validateSemester,
  validateStrongPassword,
} = require('../utils/validators');

const getDashboardStats = asyncHandler(async (req, res) => {
  const deptId = req.user.departmentId;
  const [
    totalTeachers,
    activeTeachers,
    pendingApprovals,
    totalSubjects,
    totalQuestions,
    pendingQuestions,
    approvedQuestions,
    totalPapers,
    submittedPapers,
    recentUploads,
  ] = await Promise.all([
    User.countDocuments({ role: 'teacher', departmentId: deptId }),
    User.countDocuments({ role: 'teacher', departmentId: deptId, accountStatus: 'active', approvalStatus: 'approved' }),
    TeacherApproval.countDocuments({ departmentId: deptId, status: 'pending' }),
    Subject.countDocuments({ departmentId: deptId, status: 'active' }),
    Question.countDocuments({ departmentId: deptId }),
    Question.countDocuments({ departmentId: deptId, approvalStatus: 'Pending' }),
    Question.countDocuments({ departmentId: deptId, approvalStatus: 'Approved' }),
    PaperBatch.countDocuments({ departmentId: deptId }),
    PaperBatch.countDocuments({ departmentId: deptId, status: 'Submitted' }),
    QuestionBankUpload.find({ departmentId: deptId })
      .populate('teacherId', 'name email')
      .populate('subjectId', 'name code')
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
  ]);

  res.json({
    success: true,
    stats: {
      totalTeachers,
      activeTeachers,
      pendingApprovals,
      totalSubjects,
      totalQuestions,
      pendingQuestions,
      approvedQuestions,
      totalPapers,
      submittedPapers,
    },
    recentUploads,
  });
});

// --- TEACHER MANAGEMENT ---
const getTeachers = asyncHandler(async (req, res) => {
  const deptId = req.user.departmentId;
  const teachers = await User.find({ role: 'teacher', departmentId: deptId }).sort({ createdAt: -1 }).lean();
  const [assignments, qualifications] = await Promise.all([
    TeacherSubjectAssignment.find({ departmentId: deptId, status: 'active' })
      .populate('subjectId', 'name code semester courseProgram subjectType credits')
      .lean(),
    TeacherQualification.find({ departmentId: deptId }).sort({ passingYear: -1 }).lean(),
  ]);

  const assignMap = new Map();
  for (const a of assignments) {
    const key = String(a.teacherId);
    if (!assignMap.has(key)) assignMap.set(key, []);
    if (a.subjectId) assignMap.get(key).push({ assignmentId: a._id, ...a.subjectId });
  }

  const qualMap = new Map();
  for (const q of qualifications) {
    const key = String(q.teacherId);
    if (!qualMap.has(key)) qualMap.set(key, []);
    qualMap.get(key).push(q);
  }

  const enriched = teachers.map((t) => ({
    ...t,
    assignedSubjects: assignMap.get(String(t._id)) || [],
    qualifications: qualMap.get(String(t._id)) || [],
  }));

  res.json({ success: true, teachers: enriched });
});

const getTeacherById = asyncHandler(async (req, res) => {
  const deptId = req.user.departmentId;
  const teacher = await User.findOne({ _id: req.params.id, role: 'teacher', departmentId: deptId }).lean();
  if (!teacher) throw new AppError('Teacher not found in your department.', 404);

  const [assignments, qualifications] = await Promise.all([
    TeacherSubjectAssignment.find({ teacherId: teacher._id, departmentId: deptId, status: 'active' })
      .populate('subjectId', 'name code semester courseProgram subjectType credits')
      .lean(),
    TeacherQualification.find({ teacherId: teacher._id, departmentId: deptId }).sort({ passingYear: -1 }).lean(),
  ]);

  res.json({
    success: true,
    teacher: {
      ...teacher,
      assignedSubjects: assignments.filter((a) => a.subjectId).map((a) => ({ assignmentId: a._id, ...a.subjectId })),
      qualifications,
    },
  });
});

const validateQualificationsInput = (qualifications) => {
  if (!Array.isArray(qualifications) || qualifications.length === 0) return;
  for (const q of qualifications) {
    const year = Number(q.passingYear);
    if (!q.highestQualification || !q.degreeName || !String(q.degreeName).trim() || !q.university || !String(q.university).trim() || !q.passingYear) {
      throw new AppError('Each qualification requires Highest Qualification, Degree Name, University, and Passing Year.', 400);
    }
    if (Number.isNaN(year) || year < 1960 || year > 2035) {
      throw new AppError('Qualification Passing Year must be between 1960 and 2035.', 400);
    }
  }
};

const validateManualSubjectsInput = async ({ manualSubjects = [], deptId }) => {
  if (!Array.isArray(manualSubjects) || manualSubjects.length === 0) return;
  const seenCodes = new Set();
  for (const ms of manualSubjects) {
    const code = validateSubjectCode(ms.code);
    const name = validateSubjectName(ms.name);
    validateSemester(ms.semester);
    if (seenCodes.has(code)) {
      throw new AppError(`Duplicate manual subject code "${code}" in submission.`, 400);
    }
    seenCodes.add(code);

    const existingSubj = await Subject.findOne({ departmentId: deptId, code });
    if (existingSubj) {
      throw new AppError(`Subject code "${code}" already exists in your department. Select it from existing subjects instead.`, 409);
    }
  }
};

const createManualSubjectsForDepartment = async ({ manualSubjects = [], deptId, createdBy, defaultProgram = 'BCS' }) => {
  if (!Array.isArray(manualSubjects) || manualSubjects.length === 0) return [];
  await validateManualSubjectsInput({ manualSubjects, deptId });

  const createdIds = [];
  for (const ms of manualSubjects) {
    const code = String(ms.code || '').toUpperCase().trim();
    const name = String(ms.name || '').trim();
    const created = await Subject.create({
      code,
      name,
      departmentId: deptId,
      courseProgram: ms.courseProgram || defaultProgram,
      semester: ms.semester || '',
      subjectType: ms.subjectType || 'Theory',
      credits: Number(ms.credits) || 4,
      status: 'active',
      createdBy,
    });
    createdIds.push(created._id);
  }
  return createdIds;
};

const createTeacher = asyncHandler(async (req, res) => {
  const deptId = req.user.departmentId;
  const {
    name,
    email,
    password,
    confirmPassword,
    employeeId,
    designation,
    phone,
    dateOfBirth,
    gender,
    residentialAddress,
    teachingExperienceYears,
    previousInstitution,
    areasOfExpertise,
    employmentType,
    accountStatus,
    qualifications,
    subjectIds,
    manualSubjects,
  } = req.body;

  if (!name || !email || !password) {
    throw new AppError('Teacher name, email, and initial password are required.', 400);
  }
  const validName = validateFullName(name, 'Full Name');
  const validEmail = validateEmail(email);
  const validPhone = validateMobile(phone, false);
  const validEmpId = validateEmployeeId(employeeId);
  validateStrongPassword(password, 'Initial password');
  if (confirmPassword !== undefined && password !== confirmPassword) {
    throw new AppError('Password and Confirm Password do not match.', 400);
  }

  // Validate nested arrays before any DB writes to avoid orphaned records
  validateQualificationsInput(qualifications);
  await validateManualSubjectsInput({ manualSubjects, deptId });

  const existing = await User.findOne({ email: validEmail });
  if (existing) throw new AppError('Email is already registered.', 409);

  if (validEmpId) {
    const dupEmp = await User.findOne({ departmentId: deptId, role: 'teacher', employeeId: validEmpId });
    if (dupEmp) throw new AppError(`Employee ID "${validEmpId}" already exists in your department.`, 409);
  }

  const cfg = await getSystemConfig();

  // Create any manually added subjects first (validated above)
  const manualSubjectIds = await createManualSubjectsForDepartment({
    manualSubjects,
    deptId,
    createdBy: req.user._id,
    defaultProgram: cfg.defaultCourseProgram,
  });

  const deptCode = req.department?.code || 'FAC';
  const generatedEmpId = validEmpId || `${deptCode}-${Date.now().toString().slice(-4)}`;

  const expertiseList = Array.isArray(areasOfExpertise)
    ? areasOfExpertise
    : typeof areasOfExpertise === 'string'
    ? areasOfExpertise.split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  const qualSummary =
    Array.isArray(qualifications) && qualifications.length > 0
      ? qualifications.map((q) => `${q.highestQualification}${q.specialization ? ` (${q.specialization})` : ''}`).join(', ')
      : '';

  const passwordHash = await User.hashPassword(password);
  const teacher = await User.create({
    name: validName,
    email: validEmail,
    passwordHash,
    role: 'teacher',
    departmentId: deptId,
    employeeId: generatedEmpId,
    designation: designation || cfg.defaultDesignation || 'Assistant Professor',
    phone: validPhone,
    dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null,
    gender: gender || '',
    residentialAddress: residentialAddress || '',
    teachingExperienceYears: Number(teachingExperienceYears) || 0,
    previousInstitution: previousInstitution || '',
    areasOfExpertise: expertiseList,
    employmentType: employmentType || cfg.defaultEmploymentType || 'Permanent',
    highestQualificationSummary: qualSummary,
    approvalStatus: 'approved',
    accountStatus: accountStatus === 'inactive' ? 'inactive' : 'active',
  });

  if (Array.isArray(qualifications) && qualifications.length > 0) {
    for (const q of qualifications) {
      if (!q.highestQualification || !q.degreeName || !q.university || !q.passingYear) {
        throw new AppError('Each qualification requires Highest Qualification, Degree Name, University, and Passing Year.', 400);
      }
      await TeacherQualification.create({
        teacherId: teacher._id,
        departmentId: deptId,
        highestQualification: q.highestQualification,
        degreeName: q.degreeName.trim(),
        specialization: q.specialization || '',
        university: q.university.trim(),
        passingYear: Number(q.passingYear),
        additionalQualifications: q.additionalQualifications || '',
        certifications: q.certifications || '',
      });
    }
  }

  const allSubjectIds = [...new Set([...(Array.isArray(subjectIds) ? subjectIds : []), ...manualSubjectIds.map(String)])];
  for (const sId of allSubjectIds) {
    const subj = await Subject.findOne({ _id: sId, departmentId: deptId });
    if (subj) {
      await TeacherSubjectAssignment.create({
        teacherId: teacher._id,
        subjectId: subj._id,
        departmentId: deptId,
        assignedBy: req.user._id,
      });
    }
  }

  await notifyUser({
    recipientId: teacher._id,
    recipientEmail: teacher.email,
    departmentId: deptId,
    title: 'Teacher Account Created',
    message: `Your individual teacher account (${teacher.employeeId}) has been created by ${req.department?.name || 'your department'}. You can now log in using your email.`,
    type: 'teacher_approval',
    relatedModel: 'User',
    relatedId: teacher._id,
    sendEmail: true,
  });

  await logAudit({
    user: req.user,
    action: 'TEACHER_INVITED',
    recordType: 'User',
    recordId: teacher._id,
    details: { teacherEmail: teacher.email, employeeId: teacher.employeeId, assignedCount: allSubjectIds.length },
    req,
  });

  const safeTeacher = teacher.toObject();
  delete safeTeacher.passwordHash;
  res.status(201).json({ success: true, message: 'Teacher account created successfully.', teacher: safeTeacher });
});

const updateTeacher = asyncHandler(async (req, res) => {
  const deptId = req.user.departmentId;
  const teacher = await User.findOne({ _id: req.params.id, role: 'teacher', departmentId: deptId });
  if (!teacher) throw new AppError('Teacher not found in your department.', 404);

  const {
    name,
    employeeId,
    designation,
    phone,
    dateOfBirth,
    gender,
    residentialAddress,
    teachingExperienceYears,
    previousInstitution,
    areasOfExpertise,
    employmentType,
    accountStatus,
    qualifications,
    subjectIds,
    manualSubjects,
  } = req.body;

  // Validate qualifications and manual subjects before modifying existing records
  validateQualificationsInput(qualifications);
  await validateManualSubjectsInput({ manualSubjects, deptId });

  const manualSubjectIds = await createManualSubjectsForDepartment({
    manualSubjects,
    deptId,
    createdBy: req.user._id,
  });

  if (name) teacher.name = validateFullName(name, 'Full Name');
  if (employeeId !== undefined) {
    const validEmpId = validateEmployeeId(employeeId);
    if (validEmpId && validEmpId !== teacher.employeeId) {
      const dupEmp = await User.findOne({ departmentId: deptId, role: 'teacher', employeeId: validEmpId, _id: { $ne: teacher._id } });
      if (dupEmp) throw new AppError(`Employee ID "${validEmpId}" already exists in your department.`, 409);
    }
    teacher.employeeId = validEmpId;
  }
  if (designation !== undefined) teacher.designation = designation;
  if (phone !== undefined) teacher.phone = validateMobile(phone, false);
  if (dateOfBirth !== undefined) teacher.dateOfBirth = dateOfBirth ? new Date(dateOfBirth) : null;
  if (gender !== undefined) teacher.gender = gender;
  if (residentialAddress !== undefined) teacher.residentialAddress = residentialAddress;
  if (teachingExperienceYears !== undefined) teacher.teachingExperienceYears = Number(teachingExperienceYears) || 0;
  if (previousInstitution !== undefined) teacher.previousInstitution = previousInstitution;
  if (areasOfExpertise !== undefined) {
    teacher.areasOfExpertise = Array.isArray(areasOfExpertise)
      ? areasOfExpertise
      : String(areasOfExpertise).split(',').map((s) => s.trim()).filter(Boolean);
  }
  if (employmentType !== undefined) teacher.employmentType = employmentType;
  if (accountStatus && ['active', 'inactive', 'suspended'].includes(accountStatus)) {
    teacher.accountStatus = accountStatus;
  }

  if (Array.isArray(qualifications)) {
    await TeacherQualification.deleteMany({ teacherId: teacher._id, departmentId: deptId });
    for (const q of qualifications) {
      if (!q.highestQualification || !q.degreeName || !q.university || !q.passingYear) {
        throw new AppError('Each qualification requires Highest Qualification, Degree Name, University, and Passing Year.', 400);
      }
      await TeacherQualification.create({
        teacherId: teacher._id,
        departmentId: deptId,
        highestQualification: q.highestQualification,
        degreeName: q.degreeName.trim(),
        specialization: q.specialization || '',
        university: q.university.trim(),
        passingYear: Number(q.passingYear),
        additionalQualifications: q.additionalQualifications || '',
        certifications: q.certifications || '',
      });
    }
    teacher.highestQualificationSummary = qualifications
      .map((q) => `${q.highestQualification}${q.specialization ? ` (${q.specialization})` : ''}`)
      .join(', ');
  }

  await teacher.save();

  if (Array.isArray(subjectIds) || manualSubjectIds.length > 0) {
    const allIds = [...new Set([...(Array.isArray(subjectIds) ? subjectIds.map(String) : []), ...manualSubjectIds.map(String)])];
    await TeacherSubjectAssignment.updateMany(
      { teacherId: teacher._id, departmentId: deptId },
      { status: 'inactive' }
    );
    for (const sId of allIds) {
      const subj = await Subject.findOne({ _id: sId, departmentId: deptId });
      if (subj) {
        await TeacherSubjectAssignment.findOneAndUpdate(
          { teacherId: teacher._id, subjectId: subj._id },
          { departmentId: deptId, assignedBy: req.user._id, assignedDate: new Date(), status: 'active' },
          { upsert: true, new: true }
        );
      }
    }
  }

  await logAudit({
    user: req.user,
    action: 'TEACHER_UPDATED',
    recordType: 'User',
    recordId: teacher._id,
    details: { teacherEmail: teacher.email },
    req,
  });

  res.json({ success: true, message: 'Teacher profile updated successfully.', teacher });
});

const deleteTeacherRecords = async ({ departmentId, teacherIds }) => {
  const QuestionBankTemplate = require('../models/QuestionBankTemplate');
  const PaperPatternAssignment = require('../models/PaperPatternAssignment');
  await Promise.all([
    TeacherSubjectAssignment.deleteMany({ departmentId, teacherId: { $in: teacherIds } }),
    TeacherQualification.deleteMany({ departmentId, teacherId: { $in: teacherIds } }),
    TeacherApproval.deleteMany({ departmentId, teacherId: { $in: teacherIds } }),
    PaperPatternAssignment.deleteMany({ teacherId: { $in: teacherIds } }),
    QuestionBankTemplate.updateMany(
      { departmentId, assignedTeachers: { $in: teacherIds } },
      { $pull: { assignedTeachers: { $in: teacherIds } } }
    ),
  ]);
  const del = await User.deleteMany({ _id: { $in: teacherIds }, role: 'teacher', departmentId });
  return del.deletedCount;
};

const deleteTeacher = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const teacher = await User.findOne({ _id: id, role: 'teacher', departmentId: req.user.departmentId });
  if (!teacher) throw new AppError('Teacher not found in your department.', 404);

  await deleteTeacherRecords({ departmentId: req.user.departmentId, teacherIds: [teacher._id] });

  await logAudit({
    user: req.user,
    action: 'TEACHER_DELETED',
    recordType: 'User',
    recordId: teacher._id,
    details: { name: teacher.name, email: teacher.email, employeeId: teacher.employeeId },
    req,
  });

  res.json({ success: true, message: `Teacher "${teacher.name}" deleted permanently.` });
});

const bulkDeleteTeachers = asyncHandler(async (req, res) => {
  const { teacherIds } = req.body;
  if (!Array.isArray(teacherIds) || teacherIds.length === 0) {
    throw new AppError('Please select at least one teacher to delete.', 400);
  }

  const teachers = await User.find({
    _id: { $in: teacherIds },
    role: 'teacher',
    departmentId: req.user.departmentId,
  })
    .select('_id name email')
    .lean();

  if (teachers.length === 0) {
    throw new AppError('No matching teachers found in your department.', 404);
  }

  const ids = teachers.map((t) => t._id);
  const deletedCount = await deleteTeacherRecords({ departmentId: req.user.departmentId, teacherIds: ids });

  await logAudit({
    user: req.user,
    action: 'TEACHERS_BULK_DELETED',
    recordType: 'User',
    details: { deletedCount, emails: teachers.map((t) => t.email) },
    req,
  });

  res.json({
    success: true,
    deletedCount,
    message: `Deleted ${deletedCount} teacher account(s) permanently.`,
  });
});

const toggleTeacherStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const teacher = await User.findOne({ _id: id, role: 'teacher', departmentId: req.user.departmentId });
  if (!teacher) throw new AppError('Teacher not found in your department.', 404);

  teacher.accountStatus = teacher.accountStatus === 'active' ? 'inactive' : 'active';
  await teacher.save();

  await notifyUser({
    recipientId: teacher._id,
    recipientEmail: teacher.email,
    departmentId: req.user.departmentId,
    title: `Account ${teacher.accountStatus === 'active' ? 'Activated' : 'Deactivated'}`,
    message: `Your teacher account has been ${teacher.accountStatus === 'active' ? 'activated' : 'deactivated'} by ${req.department?.name || 'your department'}.`,
    type: 'account_status',
    relatedModel: 'User',
    relatedId: teacher._id,
    sendEmail: true,
  });

  await logAudit({
    user: req.user,
    action: teacher.accountStatus === 'active' ? 'TEACHER_ACTIVATED' : 'TEACHER_DEACTIVATED',
    recordType: 'User',
    recordId: teacher._id,
    req,
  });

  res.json({ success: true, message: `Teacher account is now ${teacher.accountStatus}.`, teacher });
});

const resetTeacherPassword = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { newPassword } = req.body;
  validateStrongPassword(newPassword, 'New password');
  const teacher = await User.findOne({ _id: id, role: 'teacher', departmentId: req.user.departmentId }).select('+passwordHash +tokenVersion');
  if (!teacher) throw new AppError('Teacher not found in your department.', 404);

  teacher.passwordHash = await User.hashPassword(newPassword);
  teacher.failedLoginAttempts = 0;
  teacher.lockUntil = null;
  teacher.tokenVersion = (teacher.tokenVersion || 0) + 1;
  await teacher.save();

  await notifyUser({
    recipientId: teacher._id,
    recipientEmail: teacher.email,
    departmentId: req.user.departmentId,
    title: 'Account Password Reset',
    message: 'Your teacher account password has been reset by your Department.',
    type: 'system',
    sendEmail: true,
  });

  res.json({ success: true, message: 'Teacher password reset successfully.' });
});

const getTeacherApprovals = asyncHandler(async (req, res) => {
  const approvals = await TeacherApproval.find({ departmentId: req.user.departmentId })
    .populate('teacherId', 'name email employeeId designation phone createdAt approvalStatus')
    .sort({ createdAt: -1 })
    .lean();
  res.json({ success: true, approvals });
});

const reviewTeacherApproval = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status, remarks } = req.body;
  if (!['approved', 'rejected'].includes(status)) {
    throw new AppError('Status must be approved or rejected.', 400);
  }

  const approval = await TeacherApproval.findOne({ _id: id, departmentId: req.user.departmentId });
  if (!approval) throw new AppError('Approval request not found.', 404);

  const teacher = await User.findById(approval.teacherId);
  if (!teacher) throw new AppError('Teacher account not found.', 404);

  approval.status = status;
  approval.remarks = remarks || '';
  approval.reviewedBy = req.user._id;
  approval.reviewedAt = new Date();
  await approval.save();

  teacher.approvalStatus = status;
  await teacher.save();

  await notifyUser({
    recipientId: teacher._id,
    recipientEmail: teacher.email,
    departmentId: req.user.departmentId,
    title: `Teacher Registration ${status === 'approved' ? 'Approved' : 'Rejected'}`,
    message:
      status === 'approved'
        ? `Congratulations! Your teacher registration has been approved. ${remarks || ''}`
        : `Your teacher registration was rejected. Reason: ${remarks || 'Contact department.'}`,
    type: 'teacher_approval',
    relatedModel: 'TeacherApproval',
    relatedId: approval._id,
    sendEmail: true,
  });

  await logAudit({
    user: req.user,
    action: `TEACHER_REGISTRATION_${status.toUpperCase()}`,
    recordType: 'TeacherApproval',
    recordId: approval._id,
    details: { teacherId: teacher._id, remarks },
    req,
  });

  res.json({ success: true, message: `Teacher registration ${status}.`, approval });
});

// --- SUBJECT MANAGEMENT & ASSIGNMENTS ---
const getSubjects = asyncHandler(async (req, res) => {
  const deptId = req.user.departmentId;
  const subjects = await Subject.find({ departmentId: deptId }).sort({ createdAt: -1 }).lean();
  const subjectIds = subjects.map((s) => s._id);

  const [assignments, qCounts, pCounts] = await Promise.all([
    TeacherSubjectAssignment.find({ departmentId: deptId, status: 'active', subjectId: { $in: subjectIds } })
      .populate('teacherId', 'name email designation')
      .lean(),
    Question.aggregate([
      { $match: { departmentId: deptId, subjectId: { $in: subjectIds } } },
      { $group: { _id: '$subjectId', total: { $sum: 1 }, approved: { $sum: { $cond: [{ $eq: ['$approvalStatus', 'Approved'] }, 1, 0] } } } },
    ]),
    PaperBatch.aggregate([
      { $match: { departmentId: deptId, subjectId: { $in: subjectIds } } },
      { $group: { _id: '$subjectId', count: { $sum: 1 } } },
    ]),
  ]);

  const assignMap = new Map();
  for (const a of assignments) {
    const key = String(a.subjectId);
    if (!assignMap.has(key)) assignMap.set(key, []);
    if (a.teacherId) assignMap.get(key).push({ assignmentId: a._id, ...a.teacherId });
  }
  const qMap = new Map(qCounts.map((q) => [String(q._id), q]));
  const pMap = new Map(pCounts.map((p) => [String(p._id), p.count]));

  const enriched = subjects.map((s) => ({
    ...s,
    assignedTeachers: assignMap.get(String(s._id)) || [],
    questionStats: qMap.get(String(s._id)) || { total: 0, approved: 0 },
    paperCount: pMap.get(String(s._id)) || 0,
  }));

  res.json({ success: true, subjects: enriched });
});

const createSubject = asyncHandler(async (req, res) => {
  const { name, code, description, courseProgram, semester, subjectType, credits } = req.body;
  const validName = validateSubjectName(name);
  const validCode = validateSubjectCode(code);
  const validSem = validateSemester(semester);
  const cfg = await getSystemConfig();

  const subject = await Subject.create({
    name: validName,
    code: validCode,
    departmentId: req.user.departmentId,
    description: description || '',
    courseProgram: courseProgram || cfg.defaultCourseProgram || 'BCS',
    semester: validSem,
    subjectType: subjectType || 'Theory',
    credits: Number(credits) || 4,
    createdBy: req.user._id,
  });

  await logAudit({
    user: req.user,
    action: 'SUBJECT_CREATED',
    recordType: 'Subject',
    recordId: subject._id,
    details: { name: subject.name, code: subject.code },
    req,
  });

  res.status(201).json({ success: true, message: 'Subject created.', subject });
});

const updateSubject = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const subject = await Subject.findOne({ _id: id, departmentId: req.user.departmentId });
  if (!subject) throw new AppError('Subject not found.', 404);

  const { name, code, description, courseProgram, academicYear, yearLevel, semester, subjectType, credits, totalMarks, status, isCodeSystemGenerated } = req.body;
  if (name) subject.name = name.trim();
  if (code !== undefined) {
    const cleanedCode = code ? String(code).toUpperCase().trim() : null;
    subject.code = cleanedCode;
    subject.isCodeSystemGenerated = Boolean(isCodeSystemGenerated) && Boolean(cleanedCode);
    subject.codeMissingWarning = !cleanedCode || subject.isCodeSystemGenerated;
  }
  if (description !== undefined) subject.description = description;
  if (courseProgram !== undefined) subject.courseProgram = courseProgram;
  if (academicYear !== undefined) subject.academicYear = academicYear;
  if (yearLevel !== undefined) subject.yearLevel = yearLevel;
  if (semester !== undefined) subject.semester = semester;
  if (subjectType !== undefined) subject.subjectType = subjectType;
  if (credits !== undefined) subject.credits = Number(credits);
  if (totalMarks !== undefined) subject.totalMarks = Number(totalMarks) || 0;
  if (status && ['active', 'archived'].includes(status)) subject.status = status;

  await subject.save();
  res.json({ success: true, message: 'Subject updated.', subject });
});

const deleteSubject = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const deptId = req.user.departmentId;
  const subject = await Subject.findOne({ _id: id, departmentId: deptId });
  if (!subject) throw new AppError('Subject not found.', 404);

  const [questionCount, paperCount, patternCount] = await Promise.all([
    Question.countDocuments({ departmentId: deptId, subjectId: subject._id }),
    PaperBatch.countDocuments({ departmentId: deptId, subjectId: subject._id }),
    PaperPattern.countDocuments({ departmentId: deptId, subjectId: subject._id }),
  ]);

  if (questionCount > 0 || paperCount > 0 || patternCount > 0) {
    throw new AppError(
      `Cannot delete "${subject.name}": it is linked to ${questionCount} question(s), ${patternCount} pattern(s), and ${paperCount} paper batch(es). Please archive it instead.`,
      400
    );
  }

  await TeacherSubjectAssignment.deleteMany({ departmentId: deptId, subjectId: subject._id });
  await Syllabus.deleteMany({ departmentId: deptId, subjectId: subject._id, status: 'draft' });
  await Subject.deleteOne({ _id: subject._id });

  await logAudit({
    user: req.user,
    action: 'SUBJECT_DELETED',
    recordType: 'Subject',
    recordId: subject._id,
    details: { name: subject.name, code: subject.code },
    req,
  });

  res.json({ success: true, message: `Subject "${subject.name}" deleted.` });
});

const bulkDeleteSubjects = asyncHandler(async (req, res) => {
  const { subjectIds } = req.body;
  if (!Array.isArray(subjectIds) || subjectIds.length === 0) {
    throw new AppError('Please select at least one subject to delete.', 400);
  }
  const deptId = req.user.departmentId;
  const subjects = await Subject.find({ _id: { $in: subjectIds }, departmentId: deptId }).lean();
  if (subjects.length === 0) {
    throw new AppError('No matching subjects found in your department.', 404);
  }

  const deleted = [];
  const skipped = [];

  for (const subject of subjects) {
    const [questionCount, paperCount, patternCount] = await Promise.all([
      Question.countDocuments({ departmentId: deptId, subjectId: subject._id }),
      PaperBatch.countDocuments({ departmentId: deptId, subjectId: subject._id }),
      PaperPattern.countDocuments({ departmentId: deptId, subjectId: subject._id }),
    ]);

    if (questionCount > 0 || paperCount > 0 || patternCount > 0) {
      skipped.push({
        name: subject.name,
        code: subject.code,
        reason: `${questionCount} question(s), ${patternCount} pattern(s), ${paperCount} paper batch(es)`,
      });
      continue;
    }

    await TeacherSubjectAssignment.deleteMany({ departmentId: deptId, subjectId: subject._id });
    await Syllabus.deleteMany({ departmentId: deptId, subjectId: subject._id, status: 'draft' });
    await Subject.deleteOne({ _id: subject._id });
    deleted.push({ _id: subject._id, name: subject.name, code: subject.code });
  }

  await logAudit({
    user: req.user,
    action: 'SUBJECTS_BULK_DELETED',
    recordType: 'Subject',
    details: { deletedCount: deleted.length, skippedCount: skipped.length },
    req,
  });

  const msgParts = [`Deleted ${deleted.length} subject(s).`];
  if (skipped.length > 0) {
    msgParts.push(
      `Skipped ${skipped.length} protected subject(s): ${skipped.map((x) => `${x.name} (${x.reason})`).join(', ')}.`
    );
  }

  res.json({
    success: true,
    deletedCount: deleted.length,
    skippedCount: skipped.length,
    deleted,
    skipped,
    message: msgParts.join(' '),
  });
});

const assignTeacherToSubject = asyncHandler(async (req, res) => {
  const { teacherId, subjectId } = req.body;
  const deptId = req.user.departmentId;

  const [teacher, subject] = await Promise.all([
    User.findOne({ _id: teacherId, role: 'teacher', departmentId: deptId, approvalStatus: 'approved' }),
    Subject.findOne({ _id: subjectId, departmentId: deptId, status: 'active' }),
  ]);

  if (!teacher) throw new AppError('Approved teacher not found in your department.', 404);
  if (!subject) throw new AppError('Active subject not found in your department.', 404);

  const assignment = await TeacherSubjectAssignment.findOneAndUpdate(
    { teacherId, subjectId },
    { departmentId: deptId, assignedBy: req.user._id, assignedDate: new Date(), status: 'active' },
    { new: true, upsert: true }
  );

  await notifyUser({
    recipientId: teacher._id,
    recipientEmail: teacher.email,
    departmentId: deptId,
    title: 'New Subject Assigned',
    message: `You have been assigned to teach "${subject.name} (${subject.code})".`,
    type: 'subject_assignment',
    relatedModel: 'Subject',
    relatedId: subject._id,
    sendEmail: true,
  });

  await logAudit({
    user: req.user,
    action: 'SUBJECT_ASSIGNED',
    recordType: 'TeacherSubjectAssignment',
    recordId: assignment._id,
    details: { teacher: teacher.name, subject: subject.code },
    req,
  });

  res.status(201).json({ success: true, message: 'Teacher assigned to subject.', assignment });
});

const removeTeacherAssignment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const assignment = await TeacherSubjectAssignment.findOne({ _id: id, departmentId: req.user.departmentId });
  if (!assignment) throw new AppError('Assignment not found.', 404);

  assignment.status = 'inactive';
  await assignment.save();

  await logAudit({
    user: req.user,
    action: 'SUBJECT_ASSIGNMENT_REMOVED',
    recordType: 'TeacherSubjectAssignment',
    recordId: assignment._id,
    req,
  });

  res.json({ success: true, message: 'Teacher assignment removed.' });
});

const getReports = asyncHandler(async (req, res) => {
  const deptId = req.user.departmentId;
  const [teacherStats, subjectStats] = await Promise.all([
    Question.aggregate([
      { $match: { departmentId: deptId } },
      {
        $group: {
          _id: '$createdBy',
          totalQuestions: { $sum: 1 },
          approved: { $sum: { $cond: [{ $eq: ['$approvalStatus', 'Approved'] }, 1, 0] } },
          pending: { $sum: { $cond: [{ $eq: ['$approvalStatus', 'Pending'] }, 1, 0] } },
          rejected: { $sum: { $cond: [{ $eq: ['$approvalStatus', 'Rejected'] }, 1, 0] } },
        },
      },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'teacher' } },
      { $unwind: { path: '$teacher', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          teacherName: '$teacher.name',
          teacherEmail: '$teacher.email',
          totalQuestions: 1,
          approved: 1,
          pending: 1,
          rejected: 1,
        },
      },
    ]),
    Question.aggregate([
      { $match: { departmentId: deptId } },
      {
        $group: {
          _id: '$subjectId',
          totalQuestions: { $sum: 1 },
          approved: { $sum: { $cond: [{ $eq: ['$approvalStatus', 'Approved'] }, 1, 0] } },
          pending: { $sum: { $cond: [{ $eq: ['$approvalStatus', 'Pending'] }, 1, 0] } },
        },
      },
      { $lookup: { from: 'subjects', localField: '_id', foreignField: '_id', as: 'subject' } },
      { $unwind: { path: '$subject', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          subjectName: '$subject.name',
          subjectCode: '$subject.code',
          totalQuestions: 1,
          approved: 1,
          pending: 1,
        },
      },
    ]),
  ]);

  res.json({ success: true, teacherStats, subjectStats });
});

const getAuditLogs = asyncHandler(async (req, res) => {
  const logs = await AuditLog.find({ departmentId: req.user.departmentId })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  res.json({ success: true, logs });
});

module.exports = {
  getDashboardStats,
  getTeachers,
  getTeacherById,
  createTeacher,
  updateTeacher,
  deleteTeacher,
  bulkDeleteTeachers,
  toggleTeacherStatus,
  resetTeacherPassword,
  getTeacherApprovals,
  reviewTeacherApproval,
  getSubjects,
  createSubject,
  updateSubject,
  deleteSubject,
  bulkDeleteSubjects,
  assignTeacherToSubject,
  removeTeacherAssignment,
  getReports,
  getAuditLogs,
};
