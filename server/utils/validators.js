const mongoose = require('mongoose');
const { AppError } = require('../middleware/errorHandler');

const NAME_REGEX = /^[A-Za-z][A-Za-z\s.'-]{1,99}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MOBILE_REGEX = /^\+?[0-9\s-]{10,15}$/;
const EMPLOYEE_ID_REGEX = /^[A-Za-z0-9_-]{2,30}$/;
const SUBJECT_CODE_REGEX = /^[A-Za-z0-9_-]{2,20}$/;
const SEMESTER_REGEX = /^[A-Za-z0-9\s-]{1,30}$/;
const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/;

const validateFullName = (name, label = 'Full Name') => {
  const val = String(name || '').trim();
  if (!val) throw new AppError(`${label} is required.`, 400);
  if (!NAME_REGEX.test(val)) {
    throw new AppError(`${label} may only contain letters, spaces, periods, hyphens, and apostrophes (2–100 chars).`, 400);
  }
  return val;
};

const validateEmail = (email, label = 'Email Address') => {
  const val = String(email || '').toLowerCase().trim();
  if (!val || val.length > 254 || !EMAIL_REGEX.test(val)) {
    throw new AppError(`Please provide a valid ${label}.`, 400);
  }
  return val;
};

const validateMobile = (phone, required = false) => {
  const val = String(phone || '').trim();
  if (!val) {
    if (required) throw new AppError('Mobile number is required.', 400);
    return '';
  }
  const digits = val.replace(/\D/g, '');
  if (!MOBILE_REGEX.test(val) || digits.length < 10 || digits.length > 15) {
    throw new AppError('Mobile number must contain 10 to 15 digits.', 400);
  }
  return val;
};

const validateEmployeeId = (empId) => {
  const val = String(empId || '').trim();
  if (!val) return '';
  if (!EMPLOYEE_ID_REGEX.test(val)) {
    throw new AppError('Employee ID may only contain letters, numbers, hyphens, and underscores (2–30 chars).', 400);
  }
  return val;
};

const validateSubjectCode = (code) => {
  const val = String(code || '').toUpperCase().trim();
  if (!val || !SUBJECT_CODE_REGEX.test(val)) {
    throw new AppError('Subject Code must be 2–20 alphanumeric characters (hyphens/underscores allowed).', 400);
  }
  return val;
};

const validateSubjectName = (name) => {
  const val = String(name || '').trim();
  if (!val || val.length < 2 || val.length > 150) {
    throw new AppError('Subject Name must be between 2 and 150 characters.', 400);
  }
  return val;
};

const validateSemester = (semester) => {
  const val = String(semester || '').trim();
  if (!val) return '';
  if (!SEMESTER_REGEX.test(val)) {
    throw new AppError('Semester must be 1–30 valid alphanumeric characters.', 400);
  }
  return val;
};

const validateStrongPassword = (password, label = 'Password') => {
  const val = String(password || '');
  if (!STRONG_PASSWORD_REGEX.test(val)) {
    throw new AppError(
      `${label} must be at least 8 characters and include uppercase, lowercase, a number, and a special character.`,
      400
    );
  }
  return val;
};

const validateMarks = (marks, min = 1, max = 100) => {
  const num = Number(marks);
  if (Number.isNaN(num) || num < min || num > max) {
    throw new AppError(`Marks must be a positive number between ${min} and ${max}.`, 400);
  }
  return num;
};

const validateObjectId = (id, label = 'ID') => {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(`Invalid ${label}.`, 400);
  }
  return id;
};

const validateQuestionInput = (payload) => {
  const { questionText, topic, unitNumber, marks, questionType, options, answer } = payload;
  const text = String(questionText || '').trim();
  if (!text || text.length < 5 || text.length > 5000) {
    throw new AppError('Question text is required (5–5000 characters).', 400);
  }
  const topicVal = String(topic || '').trim();
  if (!topicVal || topicVal.length > 200) {
    throw new AppError('Topic is required (max 200 characters).', 400);
  }
  const unit = Number(unitNumber);
  if (Number.isNaN(unit) || unit < 1 || unit > 20) {
    throw new AppError('Unit number must be between 1 and 20.', 400);
  }
  validateMarks(marks, 1, 100);

  const validTypes = ['MCQ', 'Short Answer', 'Long Answer', 'Numerical', 'Proof-Based'];
  if (questionType && !validTypes.includes(questionType)) {
    throw new AppError(`Invalid question type. Allowed: ${validTypes.join(', ')}`, 400);
  }

  if (questionType === 'MCQ' && options !== undefined) {
    if (!Array.isArray(options) || options.filter((o) => String(o || '').trim()).length < 2) {
      throw new AppError('MCQ questions with options must provide at least 2 non-empty options.', 400);
    }
  }
  if (answer !== undefined && String(answer).length > 5000) {
    throw new AppError('Answer must not exceed 5000 characters.', 400);
  }
};

module.exports = {
  NAME_REGEX,
  EMAIL_REGEX,
  MOBILE_REGEX,
  EMPLOYEE_ID_REGEX,
  SUBJECT_CODE_REGEX,
  STRONG_PASSWORD_REGEX,
  validateFullName,
  validateEmail,
  validateMobile,
  validateEmployeeId,
  validateSubjectCode,
  validateSubjectName,
  validateSemester,
  validateStrongPassword,
  validateMarks,
  validateObjectId,
  validateQuestionInput,
};
