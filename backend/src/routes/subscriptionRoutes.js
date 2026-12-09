const express = require('express');
const router = express.Router();
const subscriptionController = require('../controller/subscriptionController');

router.get('/', subscriptionController.getAll);
router.get('/daily-queue', subscriptionController.getDailyQueue);
router.post('/daily-queue/lock-session', subscriptionController.lockSession);
router.patch('/daily-queue/:selectionId/status', subscriptionController.updateDeliveryStatus);
router.get('/:id/daily-selections', subscriptionController.getDailySelections);
router.post('/:id/select-meal', subscriptionController.selectMeal);
router.get('/:id/history', subscriptionController.getHistory);
router.get('/:id', subscriptionController.getById);
router.post('/', subscriptionController.create);
router.patch('/:id/status', subscriptionController.updateStatus);
router.delete('/:id', subscriptionController.delete);

module.exports = router;
