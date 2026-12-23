const USER_ROLES = ['admin', 'department', 'teacher'];
const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'];
const ACCOUNT_STATUSES = ['active', 'inactive', 'suspended'];
const PAPER_BATCH_STATUSES = ['Draft', 'Submitted', 'Needs Revision', 'Approved', 'Rejected'];
const QUESTION_APPROVAL_STATUSES = ['Draft', 'Pending', 'Approved', 'Rejected', 'Needs Revision', 'Archived'];
const SYLLABUS_STATUSES = ['draft', 'pending_approval', 'active', 'approved', 'archived'];
const PATTERN_STATUSES = ['draft', 'approved', 'archived'];

module.exports = {
  USER_ROLES,
  APPROVAL_STATUSES,
  ACCOUNT_STATUSES,
  PAPER_BATCH_STATUSES,
  QUESTION_APPROVAL_STATUSES,
  SYLLABUS_STATUSES,
  PATTERN_STATUSES,
};
