require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const User = require('../models/User');
const Department = require('../models/Department');
const TeacherApproval = require('../models/TeacherApproval');
const Subject = require('../models/Subject');
const Syllabus = require('../models/Syllabus');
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

const upsertSyllabus = async ({
  departmentId,
  subjectId,
  courseProgram = 'BCS',
  semester = 'Sem V',
  version = '1.0',
  title,
  academicYear = '2025-26',
  units = [],
  createdBy,
}) => {
  let syl = await Syllabus.findOne({ departmentId, subjectId, version });
  if (!syl) {
    syl = await Syllabus.create({
      departmentId,
      subjectId,
      courseProgram,
      semester,
      version,
      title,
      academicYear,
      isActive: true,
      status: 'approved',
      units,
      createdBy,
      approvedBy: createdBy,
      publishedAt: new Date(),
    });
  }
  return syl;
};

const DEMO_SYLLABI = {
  DBMS: {
    title: 'BCS DBMS Syllabus 2025-26',
    courseProgram: 'BCS',
    semester: 'Sem V',
    units: [
      {
        unitNumber: 1,
        title: 'Database Concepts & ER Modeling',
        hours: 8,
        marksWeightage: 12,
        topics: [
          {
            topicNumber: '1.1',
            title: 'DBMS Architecture & Data Independence',
            subtopics: ['Three-Schema Architecture', 'Logical vs Physical Independence', 'Data Models'],
            learningOutcomes: [{ code: 'CO1', description: 'Explain DBMS architecture and data abstraction levels' }],
          },
          {
            topicNumber: '1.2',
            title: 'ER & Extended ER Modeling',
            subtopics: ['Entities & Weak Entities', 'Cardinality Constraints', 'Specialization & Generalization'],
            learningOutcomes: [{ code: 'CO1', description: 'Design ER and EER diagrams for real-world schemas' }],
          },
        ],
      },
      {
        unitNumber: 2,
        title: 'Relational Model & SQL',
        hours: 10,
        marksWeightage: 14,
        topics: [
          {
            topicNumber: '2.1',
            title: 'Relational Algebra & Integrity Keys',
            subtopics: ['Selection & Projection', 'Joins', 'Primary, Candidate & Foreign Keys'],
            learningOutcomes: [{ code: 'CO2', description: 'Formulate relational algebra expressions cleanly' }],
          },
          {
            topicNumber: '2.2',
            title: 'SQL DDL, DML, Subqueries & Views',
            subtopics: ['GROUP BY & HAVING', 'Nested Subqueries', 'Database Views'],
            learningOutcomes: [{ code: 'CO2', description: 'Write complex SQL queries and enforce constraints' }],
          },
        ],
      },
      {
        unitNumber: 3,
        title: 'Normalization & Schema Design',
        hours: 8,
        marksWeightage: 12,
        topics: [
          {
            topicNumber: '3.1',
            title: 'Functional Dependencies & Canonical Cover',
            subtopics: ['Armstrong Axioms', 'Attribute Closure', 'Lossless-Join Decomposition'],
            learningOutcomes: [{ code: 'CO3', description: 'Analyze functional dependencies and candidate keys' }],
          },
          {
            topicNumber: '3.2',
            title: 'Normal Forms (1NF to BCNF)',
            subtopics: ['Partial & Transitive Dependencies', '3NF vs BCNF'],
            learningOutcomes: [{ code: 'CO3', description: 'Normalize relational schemas without data anomalies' }],
          },
        ],
      },
      {
        unitNumber: 4,
        title: 'Transactions & Concurrency Control',
        hours: 10,
        marksWeightage: 12,
        topics: [
          {
            topicNumber: '4.1',
            title: 'ACID Properties & Serializability',
            subtopics: ['Transaction States', 'Conflict Serializability', 'Precedence Graphs'],
            learningOutcomes: [{ code: 'CO4', description: 'Verify serializability of concurrent schedules' }],
          },
          {
            topicNumber: '4.2',
            title: 'Locking, Timestamping & Deadlock Handling',
            subtopics: ['Strict 2PL', 'Timestamp Ordering', 'Wait-Die & Wound-Wait'],
            learningOutcomes: [{ code: 'CO4', description: 'Apply concurrency control and deadlock prevention' }],
          },
        ],
      },
      {
        unitNumber: 5,
        title: 'Indexing, Query Optimization & Recovery',
        hours: 9,
        marksWeightage: 10,
        topics: [
          {
            topicNumber: '5.1',
            title: 'B+ Trees, Hashing & Cost Optimization',
            subtopics: ['Dense vs Sparse Index', 'Extendible Hashing', 'Query Optimizer'],
            learningOutcomes: [{ code: 'CO5', description: 'Evaluate indexing structures and query plans' }],
          },
          {
            topicNumber: '5.2',
            title: 'Database Recovery Techniques',
            subtopics: ['Checkpoints', 'Deferred vs Immediate Update', 'ARIES Algorithm'],
            learningOutcomes: [{ code: 'CO5', description: 'Explain WAL and log-based crash recovery' }],
          },
        ],
      },
    ],
  },
  Java: {
    title: 'BCS Java Programming Syllabus 2025-26',
    courseProgram: 'BCS',
    semester: 'Sem V',
    units: [
      {
        unitNumber: 1,
        title: 'Java Fundamentals & OOP Concepts',
        hours: 8,
        marksWeightage: 12,
        topics: [
          {
            topicNumber: '1.1',
            title: 'JVM Architecture & Language Basics',
            subtopics: ['JDK/JRE/JVM', 'Data Types & Operators', 'Control Flow'],
            learningOutcomes: [{ code: 'CO1', description: 'Explain platform independence and Java memory model' }],
          },
          {
            topicNumber: '1.2',
            title: 'Classes, Objects & Constructors',
            subtopics: ['this Keyword', 'Method Overloading', 'Static Members'],
            learningOutcomes: [{ code: 'CO1', description: 'Design encapsulated Java classes and constructors' }],
          },
        ],
      },
      {
        unitNumber: 2,
        title: 'Inheritance, Interfaces & Packages',
        hours: 9,
        marksWeightage: 12,
        topics: [
          {
            topicNumber: '2.1',
            title: 'Inheritance & Polymorphism',
            subtopics: ['Method Overriding', 'super & final Keywords', 'Dynamic Method Dispatch'],
            learningOutcomes: [{ code: 'CO2', description: 'Apply inheritance and runtime polymorphism' }],
          },
          {
            topicNumber: '2.2',
            title: 'Abstract Classes, Interfaces & Packages',
            subtopics: ['Multiple Inheritance via Interfaces', 'Access Modifiers', 'Packages'],
            learningOutcomes: [{ code: 'CO2', description: 'Modularize applications with interfaces and packages' }],
          },
        ],
      },
      {
        unitNumber: 3,
        title: 'Exception Handling & Multithreading',
        hours: 9,
        marksWeightage: 12,
        topics: [
          {
            topicNumber: '3.1',
            title: 'Exception Hierarchy & Custom Exceptions',
            subtopics: ['Checked vs Unchecked', 'try-catch-finally', 'throw vs throws'],
            learningOutcomes: [{ code: 'CO3', description: 'Build resilient fault-tolerant Java code' }],
          },
          {
            topicNumber: '3.2',
            title: 'Threads, Synchronization & Concurrency',
            subtopics: ['Thread Lifecycle', 'Runnable vs Thread', 'synchronized & Inter-thread Communication'],
            learningOutcomes: [{ code: 'CO3', description: 'Implement thread-safe concurrent programs' }],
          },
        ],
      },
      {
        unitNumber: 4,
        title: 'Collections Framework & Generics',
        hours: 9,
        marksWeightage: 12,
        topics: [
          {
            topicNumber: '4.1',
            title: 'Generics & Core Collection Interfaces',
            subtopics: ['List, Set, Map', 'ArrayList vs LinkedList', 'HashMap & TreeMap'],
            learningOutcomes: [{ code: 'CO4', description: 'Select appropriate generic data structures' }],
          },
          {
            topicNumber: '4.2',
            title: 'Iterators, Comparators & Lambda Streams',
            subtopics: ['Comparable vs Comparator', 'Functional Interfaces', 'Stream API'],
            learningOutcomes: [{ code: 'CO4', description: 'Process collections declaratively with Java Streams' }],
          },
        ],
      },
      {
        unitNumber: 5,
        title: 'File I/O, Networking & JDBC',
        hours: 10,
        marksWeightage: 12,
        topics: [
          {
            topicNumber: '5.1',
            title: 'Java I/O Streams & Serialization',
            subtopics: ['Byte & Character Streams', 'Buffered I/O', 'Object Serialization'],
            learningOutcomes: [{ code: 'CO5', description: 'Read, write, and serialize persistent objects' }],
          },
          {
            topicNumber: '5.2',
            title: 'JDBC & Socket Programming',
            subtopics: ['JDBC Drivers', 'PreparedStatement & ResultSet', 'TCP Sockets'],
            learningOutcomes: [{ code: 'CO5', description: 'Connect Java applications to relational databases' }],
          },
        ],
      },
    ],
  },
  'Computer Networks': {
    title: 'BCS Computer Networks Syllabus 2025-26',
    courseProgram: 'BCS',
    semester: 'Sem V',
    units: [
      {
        unitNumber: 1,
        title: 'Network Models & Physical Layer',
        hours: 8,
        marksWeightage: 12,
        topics: [
          {
            topicNumber: '1.1',
            title: 'OSI & TCP/IP Reference Models',
            subtopics: ['Layer Responsibilities', 'Encapsulation', 'Network Topologies'],
            learningOutcomes: [{ code: 'CO1', description: 'Compare OSI and TCP/IP layered architectures' }],
          },
          {
            topicNumber: '1.2',
            title: 'Transmission Media & Switching',
            subtopics: ['Guided vs Unguided Media', 'Circuit vs Packet Switching', 'Bandwidth & Latency'],
            learningOutcomes: [{ code: 'CO1', description: 'Analyze physical transmission characteristics' }],
          },
        ],
      },
      {
        unitNumber: 2,
        title: 'Data Link Layer & MAC Protocols',
        hours: 9,
        marksWeightage: 12,
        topics: [
          {
            topicNumber: '2.1',
            title: 'Framing, Error Detection & Flow Control',
            subtopics: ['CRC & Checksum', 'Stop-and-Wait', 'Sliding Window ARQ'],
            learningOutcomes: [{ code: 'CO2', description: 'Design reliable frame transmission protocols' }],
          },
          {
            topicNumber: '2.2',
            title: 'Medium Access Control & Ethernet',
            subtopics: ['CSMA/CD & CSMA/CA', 'IEEE 802.3 Ethernet', 'VLANs & Switching'],
            learningOutcomes: [{ code: 'CO2', description: 'Evaluate shared channel access protocols' }],
          },
        ],
      },
      {
        unitNumber: 3,
        title: 'Network Layer & Routing Algorithms',
        hours: 10,
        marksWeightage: 14,
        topics: [
          {
            topicNumber: '3.1',
            title: 'IPv4/IPv6 Addressing & Subnetting',
            subtopics: ['CIDR Notation', 'NAT & DHCP', 'ICMP & ARP'],
            learningOutcomes: [{ code: 'CO3', description: 'Design IP addressing schemes and CIDR subnets' }],
          },
          {
            topicNumber: '3.2',
            title: 'Routing Protocols',
            subtopics: ['Distance Vector (RIP)', 'Link State (OSPF)', 'BGP Overview'],
            learningOutcomes: [{ code: 'CO3', description: 'Apply shortest-path and distance-vector routing' }],
          },
        ],
      },
      {
        unitNumber: 4,
        title: 'Transport Layer (TCP & UDP)',
        hours: 9,
        marksWeightage: 12,
        topics: [
          {
            topicNumber: '4.1',
            title: 'UDP & TCP Connection Management',
            subtopics: ['Ports & Multiplexing', '3-Way Handshake', 'TCP Segment Structure'],
            learningOutcomes: [{ code: 'CO4', description: 'Contrast connectionless and connection-oriented transport' }],
          },
          {
            topicNumber: '4.2',
            title: 'Congestion & Flow Control',
            subtopics: ['Slow Start & AIMD', 'Token/Leaky Bucket', 'QoS Metrics'],
            learningOutcomes: [{ code: 'CO4', description: 'Analyze TCP congestion control mechanisms' }],
          },
        ],
      },
      {
        unitNumber: 5,
        title: 'Application Layer & Network Security',
        hours: 9,
        marksWeightage: 10,
        topics: [
          {
            topicNumber: '5.1',
            title: 'Core Internet Protocols',
            subtopics: ['DNS Resolution', 'HTTP/HTTPS', 'SMTP, IMAP & FTP'],
            learningOutcomes: [{ code: 'CO5', description: 'Explain application-layer client/server protocols' }],
          },
          {
            topicNumber: '5.2',
            title: 'Cryptography, TLS & Firewalls',
            subtopics: ['Symmetric vs Asymmetric Keys', 'TLS/SSL Handshake', 'Firewalls & VPNs'],
            learningOutcomes: [{ code: 'CO5', description: 'Describe cryptographic safeguards for network traffic' }],
          },
        ],
      },
    ],
  },
  'Operating Systems': {
    title: 'IT Operating Systems Syllabus 2025-26',
    courseProgram: 'B.Sc. IT',
    semester: 'Sem V',
    units: [
      {
        unitNumber: 1,
        title: 'OS Overview & System Architecture',
        hours: 8,
        marksWeightage: 12,
        topics: [
          {
            topicNumber: '1.1',
            title: 'Operating System Services & Kernels',
            subtopics: ['Monolithic vs Microkernel', 'User vs Kernel Mode', 'System Calls'],
            learningOutcomes: [{ code: 'CO1', description: 'Explain OS structures and privileged execution' }],
          },
          {
            topicNumber: '1.2',
            title: 'Virtualization & Booting',
            subtopics: ['Interrupts & Traps', 'Bootloader Flow', 'Hypervisors'],
            learningOutcomes: [{ code: 'CO1', description: 'Understand OS initialization and hardware abstraction' }],
          },
        ],
      },
      {
        unitNumber: 2,
        title: 'Process Management & CPU Scheduling',
        hours: 9,
        marksWeightage: 12,
        topics: [
          {
            topicNumber: '2.1',
            title: 'Processes, PCB & Threads',
            subtopics: ['Process States', 'Context Switching', 'User vs Kernel Threads'],
            learningOutcomes: [{ code: 'CO2', description: 'Trace process lifecycle and multithreading models' }],
          },
          {
            topicNumber: '2.2',
            title: 'CPU Scheduling Algorithms',
            subtopics: ['FCFS, SJF, SRTF', 'Priority & Round Robin', 'Multilevel Feedback Queue'],
            learningOutcomes: [{ code: 'CO2', description: 'Compute waiting and turnaround times for schedules' }],
          },
        ],
      },
      {
        unitNumber: 3,
        title: 'Process Synchronization & Deadlocks',
        hours: 10,
        marksWeightage: 14,
        topics: [
          {
            topicNumber: '3.1',
            title: 'Critical Section & Synchronization Primitives',
            subtopics: ['Race Conditions', 'Mutexes & Semaphores', 'Producer-Consumer & Readers-Writers'],
            learningOutcomes: [{ code: 'CO3', description: 'Solve classical concurrency synchronization problems' }],
          },
          {
            topicNumber: '3.2',
            title: 'Deadlock Conditions & Avoidance',
            subtopics: ['Coffman Conditions', 'Banker Algorithm', 'Deadlock Detection & Recovery'],
            learningOutcomes: [{ code: 'CO3', description: 'Verify safe states using Banker algorithm' }],
          },
        ],
      },
      {
        unitNumber: 4,
        title: 'Memory Management & Virtual Memory',
        hours: 10,
        marksWeightage: 12,
        topics: [
          {
            topicNumber: '4.1',
            title: 'Contiguous Allocation, Paging & Segmentation',
            subtopics: ['Internal vs External Fragmentation', 'TLB & Page Tables', 'Multi-level Paging'],
            learningOutcomes: [{ code: 'CO4', description: 'Translate logical addresses using paging hardware' }],
          },
          {
            topicNumber: '4.2',
            title: 'Demand Paging & Page Replacement',
            subtopics: ['FIFO, Optimal & LRU', 'Thrashing', 'Working Set Model'],
            learningOutcomes: [{ code: 'CO4', description: 'Evaluate page fault rates across replacement policies' }],
          },
        ],
      },
      {
        unitNumber: 5,
        title: 'File Systems & I/O Management',
        hours: 8,
        marksWeightage: 10,
        topics: [
          {
            topicNumber: '5.1',
            title: 'File Organization & Allocation Methods',
            subtopics: ['Contiguous, Linked & Indexed Allocation', 'Inodes', 'Directory Structures'],
            learningOutcomes: [{ code: 'CO5', description: 'Compare file allocation strategies and metadata' }],
          },
          {
            topicNumber: '5.2',
            title: 'Disk Scheduling & RAID',
            subtopics: ['SSTF, SCAN & C-SCAN', 'RAID Levels 0-6', 'DMA & I/O Buffering'],
            learningOutcomes: [{ code: 'CO5', description: 'Calculate disk seek times and evaluate RAID levels' }],
          },
        ],
      },
    ],
  },
  'Web Technologies': {
    title: 'IT Web Technologies Syllabus 2025-26',
    courseProgram: 'B.Sc. IT',
    semester: 'Sem V',
    units: [
      {
        unitNumber: 1,
        title: 'Web Architecture, HTML5 & CSS3',
        hours: 8,
        marksWeightage: 12,
        topics: [
          {
            topicNumber: '1.1',
            title: 'HTTP Fundamentals & Semantic HTML5',
            subtopics: ['HTTP Methods & Status Codes', 'Semantic Tags', 'Forms & Accessibility'],
            learningOutcomes: [{ code: 'CO1', description: 'Build accessible semantic HTML5 web documents' }],
          },
          {
            topicNumber: '1.2',
            title: 'CSS3 Layout & Responsive Design',
            subtopics: ['Box Model', 'Flexbox & CSS Grid', 'Media Queries & Tailwind CSS'],
            learningOutcomes: [{ code: 'CO1', description: 'Design responsive mobile-first layouts' }],
          },
        ],
      },
      {
        unitNumber: 2,
        title: 'Modern JavaScript & Browser APIs',
        hours: 9,
        marksWeightage: 12,
        topics: [
          {
            topicNumber: '2.1',
            title: 'ES6+ Language Features',
            subtopics: ['Closures & Scope', 'Promises & async/await', 'Destructuring & Modules'],
            learningOutcomes: [{ code: 'CO2', description: 'Write modular asynchronous JavaScript' }],
          },
          {
            topicNumber: '2.2',
            title: 'DOM Manipulation & Fetch API',
            subtopics: ['Event Delegation', 'Fetch & JSON Handling', 'Web Storage'],
            learningOutcomes: [{ code: 'CO2', description: 'Build interactive client-side interfaces' }],
          },
        ],
      },
      {
        unitNumber: 3,
        title: 'Component-Based Frontend with React',
        hours: 10,
        marksWeightage: 12,
        topics: [
          {
            topicNumber: '3.1',
            title: 'JSX, Props, State & Hooks',
            subtopics: ['Virtual DOM', 'useState & useEffect', 'Custom Hooks & Context API'],
            learningOutcomes: [{ code: 'CO3', description: 'Architect reusable stateful React components' }],
          },
          {
            topicNumber: '3.2',
            title: 'Client Routing & Form Handling',
            subtopics: ['React Router', 'Protected Routes', 'Controlled Forms & Validation'],
            learningOutcomes: [{ code: 'CO3', description: 'Implement single-page application navigation' }],
          },
        ],
      },
      {
        unitNumber: 4,
        title: 'Backend Web APIs with Node.js & Express',
        hours: 9,
        marksWeightage: 12,
        topics: [
          {
            topicNumber: '4.1',
            title: 'Node.js Event Loop & Express Middleware',
            subtopics: ['Asynchronous I/O', 'Routing & Error Middleware', 'File Uploads'],
            learningOutcomes: [{ code: 'CO4', description: 'Build structured REST APIs using Express.js' }],
          },
          {
            topicNumber: '4.2',
            title: 'Database Persistence & Validation',
            subtopics: ['MongoDB & Mongoose Schemas', 'Indexing', 'Request Sanitization'],
            learningOutcomes: [{ code: 'CO4', description: 'Integrate NoSQL databases securely with APIs' }],
          },
        ],
      },
      {
        unitNumber: 5,
        title: 'Authentication, Security & Deployment',
        hours: 9,
        marksWeightage: 12,
        topics: [
          {
            topicNumber: '5.1',
            title: 'JWT Auth & Role-Based Access Control',
            subtopics: ['Password Hashing (bcrypt)', 'Stateless JWT Flows', 'RBAC Guards'],
            learningOutcomes: [{ code: 'CO5', description: 'Implement secure authentication and authorization' }],
          },
          {
            topicNumber: '5.2',
            title: 'OWASP Web Security & Cloud Hosting',
            subtopics: ['XSS, CSRF & NoSQL Injection Defense', 'CORS & Helmet', 'CI/CD Deployment'],
            learningOutcomes: [{ code: 'CO5', description: 'Harden and deploy full-stack web applications' }],
          },
        ],
      },
    ],
  },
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

    for (const [subjName, subj] of Object.entries(csSubjects)) {
      const def = DEMO_SYLLABI[subjName];
      await upsertSyllabus({
        departmentId: csDept._id,
        subjectId: subj._id,
        courseProgram: def.courseProgram,
        semester: def.semester,
        title: def.title,
        units: def.units,
        createdBy: csDeptUser._id,
      });
    }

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

    for (const [subjName, subj] of Object.entries(itSubjects)) {
      const def = DEMO_SYLLABI[subjName];
      await upsertSyllabus({
        departmentId: itDept._id,
        subjectId: subj._id,
        courseProgram: def.courseProgram,
        semester: def.semester,
        title: def.title,
        units: def.units,
        createdBy: itDeptUser._id,
      });
    }

    const totalSyllabi = await Syllabus.countDocuments({ version: '1.0', isActive: true });
    console.log('Demo seed completed idempotently (question bank left empty).');
    console.log(`- Departments: ${csDept.code}, ${itDept.code}`);
    console.log(`- Active Demo Syllabi (v1.0): ${totalSyllabi} across all subjects`);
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
