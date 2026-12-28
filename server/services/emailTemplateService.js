const EmailTemplate = require('../models/EmailTemplate');
const { escapeHtml } = require('../templates/baseLayout');
const welcomeEmail = require('../templates/welcomeEmail');
const teacherApprovalEmail = require('../templates/teacherApprovalEmail');
const questionReviewEmail = require('../templates/questionReviewEmail');
const paperSubmissionEmail = require('../templates/paperSubmissionEmail');
const paperApprovalEmail = require('../templates/paperApprovalEmail');
const passwordResetEmail = require('../templates/passwordResetEmail');

const LEGACY_TEMPLATES = {
  welcomeEmail,
  teacherApprovalEmail,
  questionReviewEmail,
  paperSubmissionEmail,
  paperApprovalEmail,
  passwordResetEmail,
};

const interpolate = (str = '', vars = {}, escape = false) =>
  String(str).replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key) => {
    const val = vars[key] !== undefined && vars[key] !== null ? String(vars[key]) : '';
    return escape ? escapeHtml(val) : val;
  });

const wrapExamportalCard = (heading, bodyInnerHtml, ctaText = 'Open Examportal Dashboard') => `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;color:#1e293b;">
  <div style="background:#1e3a8a;padding:20px 24px;color:#ffffff;">
    <p style="margin:0;font-size:11px;text-transform:uppercase;letter-spacing:1.2px;opacity:0.9;">&#127891; Academic Examination Portal</p>
    <h1 style="margin:4px 0 0;font-size:20px;font-weight:700;">Examportal</h1>
  </div>
  <div style="padding:24px;">
    <h2 style="color:#1e3a8a;margin-top:0;font-size:18px;">${heading}</h2>
    ${bodyInnerHtml}
    <p style="margin-top:20px;"><a href="{{dashboardUrl}}" style="display:inline-block;padding:10px 18px;background:#1e3a8a;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">${ctaText}</a></p>
  </div>
  <div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
    Regards,<br/><strong>Examportal</strong> &mdash; BCS Automated Exam Paper Generation System
  </div>
</div>`;

