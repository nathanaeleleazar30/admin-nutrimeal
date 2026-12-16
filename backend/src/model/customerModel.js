const pool = require('../lib/db');
const { computeDynamicShippingFee } = require('../lib/shipping');

function formatAddressRow(a) {
  if (!a) return null;
  const lat = a.latitude !== null && a.latitude !== undefined ? Number(a.latitude) : null;
  const lng = a.longitude !== null && a.longitude !== undefined ? Number(a.longitude) : null;
  const hasCoords = lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng);
  const feeInfo = hasCoords ? computeDynamicShippingFee({ latitude: lat, longitude: lng }) : null;
  return {
    id: String(a.id),
    customer_id: String(a.customer_id),
    label: a.label || 'Alamat Tersimpan',
    recipient_name: a.recipient_name || '',
    phone: a.phone || '',
    address: a.address || '',
    detail: a.detail || '',
    latitude: lat,
    longitude: lng,
    is_default: Boolean(Number(a.is_default)),
    distance_km: feeInfo ? feeInfo.distanceKm : null,
    estimated_shipping_fee: feeInfo ? feeInfo.shippingFee : null,
  };
}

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

    const addressesByCustomer = new Map();
    try {
      const [addrRows] = await pool.query(
        'SELECT * FROM customer_addresses ORDER BY is_default DESC, created_at ASC'
      );
      for (const a of addrRows || []) {
        const key = String(a.customer_id);
        if (!addressesByCustomer.has(key)) addressesByCustomer.set(key, []);
        addressesByCustomer.get(key).push(formatAddressRow(a));
      }
    } catch {
      // Abaikan jika tabel customer_addresses belum dimigrasi
    }

    return rows.map((r) => {
      const formatted = formatCustomerRow(r);
      formatted.addresses = addressesByCustomer.get(String(r.id)) || [];
      return formatted;
    });
  },

  async getById(id) {
    const sql = 'SELECT * FROM customers WHERE id = ?';
    const [rows] = await pool.query(sql, [id]);
    const formatted = formatCustomerRow(rows[0]);
    if (!formatted) return null;
    formatted.addresses = await this.getAddresses(id);
    return formatted;
  },

  async getAddresses(customerId) {
    try {
      const [rows] = await pool.query(
        'SELECT * FROM customer_addresses WHERE customer_id = ? ORDER BY is_default DESC, created_at ASC',
        [customerId]
      );
      return (rows || []).map(formatAddressRow);
    } catch {
      return [];
    }
  },

  async saveAddress(customerId, data) {
    const cleanAddress = String(data.address || '').trim();
    if (!cleanAddress) {
      throw new Error('Alamat tidak boleh kosong.');
    }

    const id = data.id || `addr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const isDefault = Boolean(data.is_default || data.isDefault);
    const lat =
      data.latitude !== undefined && data.latitude !== null && data.latitude !== ''
        ? Number(data.latitude)
        : null;
    const lng =
      data.longitude !== undefined && data.longitude !== null && data.longitude !== ''
        ? Number(data.longitude)
        : null;

    if (isDefault) {
      await pool.query('UPDATE customer_addresses SET is_default = 0 WHERE customer_id = ?', [customerId]);
      await pool.query('UPDATE customers SET address = ? WHERE id = ?', [cleanAddress, customerId]);
    }

    await pool.query(
      `INSERT INTO customer_addresses (
        id, customer_id, label, recipient_name, phone, address, detail, latitude, longitude, is_default
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        label = VALUES(label),
        recipient_name = VALUES(recipient_name),
        phone = VALUES(phone),
        address = VALUES(address),
        detail = VALUES(detail),
        latitude = COALESCE(VALUES(latitude), latitude),
        longitude = COALESCE(VALUES(longitude), longitude),
        is_default = VALUES(is_default)`,
      [
        id,
        customerId,
        data.label || (isDefault ? 'Alamat Utama' : 'Alamat Tersimpan'),
        data.recipient_name || data.recipientName || null,
        normalizePhoneNumber(data.phone) || null,
        cleanAddress,
        data.detail || null,
        Number.isFinite(lat) ? lat : null,
        Number.isFinite(lng) ? lng : null,
        isDefault ? 1 : 0,
      ]
    );

    return this.getAddresses(customerId);
  },

  async deleteAddress(customerId, addressId) {
    const [result] = await pool.query(
      'DELETE FROM customer_addresses WHERE id = ? AND customer_id = ?',
      [addressId, customerId]
    );
    return result.affectedRows > 0;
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

    if (data.address && String(data.address).trim() && String(data.address).trim() !== 'Belum diisi') {
      try {
        await this.saveAddress(id, {
          id: `addr-${id}-main`,
          label: 'Alamat Utama',
          recipient_name: data.name !== undefined ? data.name : existing.name,
          phone: nextPhone,
          address: String(data.address).trim(),
          detail: data.address_detail || null,
          latitude: data.latitude,
          longitude: data.longitude,
          is_default: true,
        });
      } catch {
        // Abaikan jika gagal sinkronisasi alamat ke tabel multi-alamat
      }
    }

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
          target_calories = ?,
          fcm_token = ?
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
    const nextFcmToken =
      data.fcm_token !== undefined
        ? (data.fcm_token && String(data.fcm_token).trim() ? String(data.fcm_token).trim() : null)
        : (existing.fcm_token || null);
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
      nextFcmToken,
      id,
    ];

    await pool.query(sql, params);

    if (data.address && String(data.address).trim() && String(data.address).trim() !== 'Belum diisi') {
      try {
        await this.saveAddress(id, {
          id: `addr-${id}-main`,
          label: 'Alamat Utama',
          recipient_name: data.name !== undefined ? data.name : existing.name,
          phone: nextPhone,
          address: String(data.address).trim(),
          detail: data.address_detail || null,
          latitude: data.latitude,
          longitude: data.longitude,
          is_default: true,
        });
      } catch {
        // Abaikan jika gagal sinkronisasi alamat ke tabel multi-alamat
      }
    }

    return this.getById(id);
  },

  async delete(id) {
    const sql = 'DELETE FROM customers WHERE id = ?';
    const [result] = await pool.query(sql, [id]);
    return result.affectedRows > 0;
  },
};

module.exports = customerModel;

