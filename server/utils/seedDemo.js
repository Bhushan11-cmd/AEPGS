require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const User = require('../models/User');
const Department = require('../models/Department');
const TeacherApproval = require('../models/TeacherApproval');
const Subject = require('../models/Subject');
const TeacherSubjectAssignment = require('../models/TeacherSubjectAssignment');
const SystemSetting = require('../models/SystemSetting');

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Demo@123456';

const upsertUser = async ({
  name,
  email,
  password,
  role,
  departmentId = null,
  employeeId = '',
  designation = '',
  approvalStatus = 'approved',
}) => {
  const normEmail = email.toLowerCase().trim();
  let user = await User.findOne({ email: normEmail });
  if (!user) {
    const passwordHash = await User.hashPassword(password);
    user = await User.create({
      name,
      email: normEmail,
      passwordHash,
      role,
      departmentId,
      employeeId,
      designation,
      approvalStatus,
      accountStatus: 'active',
    });
  }
  return user;
};

const upsertDepartment = async ({ name, code, description, headName, contactEmail, contactPhone, createdBy }) => {
  let dept = await Department.findOne({ code: code.toUpperCase().trim() });
  if (!dept) {
    dept = await Department.create({
      name,
      code: code.toUpperCase().trim(),
      description,
      headName,
      contactEmail,
      contactPhone,
      isActive: true,
      createdBy,
    });
  }
  return dept;
};

const upsertSubject = async ({ departmentId, code, name, fullName, semester, credits, createdBy }) => {
  let subj = await Subject.findOne({
    departmentId,
    $or: [{ code: code.toUpperCase().trim() }, { name }],
  });
  if (!subj) {
    subj = await Subject.create({
      name,
      code: code.toUpperCase().trim(),
      departmentId,
      description: fullName,
      semester,
      credits,
      status: 'active',
      createdBy,
    });
  }
  return subj;
};

const upsertPendingApproval = async ({ teacherId, departmentId, remarks }) => {
  const existing = await TeacherApproval.findOne({ teacherId, departmentId });
  if (!existing) {
    await TeacherApproval.create({
      teacherId,
      departmentId,
      status: 'pending',
      remarks,
    });
  }
};

const assignSubjects = async ({ pairs, departmentId, assignedBy }) => {
  for (const [teacher, subj] of pairs) {
    await TeacherSubjectAssignment.findOneAndUpdate(
      { teacherId: teacher._id, subjectId: subj._id },
      {
        $setOnInsert: {
          teacherId: teacher._id,
          subjectId: subj._id,
          departmentId,
          assignedBy,
          assignedDate: new Date(),
          status: 'active',
        },
      },
      { upsert: true, new: true }
    );
  }
};

