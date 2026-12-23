export const NAME_REGEX = /^[A-Za-z][A-Za-z\s.'-]{1,99}$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const MOBILE_REGEX = /^\+?[0-9\s-]{10,15}$/;
export const EMPLOYEE_ID_REGEX = /^[A-Za-z0-9_-]{2,30}$/;
export const SUBJECT_CODE_REGEX = /^[A-Za-z0-9_-]{2,20}$/;
export const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/;

export const validateFullNameClient = (val, label = 'Full Name') => {
  const s = String(val || '').trim();
  if (!s) return `${label} is required.`;
  if (!NAME_REGEX.test(s)) return `${label} may only contain letters, spaces, periods, hyphens, and apostrophes.`;
  return '';
};

export const validateEmailClient = (val) => {
  const s = String(val || '').trim();
  if (!s || !EMAIL_REGEX.test(s)) return 'Please enter a valid Email Address.';
  return '';
};

export const validateMobileClient = (val) => {
  const s = String(val || '').trim();
  if (!s) return '';
  const digits = s.replace(/\D/g, '');
  if (!MOBILE_REGEX.test(s) || digits.length < 10 || digits.length > 15) {
    return 'Mobile Number must contain 10 to 15 digits.';
  }
  return '';
};

export const validateEmployeeIdClient = (val) => {
  const s = String(val || '').trim();
  if (!s) return '';
  if (!EMPLOYEE_ID_REGEX.test(s)) return 'Employee ID may only contain letters, numbers, hyphens, and underscores (2–30 chars).';
  return '';
};

export const validateSubjectCodeClient = (val) => {
  const s = String(val || '').trim();
  if (!s || !SUBJECT_CODE_REGEX.test(s)) return 'Subject Code must be 2–20 alphanumeric characters (hyphens/underscores allowed).';
  return '';
};

export const validateStrongPasswordClient = (val, label = 'Password') => {
  const s = String(val || '');
  if (!STRONG_PASSWORD_REGEX.test(s)) {
    return `${label} must be at least 8 characters with uppercase, lowercase, a number, and a special character.`;
  }
  return '';
};
