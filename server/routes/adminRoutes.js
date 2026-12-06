const express = require('express');
const rateLimit = require('express-rate-limit');
const adminCtrl = require('../controllers/adminController');
const notifCtrl = require('../controllers/notificationController');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

const emailTestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { success: false, message: 'Too many email test requests. Please try again later.' },
});

router.use(protect, authorize('admin'));

router.get('/dashboard', adminCtrl.getDashboardStats);
router.get('/departments', adminCtrl.getDepartments);
router.post('/departments', adminCtrl.createDepartment);
router.put('/departments/:id', adminCtrl.updateDepartment);
router.delete('/departments/:id', adminCtrl.deleteDepartment);
router.patch('/departments/:id/toggle-status', adminCtrl.toggleDepartmentStatus);
router.post('/departments/:id/reset-access', adminCtrl.resetDepartmentAccess);
router.get('/settings', adminCtrl.getGlobalSettings);
router.put('/settings', adminCtrl.updateGlobalSettings);
router.get('/audit-logs', adminCtrl.getAuditLogs);
router.get('/email-logs', notifCtrl.getEmailLogs);
router.delete('/email-logs', notifCtrl.clearEmailLogs);
router.delete('/email-logs/:id', notifCtrl.deleteEmailLog);
router.post('/email/test', emailTestLimiter, notifCtrl.testEmailSystem);
router.post('/email-logs/:id/retry', emailTestLimiter, notifCtrl.retryEmailLog);
router.post('/email/preview', notifCtrl.previewEmail);
router.get('/email-templates', notifCtrl.getEmailTemplates);
router.post('/email-templates', notifCtrl.saveEmailTemplate);
router.post('/email-templates/:key/restore', notifCtrl.restoreDefaultTemplate);
router.post('/backup', adminCtrl.createBackup);
router.get('/backups', adminCtrl.getBackups);
router.post('/restore', adminCtrl.restoreBackup);

module.exports = router;
