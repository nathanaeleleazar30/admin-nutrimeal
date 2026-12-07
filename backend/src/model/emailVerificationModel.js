const pool = require('../lib/db');

const emailVerificationModel = {
  async createOtp({ customerId = null, email, otpCode, ttlMinutes = 10 }) {
    const cleanEmail = String(email).toLowerCase().trim();

    // Tandai OTP lama yang belum terpakai untuk email ini agar tidak menumpuk
    await pool.query(
      'UPDATE email_verifications SET used_at = NOW() WHERE email = ? AND used_at IS NULL',
      [cleanEmail]
    );

    const [result] = await pool.query(
      `INSERT INTO email_verifications (customer_id, email, otp_code, expires_at)
       VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE))`,
      [customerId || null, cleanEmail, String(otpCode).trim(), Number(ttlMinutes) || 10]
    );

    return {
      id: result.insertId,
      customer_id: customerId || null,
      email: cleanEmail,
      otp_code: String(otpCode).trim(),
    };
  },

  async verifyOtp({ email, customerId = null, otp }) {
    const cleanEmail = String(email).toLowerCase().trim();
    const cleanOtp = String(otp).trim();

    let sql = `
      SELECT * FROM email_verifications
      WHERE email = ?
        AND otp_code = ?
        AND used_at IS NULL
        AND expires_at > NOW()
    `;
    const params = [cleanEmail, cleanOtp];

    if (customerId) {
      sql += ' AND (customer_id IS NULL OR customer_id = ?)';
      params.push(customerId);
    }

    sql += ' ORDER BY id DESC LIMIT 1';

    const [rows] = await pool.query(sql, params);
    const record = rows && rows[0];
    if (!record) {
      return { valid: false, record: null };
    }

    await pool.query('UPDATE email_verifications SET used_at = NOW() WHERE id = ?', [record.id]);
    return { valid: true, record };
  },
};

module.exports = emailVerificationModel;
