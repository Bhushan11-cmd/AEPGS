require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const User = require('../models/User');
const Department = require('../models/Department');
const TeacherApproval = require('../models/TeacherApproval');
const Subject = require('../models/Subject');
const TeacherSubjectAssignment = require('../models/TeacherSubjectAssignment');
const Syllabus = require('../models/Syllabus');
const QuestionBankTemplate = require('../models/QuestionBankTemplate');
const Question = require('../models/Question');
const PaperPattern = require('../models/PaperPattern');
const SystemSetting = require('../models/SystemSetting');
const { normalizeText } = require('../services/similarityService');

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Demo@123456';

const upsertUser = async ({ name, email, password, role, departmentId = null, employeeId = '', designation = '', approvalStatus = 'approved' }) => {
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

const DBMS_QUESTIONS = [
  // Section A: 16 Short Answer (2 Marks each) - split between Teacher 1 and Teacher 3
  { code: 'DBMS-SA2-01', unit: 1, topic: 'Data Independence', marks: 2, type: 'Short Answer', diff: 'Easy', bloom: 'Remember', text: 'Define Data Independence and differentiate between logical and physical data independence.', by: 1 },
  { code: 'DBMS-SA2-02', unit: 1, topic: 'Weak Entity Sets', marks: 2, type: 'Short Answer', diff: 'Easy', bloom: 'Remember', text: 'What is a Weak Entity Set in an ER diagram? Give one example.', by: 3 },
  { code: 'DBMS-SA2-03', unit: 1, topic: 'DBMS vs File System', marks: 2, type: 'Short Answer', diff: 'Easy', bloom: 'Understand', text: 'List any four advantages of a DBMS over a traditional file-processing system.', by: 1 },
  { code: 'DBMS-SA2-04', unit: 2, topic: 'Selection and Projection', marks: 2, type: 'Short Answer', diff: 'Medium', bloom: 'Apply', text: 'Write the relational algebra symbols and purpose for Selection and Projection.', by: 3 },
  { code: 'DBMS-SA2-05', unit: 2, topic: 'Relational Keys', marks: 2, type: 'Short Answer', diff: 'Easy', bloom: 'Remember', text: 'Distinguish between Super Key, Candidate Key, and Primary Key.', by: 1 },
  { code: 'DBMS-SA2-06', unit: 2, topic: 'SQL DDL and DML', marks: 2, type: 'Short Answer', diff: 'Easy', bloom: 'Remember', text: 'Differentiate between DELETE, TRUNCATE, and DROP commands in SQL.', by: 3 },
  { code: 'DBMS-SA2-07', unit: 2, topic: 'Referential Integrity', marks: 2, type: 'Short Answer', diff: 'Medium', bloom: 'Understand', text: 'What is Referential Integrity? How is it enforced using Foreign Keys?', by: 1 },
  { code: 'DBMS-SA2-08', unit: 3, topic: 'Functional Dependency', marks: 2, type: 'Short Answer', diff: 'Easy', bloom: 'Remember', text: 'Define Functional Dependency with a suitable notation and example.', by: 3 },
  { code: 'DBMS-SA2-09', unit: 3, topic: 'Second Normal Form', marks: 2, type: 'Short Answer', diff: 'Medium', bloom: 'Understand', text: 'State the conditions required for a relation to be in Second Normal Form (2NF).', by: 1 },
  { code: 'DBMS-SA2-10', unit: 3, topic: 'Transitive Dependency', marks: 2, type: 'Short Answer', diff: 'Medium', bloom: 'Understand', text: 'What is Transitive Dependency in the context of 3NF?', by: 3 },
  { code: 'DBMS-SA2-11', unit: 4, topic: 'ACID Properties', marks: 2, type: 'Short Answer', diff: 'Easy', bloom: 'Remember', text: 'List the four ACID properties of a database transaction.', by: 1 },
  { code: 'DBMS-SA2-12', unit: 4, topic: 'Dirty Read Anomaly', marks: 2, type: 'Short Answer', diff: 'Medium', bloom: 'Understand', text: 'What is a Dirty Read problem in concurrent transaction execution?', by: 3 },
  { code: 'DBMS-SA2-13', unit: 4, topic: 'Lock Modes', marks: 2, type: 'Short Answer', diff: 'Medium', bloom: 'Remember', text: 'Differentiate between Shared Lock (S) and Exclusive Lock (X).', by: 1 },
  { code: 'DBMS-SA2-14', unit: 5, topic: 'Dense vs Sparse Index', marks: 2, type: 'Short Answer', diff: 'Easy', bloom: 'Remember', text: 'Compare Dense Index and Sparse Index in file organization.', by: 3 },
  { code: 'DBMS-SA2-15', unit: 5, topic: 'Log Checkpoints', marks: 2, type: 'Short Answer', diff: 'Medium', bloom: 'Understand', text: 'What is the purpose of a Checkpoint in log-based database recovery?', by: 1 },
  { code: 'DBMS-SA2-16', unit: 5, topic: 'Query Optimizer', marks: 2, type: 'Short Answer', diff: 'Medium', bloom: 'Understand', text: 'State the role of a Query Optimizer in a relational DBMS.', by: 3 },

  // Section B: 13 Short Answer (5 Marks each)
  { code: 'DBMS-SA5-01', unit: 1, topic: 'Three-Schema Architecture', marks: 5, type: 'Short Answer', diff: 'Medium', bloom: 'Understand', text: 'Explain the ANSI/SPARC Three-Level DBMS Architecture with a neat diagram description.', by: 1 },
  { code: 'DBMS-SA5-02', unit: 1, topic: 'EER Specialization', marks: 5, type: 'Short Answer', diff: 'Medium', bloom: 'Apply', text: 'Explain Specialization and Generalization in Extended ER (EER) modeling with examples.', by: 3 },
  { code: 'DBMS-SA5-03', unit: 2, topic: 'Outer Joins', marks: 5, type: 'Short Answer', diff: 'Medium', bloom: 'Apply', text: 'Explain Natural Join, Left Outer Join, and Right Outer Join in Relational Algebra with examples.', by: 1 },
  { code: 'DBMS-SA5-04', unit: 2, topic: 'SQL Grouping and Having', marks: 5, type: 'Short Answer', diff: 'Medium', bloom: 'Apply', text: 'Explain GROUP BY and HAVING clauses in SQL with a query example on an Employee table.', by: 3 },
  { code: 'DBMS-SA5-05', unit: 2, topic: 'Database Views', marks: 5, type: 'Short Answer', diff: 'Medium', bloom: 'Understand', text: 'What are Database Views? Discuss updatable vs non-updatable views with examples.', by: 1 },
  { code: 'DBMS-SA5-06', unit: 3, topic: 'Lossless Decomposition', marks: 5, type: 'Short Answer', diff: 'Hard', bloom: 'Analyze', text: 'Explain Lossless-Join Decomposition and Dependency Preservation properties.', by: 3 },
  { code: 'DBMS-SA5-07', unit: 3, topic: 'BCNF vs 3NF', marks: 5, type: 'Short Answer', diff: 'Hard', bloom: 'Analyze', text: 'Compare Third Normal Form (3NF) and Boyce-Codd Normal Form (BCNF) with a counterexample.', by: 1 },
  { code: 'DBMS-SA5-08', unit: 4, topic: 'Transaction States', marks: 5, type: 'Short Answer', diff: 'Easy', bloom: 'Understand', text: 'Describe the Transaction State Transition Diagram (Active, Partially Committed, Failed, Aborted, Committed).', by: 3 },
  { code: 'DBMS-SA5-09', unit: 4, topic: 'Conflict Serializability', marks: 5, type: 'Short Answer', diff: 'Hard', bloom: 'Analyze', text: 'Explain Conflict Serializability and how a Precedence Graph is used to test it.', by: 1 },
  { code: 'DBMS-SA5-10', unit: 4, topic: 'Strict Two-Phase Locking', marks: 5, type: 'Short Answer', diff: 'Medium', bloom: 'Understand', text: 'Explain Strict Two-Phase Locking (Strict 2PL) and how it prevents cascading aborts.', by: 3 },
  { code: 'DBMS-SA5-11', unit: 5, topic: 'B-Tree vs B+ Tree', marks: 5, type: 'Short Answer', diff: 'Medium', bloom: 'Understand', text: 'Compare B-Tree and B+ Tree indexing structures for database range queries.', by: 1 },
  { code: 'DBMS-SA5-12', unit: 5, topic: 'Extendible Hashing', marks: 5, type: 'Short Answer', diff: 'Hard', bloom: 'Apply', text: 'Explain Static Hashing vs Extendible Hashing and how bucket overflow is handled.', by: 3 },
  { code: 'DBMS-SA5-13', unit: 5, topic: 'Deferred vs Immediate Update', marks: 5, type: 'Short Answer', diff: 'Medium', bloom: 'Understand', text: 'Differentiate between Deferred Update and Immediate Update recovery techniques.', by: 1 },

  // Section C: 10 Long Answer (10 Marks each)
  { code: 'DBMS-LA10-01', unit: 1, topic: 'ER Schema Conversion', marks: 10, type: 'Long Answer', diff: 'Hard', bloom: 'Create', text: 'Design a complete ER diagram for a University Examination Management System showing entities, attributes, cardinalities, and participation constraints, and convert it to relational schemas.', by: 1 },
  { code: 'DBMS-LA10-02', unit: 2, topic: 'Nested SQL Subqueries', marks: 10, type: 'Long Answer', diff: 'Hard', bloom: 'Apply', text: 'Given schemas Student(sid, sname, dept), Course(cid, cname, credits), and Enrolled(sid, cid, grade), write SQL queries for nested subqueries, joins, and aggregate rankings.', by: 3 },
  { code: 'DBMS-LA10-03', unit: 3, topic: 'Multi-Level Normalization', marks: 10, type: 'Long Answer', diff: 'Hard', bloom: 'Analyze', text: 'Define 1NF, 2NF, 3NF, and BCNF. Normalize a given unnormalized Invoice relation step by step up to BCNF with justification.', by: 1 },
  { code: 'DBMS-LA10-04', unit: 3, topic: 'Canonical Cover', marks: 10, type: 'Long Answer', diff: 'Hard', bloom: 'Apply', text: 'Explain Armstrong Axioms and Canonical Cover. Compute the canonical cover and all candidate keys for R(A,B,C,D,E) with FDs A->BC, CD->E, B->D, E->A.', by: 3 },
  { code: 'DBMS-LA10-05', unit: 4, topic: 'Timestamp Ordering Protocol', marks: 10, type: 'Long Answer', diff: 'Hard', bloom: 'Evaluate', text: 'Discuss Timestamp-Based Ordering Protocol and Thomas Write Rule. Compare lock-based vs timestamp-based concurrency control.', by: 1 },
  { code: 'DBMS-LA10-06', unit: 4, topic: 'Deadlock Handling', marks: 10, type: 'Long Answer', diff: 'Medium', bloom: 'Analyze', text: 'Explain Deadlock Prevention (Wait-Die, Wound-Wait) and Deadlock Detection using Wait-For Graphs in DBMS.', by: 3 },
  { code: 'DBMS-LA10-07', unit: 5, topic: 'ARIES Recovery Algorithm', marks: 10, type: 'Long Answer', diff: 'Hard', bloom: 'Understand', text: 'Explain the three phases of the ARIES Recovery Algorithm (Analysis, Redo, Undo) with Write-Ahead Logging (WAL).', by: 1 },
  { code: 'DBMS-LA10-08', unit: 5, topic: 'Cost-Based Optimization', marks: 10, type: 'Long Answer', diff: 'Hard', bloom: 'Analyze', text: 'Describe the steps in Query Processing and Cost-Based Query Optimization using equivalence rules and join algorithms.', by: 3 },
  { code: 'DBMS-LA10-09', unit: 5, topic: 'B+ Tree Operations', marks: 10, type: 'Long Answer', diff: 'Medium', bloom: 'Apply', text: 'Illustrate insertion and deletion operations in a B+ Tree of order 4 with a step-by-step numerical example.', by: 1 },
  { code: 'DBMS-LA10-10', unit: 1, topic: 'Internal DBMS Architecture', marks: 10, type: 'Long Answer', diff: 'Medium', bloom: 'Understand', text: 'Explain the complete internal architecture of a DBMS including Storage Manager, Query Processor, and Transaction Manager components.', by: 3 },
];

const seedDemo = async () => {
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to run demo seed script in production environment.');
    process.exit(1);
  }
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB for demo seeding...');

    // 1. Admin & Global Settings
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
          institutionName: 'University Department of Computer Science',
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

    // 2. Demo Department (Computer Science) + Department Account
    let csDept = await Department.findOne({ code: 'CS' });
    if (!csDept) {
      csDept = await Department.create({
        name: 'Computer Science',
        code: 'CS',
        description: 'Department of Computer Science (BCS Academic Program)',
        headName: 'Dr. R. K. Deshmukh',
        contactEmail: 'cs.dept@examgen.edu',
        contactPhone: '020-25601100',
        isActive: true,
        createdBy: admin._id,
      });
    }

    const deptUser = await upsertUser({
      name: 'CS Department Coordinator',
      email: 'cs.dept@examgen.edu',
      password: DEMO_PASSWORD,
      role: 'department',
      departmentId: csDept._id,
      designation: 'Head of Department',
    });

    // 3. Four Approved Teachers + One Pending Teacher
    const t1 = await upsertUser({
      name: 'Prof. Anita Sharma',
      email: 'teacher1@examgen.edu',
      password: DEMO_PASSWORD,
      role: 'teacher',
      departmentId: csDept._id,
      employeeId: 'CS-FAC-01',
      designation: 'Assistant Professor',
      approvalStatus: 'approved',
    });
    const t2 = await upsertUser({
      name: 'Prof. Rahul Kulkarni',
      email: 'teacher2@examgen.edu',
      password: DEMO_PASSWORD,
      role: 'teacher',
      departmentId: csDept._id,
      employeeId: 'CS-FAC-02',
      designation: 'Assistant Professor',
      approvalStatus: 'approved',
    });
    const t3 = await upsertUser({
      name: 'Prof. Sneha Joshi',
      email: 'teacher3@examgen.edu',
      password: DEMO_PASSWORD,
      role: 'teacher',
      departmentId: csDept._id,
      employeeId: 'CS-FAC-03',
      designation: 'Associate Professor',
      approvalStatus: 'approved',
    });
    const t4 = await upsertUser({
      name: 'Prof. Vikram Patil',
      email: 'teacher4@examgen.edu',
      password: DEMO_PASSWORD,
      role: 'teacher',
      departmentId: csDept._id,
      employeeId: 'CS-FAC-04',
      designation: 'Assistant Professor',
      approvalStatus: 'approved',
    });
    const tPending = await upsertUser({
      name: 'Prof. Meera Nair',
      email: 'pending.teacher@examgen.edu',
      password: DEMO_PASSWORD,
      role: 'teacher',
      departmentId: csDept._id,
      employeeId: 'CS-FAC-05',
      designation: 'Lecturer',
      approvalStatus: 'pending',
    });

    const existingApproval = await TeacherApproval.findOne({ teacherId: tPending._id, departmentId: csDept._id });
    if (!existingApproval) {
      await TeacherApproval.create({
        teacherId: tPending._id,
        departmentId: csDept._id,
        status: 'pending',
        remarks: 'Awaiting department verification',
      });
    }

    // 4. Five Subjects
    const subjectDefs = [
      { code: 'CS301', name: 'DBMS', fullName: 'Database Management Systems', semester: 'Sem V', credits: 4 },
      { code: 'CS302', name: 'Java', fullName: 'Object Oriented Programming with Java', semester: 'Sem V', credits: 4 },
      { code: 'CS303', name: 'Python', fullName: 'Python Programming', semester: 'Sem V', credits: 4 },
      { code: 'CS304', name: 'Data Structures', fullName: 'Data Structures & Algorithms', semester: 'Sem V', credits: 4 },
      { code: 'CS305', name: 'Computer Networks', fullName: 'Computer Networks', semester: 'Sem V', credits: 4 },
    ];

    const subjectsByName = {};
    for (const s of subjectDefs) {
      let subj = await Subject.findOne({ departmentId: csDept._id, code: s.code });
      if (!subj) {
        subj = await Subject.create({
          name: s.name,
          code: s.code,
          departmentId: csDept._id,
          description: s.fullName,
          semester: s.semester,
          credits: s.credits,
          status: 'active',
          createdBy: deptUser._id,
        });
      }
      subjectsByName[s.name] = subj;
    }

    // 5. Exact Teacher-Subject Assignments (M:N)
    // Teacher 1: DBMS, Java
    // Teacher 2: Python, Data Structures
    // Teacher 3: DBMS, Computer Networks
    // Teacher 4: Java, Python
    const assignments = [
      [t1, subjectsByName['DBMS']],
      [t1, subjectsByName['Java']],
      [t2, subjectsByName['Python']],
      [t2, subjectsByName['Data Structures']],
      [t3, subjectsByName['DBMS']],
      [t3, subjectsByName['Computer Networks']],
      [t4, subjectsByName['Java']],
      [t4, subjectsByName['Python']],
    ];

    for (const [teacher, subj] of assignments) {
      await TeacherSubjectAssignment.findOneAndUpdate(
        { teacherId: teacher._id, subjectId: subj._id },
        {
          $setOnInsert: {
            teacherId: teacher._id,
            subjectId: subj._id,
            departmentId: csDept._id,
            assignedBy: deptUser._id,
            assignedDate: new Date(),
            status: 'active',
          },
        },
        { upsert: true, new: true }
      );
    }

    // 6. Sample DBMS Syllabus (v1.0)
    const dbmsSubj = subjectsByName['DBMS'];
    let dbmsSyllabus = await Syllabus.findOne({ departmentId: csDept._id, subjectId: dbmsSubj._id, version: '1.0' });
    if (!dbmsSyllabus) {
      dbmsSyllabus = await Syllabus.create({
        departmentId: csDept._id,
        subjectId: dbmsSubj._id,
        version: '1.0',
        title: 'BCS DBMS Syllabus 2025-26',
        academicYear: '2025-26',
        isActive: true,
        status: 'approved',
        createdBy: deptUser._id,
        approvedBy: deptUser._id,
        units: [
          {
            unitNumber: 1,
            title: 'Database Concepts & ER Modeling',
            hours: 8,
            topics: [
              { topicNumber: '1.1', title: 'Database Architecture & Data Independence', learningOutcomes: [{ code: 'CO1', description: 'Explain DBMS architecture and data models' }] },
              { topicNumber: '1.2', title: 'ER & EER Modeling', learningOutcomes: [{ code: 'CO1', description: 'Design ER diagrams for real-world domains' }] },
            ],
          },
          {
            unitNumber: 2,
            title: 'Relational Model & SQL',
            hours: 10,
            topics: [
              { topicNumber: '2.1', title: 'Relational Algebra & Keys', learningOutcomes: [{ code: 'CO2', description: 'Formulate relational algebra queries' }] },
              { topicNumber: '2.2', title: 'SQL Queries, Joins & Constraints', learningOutcomes: [{ code: 'CO2', description: 'Write complex SQL queries' }] },
            ],
          },
          {
            unitNumber: 3,
            title: 'Normalization & Schema Design',
            hours: 8,
            topics: [
              { topicNumber: '3.1', title: 'Functional Dependencies & Canonical Cover', learningOutcomes: [{ code: 'CO3', description: 'Analyze functional dependencies' }] },
              { topicNumber: '3.2', title: '1NF, 2NF, 3NF & BCNF', learningOutcomes: [{ code: 'CO3', description: 'Normalize relational schemas' }] },
            ],
          },
          {
            unitNumber: 4,
            title: 'Transactions & Concurrency Control',
            hours: 10,
            topics: [
              { topicNumber: '4.1', title: 'ACID Properties & Serializability', learningOutcomes: [{ code: 'CO4', description: 'Verify conflict serializability' }] },
              { topicNumber: '4.2', title: 'Locking, 2PL & Deadlock Handling', learningOutcomes: [{ code: 'CO4', description: 'Apply concurrency control protocols' }] },
            ],
          },
          {
            unitNumber: 5,
            title: 'Indexing, Query Optimization & Recovery',
            hours: 9,
            topics: [
              { topicNumber: '5.1', title: 'B+ Trees & Hashing', learningOutcomes: [{ code: 'CO5', description: 'Evaluate indexing techniques' }] },
              { topicNumber: '5.2', title: 'Log-Based & ARIES Recovery', learningOutcomes: [{ code: 'CO5', description: 'Explain database recovery mechanisms' }] },
            ],
          },
        ],
      });
    }

    // 7. Question Bank Template for DBMS
    let template = await QuestionBankTemplate.findOne({ departmentId: csDept._id, name: 'DBMS Standard Question Bank Template' });
    if (!template) {
      template = await QuestionBankTemplate.create({
        name: 'DBMS Standard Question Bank Template',
        version: '1.0',
        departmentId: csDept._id,
        subjectId: dbmsSubj._id,
        assignedTeachers: [t1._id, t3._id],
        permittedQuestionTypes: ['MCQ', 'Short Answer', 'Long Answer', 'Numerical', 'Proof-Based'],
        allowedMarks: [2, 5, 10],
        instructions: 'Use this template for CS301 DBMS questions. Ensure Unit (1-5) and Bloom Level are accurate.',
        status: 'active',
        createdBy: deptUser._id,
      });
    }

    // 8. DBMS Questions (Initially Pending! Never auto-approved!)
    let insertedQuestions = 0;
    for (const q of DBMS_QUESTIONS) {
      const existingQ = await Question.findOne({ departmentId: csDept._id, questionCode: q.code });
      if (!existingQ) {
        await Question.create({
          questionCode: q.code,
          departmentId: csDept._id,
          subjectId: dbmsSubj._id,
          syllabusId: dbmsSyllabus._id,
          syllabusVersion: dbmsSyllabus.version,
          unitNumber: q.unit,
          unitTitle: `Unit ${q.unit}`,
          topic: q.topic,
          questionText: q.text,
          normalizedText: normalizeText(q.text),
          questionType: q.type,
          language: 'English',
          marks: q.marks,
          difficulty: q.diff,
          bloomLevel: q.bloom,
          answer: `Model answer for ${q.code}`,
          markingRubric: `Standard ${q.marks}-mark rubric`,
          createdBy: q.by === 1 ? t1._id : t3._id,
          approvalStatus: 'Pending',
          similarityStatus: 'Unique',
        });
        insertedQuestions++;
      }
    }

    // 9. DBMS Examination Paper Pattern (60 Marks: Sec A 5x2m, Sec B 4x5m, Sec C 3x10m)
    const existingPattern = await PaperPattern.findOne({ departmentId: csDept._id, subjectId: dbmsSubj._id, name: 'BCS DBMS End-Semester Pattern (60M)' });
    if (!existingPattern) {
      await PaperPattern.create({
        name: 'BCS DBMS End-Semester Pattern (60M)',
        version: '1.0',
        departmentId: csDept._id,
        subjectId: dbmsSubj._id,
        syllabusId: dbmsSyllabus._id,
        syllabusVersion: dbmsSyllabus.version,
        durationMinutes: 150,
        totalMarks: 60,
        preventRepeatAcrossSets: true,
        status: 'approved',
        isPublished: true,
        isActive: true,
        versionNumber: 1,
        publishedAt: new Date(),
        publishedBy: deptUser._id,
        createdBy: deptUser._id,
        approvedBy: deptUser._id,
        sections: [
          {
            sectionName: 'A',
            title: 'Section A (Short Answer - 2 Marks)',
            questionType: 'Short Answer',
            numQuestions: 5,
            compulsoryCount: 5,
            optionalCount: 0,
            marksPerQuestion: 2,
            totalSectionMarks: 10,
          },
          {
            sectionName: 'B',
            title: 'Section B (Short Answer - 5 Marks)',
            questionType: 'Short Answer',
            numQuestions: 4,
            compulsoryCount: 4,
            optionalCount: 0,
            marksPerQuestion: 5,
            totalSectionMarks: 20,
          },
          {
            sectionName: 'C',
            title: 'Section C (Long Answer - 10 Marks)',
            questionType: 'Long Answer',
            numQuestions: 3,
            compulsoryCount: 3,
            optionalCount: 0,
            marksPerQuestion: 10,
            totalSectionMarks: 30,
          },
        ],
      });
    }

    console.log('Demo seed completed idempotently.');
    console.log(`- Department: ${csDept.name} (${csDept.code})`);
    console.log(`- Teachers: 4 approved + 1 pending`);
    console.log(`- Subjects: ${Object.keys(subjectsByName).join(', ')}`);
    console.log(`- DBMS Questions inserted this run (Pending): ${insertedQuestions}`);

    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('Demo Seed Error:', err);
    process.exit(1);
  }
};

seedDemo();
