const express = require('express');
const syllabusCtrl = require('../controllers/syllabusController');
const templateCtrl = require('../controllers/templateController');
const questionCtrl = require('../controllers/questionController');
const patternCtrl = require('../controllers/patternController');
const paperCtrl = require('../controllers/paperController');
const notifCtrl = require('../controllers/notificationController');
const { protect, authorize } = require('../middleware/auth');
const { uploadQuestionBank, uploadSyllabusDoc, uploadTemplateFile, uploadEmailAttachments, verifyUploadedFile } = require('../middleware/upload');

const router = express.Router();
router.use(protect);

// Syllabi
router.get('/syllabi', authorize('department', 'teacher'), syllabusCtrl.getSyllabi);
router.get('/syllabi/compare', authorize('department'), syllabusCtrl.compareSyllabi);
router.post('/syllabi', authorize('department'), uploadSyllabusDoc.single('document'), verifyUploadedFile, syllabusCtrl.createSyllabus);
router.put('/syllabi/:id', authorize('department'), uploadSyllabusDoc.single('document'), verifyUploadedFile, syllabusCtrl.updateSyllabus);
router.patch('/syllabi/:id/publish', authorize('department'), syllabusCtrl.publishSyllabus);
router.patch('/syllabi/:id/archive', authorize('department'), syllabusCtrl.archiveSyllabus);
router.post('/syllabi/bulk-delete', authorize('department'), syllabusCtrl.bulkDeleteSyllabi);
router.delete('/syllabi/:id', authorize('department'), syllabusCtrl.deleteSyllabus);

// Question Bank Templates
router.get('/templates', authorize('department', 'teacher'), templateCtrl.getTemplates);
router.post('/templates', authorize('department'), uploadTemplateFile.single('file'), verifyUploadedFile, templateCtrl.createTemplate);
router.put('/templates/:id', authorize('department'), templateCtrl.updateTemplate);
router.delete('/templates/:id', authorize('department'), templateCtrl.deleteTemplate);
router.post('/templates/:id/assign', authorize('department'), templateCtrl.assignTemplate);
router.get('/templates/:id/download', authorize('department', 'teacher'), templateCtrl.downloadTemplate);

// Questions & Bulk Upload
router.get('/questions', authorize('department', 'teacher'), questionCtrl.getQuestions);
router.post('/questions', authorize('department', 'teacher'), questionCtrl.createQuestion);
router.put('/questions/:id', authorize('department', 'teacher'), questionCtrl.updateQuestion);
router.post('/questions/bulk-delete', authorize('department', 'teacher'), questionCtrl.bulkDeleteQuestions);
router.post('/questions/clear', authorize('department', 'teacher'), questionCtrl.clearQuestionBank);
router.delete('/questions/:id', authorize('department', 'teacher'), questionCtrl.deleteQuestion);
router.patch('/questions/:id/review', authorize('department'), questionCtrl.reviewQuestion);
router.post('/questions/bulk-review', authorize('department'), questionCtrl.bulkReviewQuestions);
router.patch('/questions/:id/similarity', authorize('department', 'teacher'), questionCtrl.resolveSimilarity);

router.post(
  '/questions/upload-preview',
  authorize('teacher', 'department'),
  uploadQuestionBank.single('file'),
  verifyUploadedFile,
  questionCtrl.uploadPreview
);
router.post('/questions/upload-confirm/:uploadId', authorize('teacher', 'department'), questionCtrl.confirmUpload);
router.get('/questions/uploads', authorize('teacher', 'department'), questionCtrl.getUploadHistory);
router.get('/questions/uploads/:uploadId/errors', authorize('teacher', 'department'), questionCtrl.getUploadErrors);
router.get(
  '/questions/uploads/:uploadId/error-report',
  authorize('teacher', 'department'),
  questionCtrl.downloadErrorReportCSV
);

// Paper Patterns
router.get('/patterns', authorize('department', 'teacher'), patternCtrl.getPatterns);
router.get('/patterns/my-patterns', authorize('teacher'), patternCtrl.getMyAssignedPatterns);
router.get('/patterns/:id', authorize('department', 'teacher'), patternCtrl.getPatternById);
router.get('/patterns/:id/versions', authorize('department', 'teacher'), patternCtrl.getPatternVersions);
router.get('/patterns/:id/readiness', authorize('department', 'teacher'), patternCtrl.getPatternReadiness);
router.post('/patterns', authorize('department'), patternCtrl.createPattern);
router.put('/patterns/:id', authorize('department'), patternCtrl.updatePattern);
router.patch('/patterns/:id/publish', authorize('department'), patternCtrl.publishPattern);
router.patch('/patterns/:id/toggle-active', authorize('department'), patternCtrl.togglePatternActive);
router.patch('/patterns/:id/approve', authorize('department'), patternCtrl.approvePattern);
router.patch('/patterns/:id/archive', authorize('department'), patternCtrl.archivePattern);
router.delete('/patterns/:id', authorize('department'), patternCtrl.deletePattern);

// Paper Generation, Preview, Approval & PDF
router.post('/papers/generate', authorize('teacher', 'department'), paperCtrl.generatePapers);
router.get('/papers', authorize('teacher', 'department'), paperCtrl.getPaperBatches);
router.get('/papers/:id', authorize('teacher', 'department'), paperCtrl.getPaperBatchById);
router.post('/papers/:id/submit', authorize('teacher'), paperCtrl.submitBatchForApproval);
router.patch('/papers/:id/review', authorize('department'), paperCtrl.reviewPaperBatch);
router.delete('/papers/:id', authorize('teacher', 'department'), paperCtrl.deletePaperBatch);
router.get('/papers/sets/:setId/pdf', authorize('teacher', 'department'), paperCtrl.downloadSetPDF);

// Notifications & Preferences
router.get('/notifications', notifCtrl.getMyNotifications);
router.get('/notifications/unread-count', notifCtrl.getUnreadCount);
router.patch('/notifications/read-all', notifCtrl.markAllAsRead);
router.delete('/notifications/clear-all', notifCtrl.clearAllNotifications);
router.delete('/notifications/clear-selected', notifCtrl.clearSelectedNotifications);
router.patch('/notifications/:id/read', notifCtrl.markAsRead);
router.patch('/notifications/:id/unread', notifCtrl.markAsUnread);
router.delete('/notifications/:id', notifCtrl.deleteNotification);
router.get('/notifications/preferences', notifCtrl.getPreferences);
router.put('/notifications/preferences', notifCtrl.updatePreferences);

// Announcements, Targeted Notifications & Scheduling (Admin & Department)
router.get('/email-logs', authorize('admin', 'department'), notifCtrl.getEmailLogs);
router.get('/notifications/recipients', authorize('admin', 'department'), notifCtrl.searchEligibleRecipients);
router.post('/notifications/announce', authorize('admin', 'department'), notifCtrl.sendAnnouncement);
router.post('/notifications/send', authorize('admin', 'department'), uploadEmailAttachments.array('attachments', 3), notifCtrl.sendTargetedNotification);
router.post('/notifications/schedule', authorize('admin', 'department'), notifCtrl.scheduleNotification);
router.get('/notifications/schedules', authorize('admin', 'department'), notifCtrl.getScheduledNotifications);
router.patch('/notifications/schedules/:id/cancel', authorize('admin', 'department'), notifCtrl.cancelScheduledNotification);
router.post('/email/preview', authorize('admin', 'department'), notifCtrl.previewEmail);

module.exports = router;
