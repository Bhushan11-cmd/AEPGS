const express = require('express');
const notifCtrl = require('../controllers/notificationController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.use(protect);

router.get('/', notifCtrl.getMyNotifications);
router.get('/unread-count', notifCtrl.getUnreadCount);
router.patch('/read-all', notifCtrl.markAllAsRead);
router.patch('/:id/read', notifCtrl.markAsRead);

module.exports = router;