const DEFAULT_TEMPLATE_DEFINITIONS = {
  adminDepartmentEmail: {
    key: 'adminDepartmentEmail',
    name: 'Admin → Department Notification',
    category: 'Department',
    recipientRole: 'department',
    subjectTemplate: '[Examportal] {{title}} – {{departmentName}}',
    htmlTemplate: wrapExamportalCard(
      'Administrative Notification',
      `<p>Dear <strong>{{departmentName}}</strong> Team,</p>
      <p>System Administration has published an important notification.</p>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px;margin:16px 0;">
        <p style="margin:4px 0;"><strong>Title:</strong> {{title}}</p>
        <p style="margin:4px 0;"><strong>Department:</strong> {{departmentName}}</p>
        <p style="margin:4px 0;"><strong>Category:</strong> {{category}}</p>
        <p style="margin:4px 0;"><strong>Description:</strong> {{description}}</p>
        <p style="margin:4px 0;"><strong>Date:</strong> {{notificationDate}}</p>
        <p style="margin:4px 0;"><strong>Priority:</strong> {{priority}}</p>
      </div>`,
      'Open Department Dashboard'
    ),
    textTemplate: `Dear {{departmentName}} Team,\n\nTitle: {{title}}\nDepartment: {{departmentName}}\nCategory: {{category}}\nDescription: {{description}}\nDate: {{notificationDate}}\nPriority: {{priority}}\n\nDashboard: {{dashboardUrl}}\n\nRegards,\nExamportal`,
    variables: ['title', 'departmentName', 'category', 'description', 'notificationDate', 'priority', 'dashboardUrl'],
    isDefault: true,
  },
  paperPatternEmail: {
    key: 'paperPatternEmail',
    name: 'Department → Teacher Paper Pattern Notification',
    category: 'Paper Pattern',
    recipientRole: 'teacher',
    subjectTemplate: '[Examportal] Paper Pattern: {{patternName}} – {{subjectName}}',
    htmlTemplate: wrapExamportalCard(
      'Examination Paper Pattern Notification',
      `<p>Dear <strong>{{teacherName}}</strong> ({{teacherId}}),</p>
      <p>Your Department has published or updated an examination paper pattern for your assigned subject.</p>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px;margin:16px 0;">
        <p style="margin:4px 0;"><strong>Pattern Name:</strong> {{patternName}}</p>
        <p style="margin:4px 0;"><strong>Department:</strong> {{departmentName}}</p>
        <p style="margin:4px 0;"><strong>Subject:</strong> {{subjectName}} ({{subjectCode}})</p>
        <p style="margin:4px 0;"><strong>Academic Year:</strong> {{academicYear}} | <strong>Semester:</strong> {{semester}}</p>
        <p style="margin:4px 0;"><strong>Total Marks:</strong> {{totalMarks}} | <strong>Duration:</strong> {{duration}}</p>
        <p style="margin:4px 0;"><strong>Notification Date:</strong> {{notificationDate}}</p>
      </div>`,
      'Review Paper Pattern'
    ),
    textTemplate: `Dear {{teacherName}},\n\nPattern: {{patternName}}\nDepartment: {{departmentName}}\nSubject: {{subjectName}} ({{subjectCode}})\nAcademic Year: {{academicYear}}\nTotal Marks: {{totalMarks}}\nDate: {{notificationDate}}\n\nReview at: {{dashboardUrl}}\n\nRegards,\nExamportal`,
    variables: ['teacherName', 'teacherEmail', 'teacherId', 'patternName', 'departmentName', 'subjectName', 'subjectCode', 'academicYear', 'semester', 'totalMarks', 'duration', 'notificationDate', 'dashboardUrl'],
    isDefault: true,
  },
  questionBankEmail: {
    key: 'questionBankEmail',
    name: 'Department → Teacher Question Bank Notification',
    category: 'Question Bank',
    recipientRole: 'teacher',
    subjectTemplate: '[Examportal] Question Bank Template: {{templateName}} – {{subjectName}}',
    htmlTemplate: wrapExamportalCard(
      'Question Bank Template Notification',
      `<p>Dear <strong>{{teacherName}}</strong> ({{teacherId}}),</p>
      <p>The Department has uploaded, updated, or assigned a Question Bank template for your subject.</p>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px;margin:16px 0;">
        <p style="margin:4px 0;"><strong>Template Name:</strong> {{templateName}}</p>
        <p style="margin:4px 0;"><strong>Department:</strong> {{departmentName}}</p>
        <p style="margin:4px 0;"><strong>Subject:</strong> {{subjectName}} ({{subjectCode}})</p>
        <p style="margin:4px 0;"><strong>Academic Year:</strong> {{academicYear}}</p>
        <p style="margin:4px 0;"><strong>Marks Categories:</strong> {{marksCategories}}</p>
        <p style="margin:4px 0;"><strong>Notification Date:</strong> {{notificationDate}}</p>
      </div>`,
      'Open Question Bank'
    ),
    textTemplate: `Dear {{teacherName}},\n\nTemplate: {{templateName}}\nDepartment: {{departmentName}}\nSubject: {{subjectName}} ({{subjectCode}})\nAcademic Year: {{academicYear}}\nMarks: {{marksCategories}}\nDate: {{notificationDate}}\n\nAccess at: {{dashboardUrl}}\n\nRegards,\nExamportal`,
    variables: ['teacherName', 'teacherEmail', 'teacherId', 'templateName', 'questionBankName', 'departmentName', 'subjectName', 'subjectCode', 'academicYear', 'marksCategories', 'notificationDate', 'dashboardUrl'],
    isDefault: true,
  },
  subjectAssignmentEmail: {
    key: 'subjectAssignmentEmail',
    name: 'Department → Teacher Subject Assignment',
    category: 'Subject Assignment',
    recipientRole: 'teacher',
    subjectTemplate: '[Examportal] New Subject Assigned – {{subjectName}}',
    htmlTemplate: wrapExamportalCard(
      'Subject Assignment Notification',
      `<p>Dear <strong>{{teacherName}}</strong> ({{teacherId}}),</p>
      <p>{{description}}</p>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px;margin:16px 0;">
        <p style="margin:4px 0;"><strong>Department:</strong> {{departmentName}}</p>
        <p style="margin:4px 0;"><strong>Subject:</strong> {{subjectName}}</p>
        <p style="margin:4px 0;"><strong>Academic Year:</strong> {{academicYear}}</p>
        <p style="margin:4px 0;"><strong>Notification Date:</strong> {{notificationDate}}</p>
      </div>`,
      'View Assigned Subjects'
    ),
    textTemplate: `Dear {{teacherName}},\n\n{{description}}\nDepartment: {{departmentName}}\nSubject: {{subjectName}}\nDate: {{notificationDate}}\n\nDashboard: {{dashboardUrl}}`,
    variables: ['teacherName', 'teacherEmail', 'teacherId', 'departmentName', 'subjectName', 'academicYear', 'notificationDate', 'description', 'dashboardUrl'],
    isDefault: true,
  },
  syllabusEmail: {
    key: 'syllabusEmail',
    name: 'Department → Teacher Syllabus Notification',
    category: 'Syllabus',
    recipientRole: 'teacher',
    subjectTemplate: '[Examportal] Syllabus Published – {{subjectName}}',
    htmlTemplate: wrapExamportalCard(
      'Syllabus Version Published',
      `<p>Dear <strong>{{teacherName}}</strong>,</p>
      <p>{{description}}</p>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px;margin:16px 0;">
        <p style="margin:4px 0;"><strong>Department:</strong> {{departmentName}}</p>
        <p style="margin:4px 0;"><strong>Subject:</strong> {{subjectName}}</p>
        <p style="margin:4px 0;"><strong>Academic Year:</strong> {{academicYear}}</p>
        <p style="margin:4px 0;"><strong>Notification Date:</strong> {{notificationDate}}</p>
      </div>`,
      'View Syllabus'
    ),
    textTemplate: `Dear {{teacherName}},\n\n{{description}}\nSubject: {{subjectName}}\nAcademic Year: {{academicYear}}\nDate: {{notificationDate}}\n\nDashboard: {{dashboardUrl}}`,
    variables: ['teacherName', 'departmentName', 'subjectName', 'academicYear', 'notificationDate', 'description', 'dashboardUrl'],
    isDefault: true,
  },
};

