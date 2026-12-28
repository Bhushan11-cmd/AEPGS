const express = require('express');
const deptCtrl = require('../controllers/departmentController');
const notifCtrl = require('../controllers/notificationController');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(protect, authorize('department'));

router.get('/dashboard', deptCtrl.getDashboardStats);

router.get('/teachers', deptCtrl.getTeachers);
router.get('/teachers/:id', deptCtrl.getTeacherById);
router.post('/teachers', deptCtrl.createTeacher);
router.put('/teachers/:id', deptCtrl.updateTeacher);
router.post('/teachers/bulk-delete', deptCtrl.bulkDeleteTeachers);
router.delete('/teachers/:id', deptCtrl.deleteTeacher);
router.patch('/teachers/:id/toggle-status', deptCtrl.toggleTeacherStatus);
router.post('/teachers/:id/reset-password', deptCtrl.resetTeacherPassword);

router.get('/teacher-approvals', deptCtrl.getTeacherApprovals);
router.patch('/teacher-approvals/:id', deptCtrl.reviewTeacherApproval);

router.get('/subjects', deptCtrl.getSubjects);
router.post('/subjects', deptCtrl.createSubject);
router.put('/subjects/:id', deptCtrl.updateSubject);
router.post('/subjects/bulk-delete', deptCtrl.bulkDeleteSubjects);
router.delete('/subjects/:id', deptCtrl.deleteSubject);

router.post('/assignments', deptCtrl.assignTeacherToSubject);
router.delete('/assignments/:id', deptCtrl.removeTeacherAssignment);

router.get('/reports', deptCtrl.getReports);
router.get('/audit-logs', deptCtrl.getAuditLogs);
router.get('/email-logs', notifCtrl.getEmailLogs);
router.delete('/email-logs', notifCtrl.clearEmailLogs);
router.delete('/email-logs/:id', notifCtrl.deleteEmailLog);
router.post('/email/test', notifCtrl.testEmailSystem);
router.post('/email/preview', notifCtrl.previewEmail);
router.post('/email-logs/:id/retry', notifCtrl.retryEmailLog);

module.exports = router;
