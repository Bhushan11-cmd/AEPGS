const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Department = require('../models/Department');

/**
 * Verify JWT token, attach user to req.user, and enforce active & approved account rules.
 */
const protect = async (req, res, next) => {
  try {
    let token = null;
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    } else if (req.query && req.query.token) {
      // Allow token query param only for protected file downloads if needed
      token = req.query.token;
    }

    if (!token) {
      return res.status(401).json({ success: false, message: 'Authentication required. No token provided.' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select('-passwordHash +tokenVersion');

    if (!user) {
      return res.status(401).json({ success: false, message: 'User account no longer exists.' });
    }

    if (decoded.tokenVersion !== undefined && decoded.tokenVersion !== (user.tokenVersion || 0)) {
      return res.status(401).json({ success: false, message: 'Session has been invalidated. Please log in again.' });
    }

    if (user.accountStatus !== 'active') {
      return res.status(403).json({
        success: false,
        message: `Account is ${user.accountStatus}. Contact administrator or department.`,
      });
    }

    if (user.role === 'teacher' && user.approvalStatus !== 'approved') {
      return res.status(403).json({
        success: false,
        message: `Teacher account is ${user.approvalStatus}. Department approval is required.`,
      });
    }

    if (user.departmentId) {
      const dept = await Department.findById(user.departmentId).select('isActive name code');
      if (!dept || !dept.isActive) {
        return res.status(403).json({
          success: false,
          message: 'Your department is currently inactive. Contact system administrator.',
        });
      }
      req.department = dept;
    }

    req.user = user;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Session expired. Please log in again.' });
    }
    return res.status(401).json({ success: false, message: 'Invalid authentication token.' });
  }
};

/**
 * Restrict route access to specific roles.
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Access denied. Required role: ${roles.join(' or ')}.`,
      });
    }
    next();
  };
};

module.exports = { protect, authorize };