const seedDemo = async () => {
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to run demo seed script in production environment.');
    process.exit(1);
  }

  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB for demo seeding...');

    // 1. Admin & Global Settings (preserved idempotently)
    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@examgen.edu').toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@123456';
    const admin = await upsertUser({
      name: process.env.ADMIN_NAME || 'System Administrator',
      email: adminEmail,
      password: adminPassword,
      role: 'admin',
      designation: 'System Administrator',
    });

    await SystemSetting.findOneAndUpdate(
      { key: 'global' },
      {
        $setOnInsert: {
          key: 'global',
          institutionName: 'University Academic Examination Portal',
          academicYear: '2025-26',
          allowTeacherSelfRegistration: true,
          allowTeacherDraftPdfDownload: true,
          similarityThreshold: 0.75,
          defaultSetCount: 3,
          updatedBy: admin._id,
        },
      },
      { upsert: true, new: true }
    );

    // 2. Demo Department 1: Computer Science (CS)
    const csDept = await upsertDepartment({
      name: 'Computer Science',
      code: 'CS',
      description: 'Department of Computer Science (BCS Academic Program)',
      headName: 'Dr. R. K. Deshmukh',
      contactEmail: 'cs.dept@examgen.edu',
      contactPhone: '020-25601100',
      createdBy: admin._id,
    });

    const csDeptUser = await upsertUser({
      name: 'CS Department Coordinator',
      email: 'cs.dept@examgen.edu',
      password: DEMO_PASSWORD,
      role: 'department',
      departmentId: csDept._id,
      designation: 'Head of Department',
    });

    const csTeacher1 = await upsertUser({
      name: 'Prof. Anita Sharma',
      email: 'teacher1@examgen.edu',
      password: DEMO_PASSWORD,
      role: 'teacher',
      departmentId: csDept._id,
      employeeId: 'CS-FAC-01',
      designation: 'Assistant Professor',
      approvalStatus: 'approved',
    });

    const csTeacher3 = await upsertUser({
      name: 'Prof. Sneha Joshi',
      email: 'teacher3@examgen.edu',
      password: DEMO_PASSWORD,
      role: 'teacher',
      departmentId: csDept._id,
      employeeId: 'CS-FAC-03',
      designation: 'Associate Professor',
      approvalStatus: 'approved',
    });

    const csPending = await upsertUser({
      name: 'Prof. Meera Nair',
      email: 'pending.teacher@examgen.edu',
      password: DEMO_PASSWORD,
      role: 'teacher',
      departmentId: csDept._id,
      employeeId: 'CS-FAC-05',
      designation: 'Lecturer',
      approvalStatus: 'pending',
    });

    await upsertPendingApproval({
      teacherId: csPending._id,
      departmentId: csDept._id,
      remarks: 'Awaiting CS department verification',
    });

    const csSubjects = {};
    for (const s of [
      { code: 'CS301', name: 'DBMS', fullName: 'Database Management Systems', semester: 'Sem V', credits: 4 },
      { code: 'CS302', name: 'Java', fullName: 'Object Oriented Programming with Java', semester: 'Sem V', credits: 4 },
      { code: 'CS305', name: 'Computer Networks', fullName: 'Computer Networks', semester: 'Sem V', credits: 4 },
    ]) {
      csSubjects[s.name] = await upsertSubject({
        ...s,
        departmentId: csDept._id,
        createdBy: csDeptUser._id,
      });
    }

    await assignSubjects({
      departmentId: csDept._id,
      assignedBy: csDeptUser._id,
      pairs: [
        [csTeacher1, csSubjects['DBMS']],
        [csTeacher1, csSubjects['Java']],
        [csTeacher3, csSubjects['DBMS']],
        [csTeacher3, csSubjects['Computer Networks']],
      ],
    });

    // 3. Demo Department 2: Information Technology (IT)
    const itDept = await upsertDepartment({
      name: 'Information Technology',
      code: 'IT',
      description: 'Department of Information Technology',
      headName: 'Dr. S. P. Deshpande',
      contactEmail: 'it.dept@examgen.edu',
      contactPhone: '020-25602200',
      createdBy: admin._id,
    });

    const itDeptUser = await upsertUser({
      name: 'IT Department Coordinator',
      email: 'it.dept@examgen.edu',
      password: DEMO_PASSWORD,
      role: 'department',
      departmentId: itDept._id,
      designation: 'Head of Department',
    });

    const itTeacher1 = await upsertUser({
      name: 'Prof. Rohan Desai',
      email: 'it.teacher1@examgen.edu',
      password: DEMO_PASSWORD,
      role: 'teacher',
      departmentId: itDept._id,
      employeeId: 'IT-FAC-01',
      designation: 'Assistant Professor',
      approvalStatus: 'approved',
    });

    const itTeacher2 = await upsertUser({
      name: 'Prof. Kavita Verma',
      email: 'it.teacher2@examgen.edu',
      password: DEMO_PASSWORD,
      role: 'teacher',
      departmentId: itDept._id,
      employeeId: 'IT-FAC-02',
      designation: 'Associate Professor',
      approvalStatus: 'approved',
    });

    const itPending = await upsertUser({
      name: 'Prof. Arjun More',
      email: 'it.pending@examgen.edu',
      password: DEMO_PASSWORD,
      role: 'teacher',
      departmentId: itDept._id,
      employeeId: 'IT-FAC-03',
      designation: 'Lecturer',
      approvalStatus: 'pending',
    });

    await upsertPendingApproval({
      teacherId: itPending._id,
      departmentId: itDept._id,
      remarks: 'Awaiting IT department verification',
    });

    const itSubjects = {};
    for (const s of [
      { code: 'IT301', name: 'Operating Systems', fullName: 'Operating Systems & Architecture', semester: 'Sem V', credits: 4 },
      { code: 'IT302', name: 'Web Technologies', fullName: 'Modern Web Technologies', semester: 'Sem V', credits: 4 },
    ]) {
      itSubjects[s.name] = await upsertSubject({
        ...s,
        departmentId: itDept._id,
        createdBy: itDeptUser._id,
      });
    }

    await assignSubjects({
      departmentId: itDept._id,
      assignedBy: itDeptUser._id,
      pairs: [
        [itTeacher1, itSubjects['Operating Systems']],
        [itTeacher1, itSubjects['Web Technologies']],
        [itTeacher2, itSubjects['Operating Systems']],
      ],
    });

    console.log('Demo seed completed idempotently (question bank left empty).');
    console.log(`- Departments: ${csDept.code}, ${itDept.code}`);
    console.log(`- CS Demo Teachers: teacher1@examgen.edu, teacher3@examgen.edu, pending.teacher@examgen.edu (pending)`);
    console.log(`- IT Demo Dept & Teachers: it.dept@examgen.edu, it.teacher1@examgen.edu, it.teacher2@examgen.edu, it.pending@examgen.edu (pending)`);

    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('Demo Seed Error:', err);
    process.exit(1);
  }
};

seedDemo();
