const express = require('express');
const { body } = require('express-validator');
const rateLimit = require('express-rate-limit');
const authCtrl = require('../controllers/authController');
const { protect } = require('../middleware/auth');

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { success: false, message: 'Too many authentication attempts. Please try again later.' },
});

router.get('/departments', authCtrl.getPublicDepartments);
router.get('/config', authCtrl.getPublicConfig);
router.get('/setup-status', authCtrl.getSetupStatus);
router.post('/setup-admin', authLimiter, authCtrl.setupAdmin);

router.post(
  '/login',
  authLimiter,
  [
    body('email').isEmail().withMessage('Valid email is required.'),
    body('password').notEmpty().withMessage('Password is required.'),
  ],
  authCtrl.login
);

router.post(
  '/register-teacher',
  authLimiter,
  [
    body('name').trim().notEmpty().withMessage('Full name is required.'),
    body('email').isEmail().withMessage('Valid email is required.'),
    body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters.'),
    body('departmentId').notEmpty().withMessage('Department selection is required.'),
  ],
  authCtrl.registerTeacher
);

router.post('/forgot-password', authLimiter, authCtrl.forgotPassword);
router.post('/reset-password', authLimiter, authCtrl.resetPassword);

router.get('/me', protect, authCtrl.getMe);
router.put('/profile', protect, authCtrl.updateProfile);
router.put('/change-password', protect, authCtrl.changePassword);
router.post('/logout', protect, authCtrl.logout);

module.exports = router;