const renderEmailTemplate = async (templateName = 'welcomeEmail', data = {}) => {
  const rawBaseUrl = process.env.APP_BASE_URL || process.env.CLIENT_URL || 'http://localhost:5173';
  const baseUrl = rawBaseUrl.split(',')[0].trim().replace(/\/+$/, '');
  const todayStr = new Date().toLocaleDateString('en-IN');
  const vars = {
    publishedDate: todayStr,
    assignmentDate: todayStr,
    notificationDate: todayStr,
    deadline: 'As per Academic Calendar',
    priority: 'Normal',
    academicYear: '2025-26',
    semester: 'Current Semester',
    marksCategories: '1M, 2M, 3M, 4M, 5M, 10M',
    totalQuestions: 'Standard',
    templateName: data.templateName || data.questionBankName || 'Question Bank Template',
    questionBankName: data.questionBankName || data.templateName || 'Question Bank Template',
    teacherName: data.teacherName || data.recipientName || 'Faculty Member',
    teacherEmail: data.teacherEmail || '',
    teacherId: data.teacherId || 'FACULTY',
    departmentName: data.departmentName || 'Department',
    subjectName: data.subjectName || 'Assigned Subject',
    patternName: data.patternName || 'Examination Pattern',
    totalMarks: data.totalMarks || '',
    dashboardUrl: `${baseUrl}${data.ctaUrl || '/login'}`,
    description: data.message || '',
    ...data,
  };

  if (data.customHtml) {
    const htmlCard = wrapExamportalCard(
      escapeHtml(data.title || 'Notification'),
      `<p>Dear <strong>${escapeHtml(vars.teacherName)}</strong>,</p><div>${data.customHtml}</div>`,
      'Open Examportal Dashboard'
    );
    return {
      subject: interpolate(`[Examportal] ${data.title || 'Notification'}`, vars, false),
      html: interpolate(htmlCard, { dashboardUrl: vars.dashboardUrl }, false),
      text: `${data.title || 'Notification'}\n\n${data.message || ''}\n\nDashboard: ${vars.dashboardUrl}`,
    };
  }

  // 1. Check DB-customized EmailTemplate first (if disabled, still respect isActive: false by checking explicit record)
  try {
    const dbTpl = await EmailTemplate.findOne({ key: templateName }).lean();
    if (dbTpl && dbTpl.isActive !== false) {
      return {
        subject: interpolate(dbTpl.subjectTemplate, vars, false),
        html: interpolate(dbTpl.htmlTemplate, vars, true),
        text: interpolate(dbTpl.textTemplate || dbTpl.subjectTemplate, vars, false),
      };
    }
  } catch {
    // Fallback to code templates if DB lookup fails
  }

  // 2. Check built-in official templates
  const builtIn = DEFAULT_TEMPLATE_DEFINITIONS[templateName];
  if (builtIn) {
    return {
      subject: interpolate(builtIn.subjectTemplate, vars, false),
      html: interpolate(builtIn.htmlTemplate, vars, true),
      text: interpolate(builtIn.textTemplate, vars, false),
    };
  }

  // 3. Fallback to existing legacy templates (which already use escapeHtml via renderBaseLayout)
  const renderer = LEGACY_TEMPLATES[templateName] || welcomeEmail;
  return renderer(vars);
};

module.exports = { renderEmailTemplate, DEFAULT_TEMPLATE_DEFINITIONS, interpolate };
