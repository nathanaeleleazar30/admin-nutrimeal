const express = require('express');
const router = express.Router();
const notificationController = require('../controller/notificationController');

router.get('/', notificationController.getByCustomer);
router.get('/admin', notificationController.getAdminNotifications);
router.patch('/admin/read-all', notificationController.markAllAdminAsRead);
router.patch('/admin/:id/read', notificationController.markAdminAsRead);
router.delete('/admin/:id', notificationController.deleteAdminNotification);
router.patch('/read-all', notificationController.markAllAsRead);
router.patch('/:id/read', notificationController.markAsRead);
router.post('/send', notificationController.sendManual);

module.exports = router;
