const express = require('express');
const router = express.Router();
const authController = require('../controller/authController');
const { requireAdminAuth } = require('../middleware/authMiddleware');

router.post('/login', authController.login);
router.get('/me', authController.getMe);
router.post('/google', authController.googleAuth);
router.get('/customer-me', authController.getCustomerMe);
router.post('/register', requireAdminAuth, authController.registerAdmin);
router.post('/customer-register', authController.registerCustomer);
router.post('/send-email-verification', authController.sendEmailVerification);
router.post('/verify-email', authController.verifyEmail);
router.post('/forgot-password', authController.forgotPassword);
router.post('/verify-reset-otp', authController.verifyResetOtp);
router.post('/reset-password', authController.resetPassword);

module.exports = router;
