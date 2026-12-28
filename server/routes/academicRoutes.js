const express = require('express');
const syllabusCtrl = require('../controllers/syllabusController');
const syllabusImportCtrl = require('../controllers/syllabusImportController');
const syllabusDistCtrl = require('../controllers/syllabusDistributionController');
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
router.get('/syllabi/distributions', authorize('admin', 'department', 'teacher'), syllabusDistCtrl.listSyllabusDistributions);
router.get('/syllabi/:id/distribution', authorize('admin', 'department', 'teacher'), syllabusDistCtrl.getSyllabusDistribution);
router.put('/syllabi/:id/distribution', authorize('department'), syllabusDistCtrl.saveSyllabusDistributionDraft);
router.post('/syllabi/:id/distribution/ai-suggest', authorize('department'), syllabusDistCtrl.aiSuggestDistribution);
router.post('/syllabi/:id/distribution/calculate-marks-from-weightage', authorize('department'), syllabusDistCtrl.calculateMarksFromWeightage);
router.patch('/syllabi/:id/distribution/approve', authorize('department'), syllabusDistCtrl.approveSyllabusDistribution);
router.patch('/syllabi/:id/distribution/publish', authorize('department'), syllabusDistCtrl.publishSyllabusDistribution);
router.post('/syllabi/ai-import/extract', authorize('department', 'admin'), uploadSyllabusDoc.single('pdf'), verifyUploadedFile, syllabusImportCtrl.extractSyllabusPdf);
router.post('/syllabi/ai-import/drafts/:id/retry-failed', authorize('department', 'admin'), syllabusImportCtrl.retryFailedBatches);
router.get('/syllabi/ai-import/drafts', authorize('department', 'admin'), syllabusImportCtrl.getImportDrafts);
router.get('/syllabi/ai-import/drafts/:id', authorize('department', 'admin'), syllabusImportCtrl.getImportDraftById);
router.put('/syllabi/ai-import/drafts/:id', authorize('department', 'admin'), syllabusImportCtrl.updateImportDraft);
router.post('/syllabi/ai-import/drafts/:id/confirm', authorize('department', 'admin'), syllabusImportCtrl.confirmImportDraft);
router.get('/syllabi/ai-import/drafts/:id/pdf', authorize('department', 'admin'), syllabusImportCtrl.viewDraftPdf);
router.delete('/syllabi/ai-import/drafts/:id', authorize('department', 'admin'), syllabusImportCtrl.deleteImportDraft);
router.post('/syllabi', authorize('department'), uploadSyllabusDoc.single('document'), verifyUploadedFile, syllabusCtrl.createSyllabus);
router.put('/syllabi/:id', authorize('department'), uploadSyllabusDoc.single('document'), verifyUploadedFile, syllabusCtrl.updateSyllabus);
router.patch('/syllabi/:id/publish', authorize('department'), syllabusCtrl.publishSyllabus);
router.patch('/syllabi/:id/archive', authorize('department'), syllabusCtrl.archiveSyllabus);
router.delete('/syllabi/clear-drafts', authorize('department', 'admin'), syllabusCtrl.clearDraftSyllabi);
router.post('/syllabi/bulk-delete', authorize('department', 'admin'), syllabusCtrl.bulkDeleteSyllabi);
router.delete('/syllabi/:id', authorize('department', 'admin'), syllabusCtrl.deleteSyllabus);

// Question Bank Templates
router.get('/templates', authorize('department', 'teacher'), templateCtrl.getTemplates);
router.post('/templates', authorize('department'), uploadTemplateFile.single('file'), verifyUploadedFile, templateCtrl.createTemplate);
router.put('/templates/:id', authorize('department'), templateCtrl.updateTemplate);
router.post('/templates/bulk-delete', authorize('department'), templateCtrl.bulkDeleteTemplates);
router.delete('/templates/:id', authorize('department'), templateCtrl.deleteTemplate);
router.post('/templates/:id/duplicate', authorize('department'), templateCtrl.duplicateTemplate);
router.patch('/templates/:id/toggle-status', authorize('department'), templateCtrl.toggleTemplateStatus);
router.get('/templates/:id/versions', authorize('department', 'teacher'), templateCtrl.getTemplateVersions);
router.post('/templates/:id/assign', authorize('department'), templateCtrl.assignTemplate);
router.get('/templates/:id/download', authorize('department', 'teacher'), templateCtrl.downloadTemplate);

// Questions & Bulk Upload
router.get('/questions', authorize('department', 'teacher'), questionCtrl.getQuestions);
router.post('/questions', authorize('department', 'teacher'), questionCtrl.createQuestion);
router.put('/questions/:id', authorize('department', 'teacher'), questionCtrl.updateQuestion);
router.delete('/questions/:id', authorize('department', 'teacher'), questionCtrl.deleteQuestion);
router.post('/questions/bulk-delete', authorize('department', 'teacher'), questionCtrl.bulkDeleteQuestions);
router.post('/questions/clear', authorize('department', 'teacher'), questionCtrl.clearQuestionBank);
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
router.post('/patterns/ai-detect', authorize('department'), patternCtrl.aiDetectPattern);
router.get('/patterns/:id', authorize('department', 'teacher'), patternCtrl.getPatternById);
router.get('/patterns/:id/versions', authorize('department', 'teacher'), patternCtrl.getPatternVersions);
router.get('/patterns/:id/readiness', authorize('department', 'teacher'), patternCtrl.getPatternReadiness);
router.post('/patterns', authorize('department'), patternCtrl.createPattern);
router.put('/patterns/:id', authorize('department'), patternCtrl.updatePattern);
router.patch('/patterns/:id/weightage', authorize('department'), patternCtrl.updatePatternWeightage);
router.patch('/patterns/:id/publish', authorize('department'), patternCtrl.publishPattern);
router.patch('/patterns/:id/toggle-active', authorize('department'), patternCtrl.togglePatternActive);
router.patch('/patterns/:id/approve', authorize('department'), patternCtrl.approvePattern);
router.patch('/patterns/:id/archive', authorize('department'), patternCtrl.archivePattern);
router.post('/patterns/bulk-delete', authorize('department'), patternCtrl.bulkDeletePatterns);
router.delete('/patterns/:id', authorize('department'), patternCtrl.deletePattern);

// Paper Generation, Preview, Approval & PDF
router.post('/papers/preview-availability', authorize('teacher', 'department'), paperCtrl.previewAvailability);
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
