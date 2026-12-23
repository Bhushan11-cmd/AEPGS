require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const connectDB = require('../config/db');

const User = require('../models/User');
const TeacherApproval = require('../models/TeacherApproval');
const TeacherQualification = require('../models/TeacherQualification');
const TeacherSubjectAssignment = require('../models/TeacherSubjectAssignment');
const Department = require('../models/Department');
const Subject = require('../models/Subject');
const Syllabus = require('../models/Syllabus');
const QuestionBankTemplate = require('../models/QuestionBankTemplate');
const QuestionBankUpload = require('../models/QuestionBankUpload');
const QuestionImportError = require('../models/QuestionImportError');
const Question = require('../models/Question');
const PaperPattern = require('../models/PaperPattern');
const PaperPatternAssignment = require('../models/PaperPatternAssignment');
const PaperPatternVersion = require('../models/PaperPatternVersion');
const PaperBatch = require('../models/PaperBatch');
const PaperSet = require('../models/PaperSet');
const Notification = require('../models/Notification');
const EmailLog = require('../models/EmailLog');
const AuditLog = require('../models/AuditLog');

const COLLECTIONS_TO_CLEAR = [
  ['PaperSet', PaperSet],
  ['PaperBatch', PaperBatch],
  ['PaperPatternAssignment', PaperPatternAssignment],
  ['PaperPatternVersion', PaperPatternVersion],
  ['PaperPattern', PaperPattern],
  ['QuestionImportError', QuestionImportError],
  ['QuestionBankUpload', QuestionBankUpload],
  ['Question', Question],
  ['QuestionBankTemplate', QuestionBankTemplate],
  ['Syllabus', Syllabus],
  ['TeacherSubjectAssignment', TeacherSubjectAssignment],
  ['TeacherQualification', TeacherQualification],
  ['TeacherApproval', TeacherApproval],
  ['Subject', Subject],
  ['Notification', Notification],
  ['EmailLog', EmailLog],
  ['User', User],
  ['Department', Department],
];

const resetAppData = async () => {
  await connectDB();
  console.log('--- Resetting Application Data (Preserving Database, Schemas & SystemSettings) ---');

  const summary = {};
  for (const [name, Model] of COLLECTIONS_TO_CLEAR) {
    const res = await Model.deleteMany({});
    summary[name] = res.deletedCount || 0;
    console.log(`Cleared ${name}: ${summary[name]} record(s) removed`);
  }

  await AuditLog.create({
    userName: 'System',
    role: 'system',
    action: 'APPLICATION_DATA_RESET',
    recordType: 'System',
    details: { clearedCounts: summary, preservedCollections: ['SystemSetting', 'AuditLog'] },
  });

  console.log('--- Application Data Reset Complete ---');
  await mongoose.disconnect();
};

resetAppData()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Reset failed:', err);
    process.exit(1);
  });
