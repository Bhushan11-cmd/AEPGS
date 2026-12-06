const AuditLog = require('../models/AuditLog');

/**
 * Record an immutable audit log entry.
 */
const logAudit = async ({
  user = null,
  userId = null,
  userName = 'System',
  role = 'system',
  departmentId = null,
  action,
  recordType = '',
  recordId = '',
  details = {},
  req = null,
}) => {
  try {
    await AuditLog.create({
      userId: user ? user._id : userId,
      userName: user ? user.name : userName,
      role: user ? user.role : role,
      departmentId: user ? user.departmentId || departmentId : departmentId,
      action,
      recordType,
      recordId: recordId ? String(recordId) : '',
      details,
      ipAddress: req ? req.ip || req.headers['x-forwarded-for'] || '' : '',
    });
  } catch (err) {
    console.error('AuditLog write failed:', err.message);
  }
};

module.exports = { logAudit };
