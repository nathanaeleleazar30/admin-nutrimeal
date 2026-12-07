const crypto = require('node:crypto');
const pool = require('../lib/db');

const emailVerificationModel = {
  async createOtp({
    customerId = null,
    email,
    otpCode,
    purpose = 'email_verification',
    ttlMinutes = 10,
  }) {
    const cleanEmail = String(email).toLowerCase().trim();

    await pool.query(
      'UPDATE email_verifications SET used_at = NOW() WHERE email = ? AND purpose = ? AND used_at IS NULL',
      [cleanEmail, purpose]
    );

    const [result] = await pool.query(
      `INSERT INTO email_verifications (customer_id, email, purpose, otp_code, expires_at)
       VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE))`,
      [customerId || null, cleanEmail, purpose, String(otpCode).trim(), Number(ttlMinutes) || 10]
    );

    return {
      id: result.insertId,
      customer_id: customerId || null,
      email: cleanEmail,
      purpose,
      otp_code: String(otpCode).trim(),
    };
  },

  async findActiveOtp({ email, customerId = null, otp, purpose = 'email_verification', resetToken = null }) {
    const cleanEmail = String(email).toLowerCase().trim();
    const cleanOtp = String(otp).trim();

    let sql = `
      SELECT * FROM email_verifications
      WHERE email = ?
        AND purpose = ?
        AND otp_code = ?
        AND used_at IS NULL
        AND expires_at > NOW()
    `;
    const params = [cleanEmail, purpose, cleanOtp];

    if (customerId) {
      sql += ' AND (customer_id IS NULL OR customer_id = ?)';
      params.push(customerId);
    }

    if (resetToken) {
      sql += ' AND reset_token = ?';
      params.push(String(resetToken).trim());
    }

    sql += ' ORDER BY id DESC LIMIT 1';

    const [rows] = await pool.query(sql, params);
    return (rows && rows[0]) || null;
  },

  async verifyOtp({ email, customerId = null, otp, purpose = 'email_verification' }) {
    const record = await this.findActiveOtp({ email, customerId, otp, purpose });
    if (!record) {
      return { valid: false, record: null };
    }

    await pool.query('UPDATE email_verifications SET used_at = NOW() WHERE id = ?', [record.id]);
    return { valid: true, record };
  },

  async issueResetToken({ email, otp }) {
    const record = await this.findActiveOtp({ email, otp, purpose: 'password_reset' });
    if (!record) {
      return { valid: false, resetToken: null, record: null };
    }

    const resetToken = record.reset_token || crypto.randomBytes(24).toString('hex');
    if (!record.reset_token) {
      await pool.query('UPDATE email_verifications SET reset_token = ? WHERE id = ?', [
        resetToken,
        record.id,
      ]);
    }
    return { valid: true, resetToken, record };
  },

  async consumeOtpById(id) {
    await pool.query('UPDATE email_verifications SET used_at = NOW() WHERE id = ?', [id]);
  },
};

module.exports = emailVerificationModel;
