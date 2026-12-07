-- Migration 015: Add purpose and reset_token to email_verifications for forgot-password OTP flow
ALTER TABLE `email_verifications`
  ADD COLUMN `purpose` ENUM('email_verification', 'password_reset') NOT NULL DEFAULT 'email_verification' AFTER `email`,
  ADD COLUMN `reset_token` VARCHAR(100) NULL AFTER `otp_code`;
