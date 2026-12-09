const pool = require('../lib/db');

function normalizePhoneNumber(phone) {
  if (phone === undefined || phone === null) return '';
  let digits = String(phone).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) {
    digits = `0${digits.slice(2)}`;
  } else if (digits.startsWith('8')) {
    digits = `0${digits}`;
  }
  return digits;
}

function formatCustomerRow(r) {
  if (!r) return null;
  const verified = Boolean(Number(r.is_verified) || (r.google_id && String(r.google_id).trim() !== ''));
  return {
    ...r,
    phone: r.phone || '',
    is_verified: verified,
    email_verified: verified,
    total_transactions: Number(r.total_orders || 0),
    allergies: r.allergies ? r.allergies.split(',').map((s) => s.trim()).filter(Boolean) : [],
    dietary_goals: r.dietary_goals ? r.dietary_goals.split(',').map((s) => s.trim()).filter(Boolean) : [],
  };
}

const customerModel = {
  normalizePhoneNumber,
  async getAll(search) {
    let sql = 'SELECT * FROM customers WHERE 1=1';
    const params = [];

    if (search) {
      sql += ' AND (name LIKE ? OR email LIKE ? OR phone LIKE ? OR company_name LIKE ? OR allergies LIKE ? OR dietary_goals LIKE ?)';
      const queryPattern = `%${search}%`;
      params.push(queryPattern, queryPattern, queryPattern, queryPattern, queryPattern, queryPattern);
    }

    sql += ' ORDER BY created_at DESC';
    const [rows] = await pool.query(sql, params);
    return rows.map(formatCustomerRow);
  },

  async getById(id) {
    const sql = 'SELECT * FROM customers WHERE id = ?';
    const [rows] = await pool.query(sql, [id]);
    return formatCustomerRow(rows[0]);
  },

  async findByEmail(email) {
    try {
      const clean = String(email || '').toLowerCase().trim();
      if (!clean) return null;
      const sql = 'SELECT * FROM customers WHERE LOWER(TRIM(email)) = ? LIMIT 1';
      const [rows] = await pool.query(sql, [clean]);
      return formatCustomerRow(rows && rows[0]);
    } catch (err) {
      console.error('Error findByEmail:', err.message);
      return null;
    }
  },

  async findByPhone(phone) {
    try {
      const normalized = normalizePhoneNumber(phone);
      if (!normalized) return null;
      const withoutZero = normalized.startsWith('0') ? normalized.slice(1) : normalized;
      const with62 = normalized.startsWith('0') ? `62${normalized.slice(1)}` : normalized;

      const normalizedExpr =
        "REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(phone), ' ', ''), '-', ''), '+', ''), '(', ''), ')', '')";
      const sql = `SELECT * FROM customers WHERE phone IS NOT NULL AND ${normalizedExpr} IN (?, ?, ?) LIMIT 1`;
      const [rows] = await pool.query(sql, [normalized, with62, withoutZero]);
      return formatCustomerRow(rows && rows[0]);
    } catch (err) {
      console.error('Error findByPhone:', err.message);
      return null;
    }
  },

  async findByGoogleId(googleId) {
    try {
      const sql = 'SELECT * FROM customers WHERE google_id = ? LIMIT 1';
      const [rows] = await pool.query(sql, [googleId]);
      return formatCustomerRow(rows && rows[0]);
    } catch (err) {
      // Jika kolom google_id belum ada di tabel lama
      return null;
    }
  },

  async findOrCreateGoogleUser({ googleId, email, name, avatarUrl, phone }) {
    // 1. Cek berdasarkan googleId jika ada
    if (googleId) {
      const byGoogle = await this.findByGoogleId(googleId);
      if (byGoogle) return byGoogle;
    }

    // 2. Cek berdasarkan email
    if (email) {
      const byEmail = await this.findByEmail(email);
      if (byEmail) {
        // Tautkan google_id ke customer yang sudah ada dan tandai terverifikasi
        if ((googleId && !byEmail.google_id) || !byEmail.is_verified || (phone && !byEmail.phone)) {
          try {
            await pool.query(
              'UPDATE customers SET google_id = COALESCE(google_id, ?), avatar_url = COALESCE(avatar_url, ?), is_verified = 1, phone = CASE WHEN phone = \'\' OR phone IS NULL THEN ? ELSE phone END WHERE id = ?',
              [googleId || null, avatarUrl || null, phone || '', byEmail.id]
            );
          } catch (e) {
            // Abaikan jika error
          }
        }
        return await this.getById(byEmail.id);
      }
    }

    // 3. Daftarkan customer baru otomatis dari akun Google
    const id = `cst-${Date.now()}`;
    try {
      const insertSql = `
        INSERT INTO customers (
          id, name, email, is_verified, google_id, avatar_url, phone, address, type, company_name,
          total_orders, total_spent, active_subscription, allergies, dietary_goals,
          target_calories, joined_date
        )
        VALUES (?, ?, ?, 1, ?, ?, NULLIF(?, ''), '', 'Personal', NULL, 0, 0, NULL, '', '', 1800, CURDATE())
      `;
      await pool.query(insertSql, [
        id,
        name || 'Pengguna Baru',
        String(email || '').toLowerCase().trim(),
        googleId || null,
        avatarUrl || null,
        normalizePhoneNumber(phone) || null,
      ]);
    } catch (err) {
      // Fallback jika database belum ada kolom google_id / avatar_url
      if (err.code === 'ER_BAD_FIELD_ERROR') {
        const fallbackSql = `
          INSERT INTO customers (
            id, name, email, phone, address, type, company_name,
            total_orders, total_spent, active_subscription, allergies, dietary_goals,
            target_calories, joined_date
          )
          VALUES (?, ?, ?, '', '', 'Personal', NULL, 0, 0, NULL, '', '', 1800, CURDATE())
        `;
        await pool.query(fallbackSql, [
          id,
          name || 'Pengguna Baru',
          email,
        ]);
      } else {
        throw err;
      }
    }

    return await this.getById(id);
  },

  async create(data) {
    const id = data.id || `cst-${Date.now()}`;
    const allergiesStr = Array.isArray(data.allergies) ? data.allergies.join(', ') : data.allergies || '';
    const dietaryStr = Array.isArray(data.dietary_goals) ? data.dietary_goals.join(', ') : data.dietary_goals || '';

    const sql = `
      INSERT INTO customers (
        id, name, email, is_verified, password, google_id, avatar_url, phone, address,
        type, company_name, total_orders, total_spent, active_subscription,
        allergies, dietary_goals, target_calories, joined_date
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const isVerified = data.is_verified !== undefined ? (data.is_verified ? 1 : 0) : (data.google_id ? 1 : 0);
    const normalizedPhone = normalizePhoneNumber(data.phone);
    const params = [
      id,
      data.name,
      String(data.email || '').toLowerCase().trim(),
      isVerified,
      data.password || null,
      data.google_id || null,
      data.avatar_url || null,
      normalizedPhone || null,
      data.address || '',
      data.type || 'Personal',
      data.company_name || null,
      Number(data.total_orders || 0),
      Number(data.total_spent || 0),
      data.active_subscription || null,
      allergiesStr,
      dietaryStr,
      Number(data.target_calories || 1800),
      data.joined_date || new Date().toISOString().slice(0, 10),
    ];

    await pool.query(sql, params);
    return this.getById(id);
  },

  async update(id, data) {
    const existing = await this.getById(id);
    if (!existing) return null;

    const allergiesStr = data.allergies !== undefined
      ? Array.isArray(data.allergies) ? data.allergies.join(', ') : data.allergies
      : (Array.isArray(existing.allergies) ? existing.allergies.join(', ') : existing.allergies || '');

    const dietaryStr = data.dietary_goals !== undefined
      ? Array.isArray(data.dietary_goals) ? data.dietary_goals.join(', ') : data.dietary_goals
      : (Array.isArray(existing.dietary_goals) ? existing.dietary_goals.join(', ') : existing.dietary_goals || '');

    const sql = `
      UPDATE customers
      SET name = ?,
          email = ?,
          is_verified = ?,
          phone = ?,
          address = ?,
          avatar_url = ?,
          password = ?,
          type = ?,
          company_name = ?,
          active_subscription = ?,
          allergies = ?,
          dietary_goals = ?,
          target_calories = ?
      WHERE id = ?
    `;
    const nextIsVerified =
      data.is_verified !== undefined
        ? (data.is_verified ? 1 : 0)
        : (existing.is_verified ? 1 : 0);

    const nextPhone =
      data.phone !== undefined
        ? normalizePhoneNumber(data.phone) || null
        : normalizePhoneNumber(existing.phone) || null;
    const params = [
      data.name !== undefined ? data.name : existing.name,
      data.email !== undefined ? String(data.email).toLowerCase().trim() : existing.email,
      nextIsVerified,
      nextPhone,
      data.address !== undefined ? data.address : existing.address,
      data.avatar_url !== undefined ? data.avatar_url : (existing.avatar_url || null),
      data.password !== undefined ? data.password : existing.password,
      data.type !== undefined ? data.type : existing.type,
      data.company_name !== undefined ? data.company_name : existing.company_name,
      data.active_subscription !== undefined ? data.active_subscription : existing.active_subscription,
      allergiesStr,
      dietaryStr,
      data.target_calories !== undefined ? Number(data.target_calories) : existing.target_calories,
      id,
    ];

    await pool.query(sql, params);
    return this.getById(id);
  },

  async delete(id) {
    const sql = 'DELETE FROM customers WHERE id = ?';
    const [result] = await pool.query(sql, [id]);
    return result.affectedRows > 0;
  },
};

module.exports = customerModel;

