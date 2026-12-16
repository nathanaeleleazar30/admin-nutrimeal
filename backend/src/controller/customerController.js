const bcrypt = require('bcryptjs');
const customerModel = require('../model/customerModel');

const customerController = {
  // GET /api/customers
  async getAll(req, res, next) {
    try {
      const { search } = req.query;
      const customers = await customerModel.getAll(search);
      res.status(200).json({
        success: true,
        data: customers,
      });
    } catch (error) {
      next(error);
    }
  },

  // GET /api/customers/:id
  async getById(req, res, next) {
    try {
      const { id } = req.params;
      const customer = await customerModel.getById(id);
      if (!customer) {
        return res.status(404).json({
          success: false,
          message: 'Akun pelanggan tidak ditemukan.',
        });
      }
      res.status(200).json({
        success: true,
        data: customer,
      });
    } catch (error) {
      next(error);
    }
  },

  // POST /api/customers
  async create(req, res, next) {
    try {
      const { name, email, phone, address } = req.body;
      if (!name || !email || !phone || !address) {
        return res.status(400).json({
          success: false,
          message: 'Nama, email, nomor WhatsApp, dan alamat wajib diisi.',
        });
      }

      const newCustomer = await customerModel.create(req.body);
      res.status(201).json({
        success: true,
        message: 'Pelanggan berhasil ditambahkan',
        data: newCustomer,
      });
    } catch (error) {
      next(error);
    }
  },

  // PUT /api/customers/:id
  async update(req, res, next) {
    try {
      const { id } = req.params;
      const existing = await customerModel.getById(id);
      if (!existing) {
        return res.status(404).json({
          success: false,
          message: 'Akun pelanggan tidak ditemukan.',
        });
      }

      const payload = { ...req.body };

      // Validasi nama jika diubah
      if (payload.name !== undefined) {
        const cleanName = String(payload.name).trim();
        if (!cleanName) {
          return res.status(400).json({
            success: false,
            message: 'Nama lengkap tidak boleh kosong.',
          });
        }
        payload.name = cleanName;
      }

      // Validasi & cek duplikasi email jika mengubah email
      if (payload.email !== undefined) {
        const cleanEmail = String(payload.email).toLowerCase().trim();
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!cleanEmail || !emailRegex.test(cleanEmail)) {
          return res.status(400).json({
            success: false,
            message: 'Format email tidak valid.',
          });
        }

        if (cleanEmail !== String(existing.email || '').toLowerCase().trim()) {
          const dup = await customerModel.findByEmail(cleanEmail);
          if (dup && dup.id !== id) {
            return res.status(409).json({
              success: false,
              message: 'Email sudah terdaftar pada akun lain.',
            });
          }
          // Reset status verifikasi bila email diubah ke alamat baru
          if (payload.is_verified === undefined) {
            payload.is_verified = false;
          }
        }
        payload.email = cleanEmail;
      }

      // Validasi & cek duplikasi nomor WhatsApp jika mengubah phone
      if (payload.phone !== undefined) {
        const normalizedPhone = customerModel.normalizePhoneNumber(payload.phone);
        const isValidPrefix = normalizedPhone.startsWith('08');
        if (!isValidPrefix || normalizedPhone.length < 10 || normalizedPhone.length > 15) {
          return res.status(400).json({
            success: false,
            message: 'Format nomor WhatsApp tidak valid (contoh: 081234567890 atau +6281234567890).',
          });
        }

        const existingNormalized = customerModel.normalizePhoneNumber(existing.phone);
        if (normalizedPhone !== existingNormalized) {
          const dupPhone = await customerModel.findByPhone(normalizedPhone);
          if (dupPhone && dupPhone.id !== id) {
            return res.status(409).json({
              success: false,
              message: 'Nomor WhatsApp sudah terdaftar pada akun lain.',
            });
          }
        }
        payload.phone = normalizedPhone;
      }

      // Validasi kata sandi jika melakukan ubah password
      if (payload.new_password !== undefined && payload.new_password !== '') {
        if (String(payload.new_password).length < 8) {
          return res.status(400).json({
            success: false,
            message: 'Kata sandi baru minimal 8 karakter.',
          });
        }
        if (existing.password && payload.old_password) {
          const isMatch =
            existing.password.startsWith('$2a$') ||
            existing.password.startsWith('$2b$') ||
            existing.password.startsWith('$2y$')
              ? await bcrypt.compare(String(payload.old_password), existing.password)
              : String(existing.password) === String(payload.old_password);
          if (!isMatch) {
            return res.status(400).json({
              success: false,
              message: 'Kata sandi saat ini tidak cocok.',
            });
          }
        }
        payload.password = await bcrypt.hash(String(payload.new_password), 10);
      }

      let updated;
      try {
        updated = await customerModel.update(id, payload);
      } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
          const isPhoneDup = String(err.message || '').toLowerCase().includes('phone');
          return res.status(409).json({
            success: false,
            message: isPhoneDup
              ? 'Nomor WhatsApp sudah terdaftar pada akun lain.'
              : 'Email sudah terdaftar pada akun lain.',
          });
        }
        throw err;
      }

      let successMessage = 'Profil berhasil disimpan!';
      const bodyKeys = Object.keys(req.body || {}).filter((k) => req.body[k] !== undefined);
      if (payload.new_password) {
        successMessage = 'Kata sandi berhasil diperbarui!';
      } else if (bodyKeys.length === 1 && bodyKeys[0] === 'phone') {
        successMessage = 'Nomor WhatsApp berhasil diperbarui!';
      } else if (bodyKeys.length === 1 && bodyKeys[0] === 'name') {
        successMessage = 'Nama profil berhasil diperbarui!';
      } else if (bodyKeys.length === 1 && bodyKeys[0] === 'email') {
        successMessage = 'Alamat email berhasil diperbarui!';
      } else if (bodyKeys.length === 1 && bodyKeys[0] === 'avatar_url') {
        successMessage = 'Foto profil berhasil diperbarui!';
      }

      res.status(200).json({
        success: true,
        message: successMessage,
        data: updated,
      });
    } catch (error) {
      next(error);
    }
  },

  // POST /api/customers/fcm-token
  async updateFcmToken(req, res, next) {
    try {
      const { customer_id, fcm_token, enabled } = req.body || {};
      if (!customer_id) {
        return res.status(400).json({
          success: false,
          message: 'Field customer_id wajib diisi',
        });
      }

      const isDisabling =
        enabled === false ||
        fcm_token === null ||
        (typeof fcm_token === 'string' && fcm_token.trim() === '');

      if (!isDisabling && typeof fcm_token !== 'string') {
        return res.status(400).json({
          success: false,
          message: 'Field fcm_token wajib diisi (atau kirim null/enabled:false untuk menonaktifkan)',
        });
      }

      const existing = await customerModel.getById(customer_id);
      if (!existing) {
        return res.status(404).json({
          success: false,
          message: `Pelanggan dengan ID ${customer_id} tidak ditemukan`,
        });
      }

      const nextToken = isDisabling ? null : fcm_token.trim();
      const updated = await customerModel.update(customer_id, { fcm_token: nextToken });
      res.status(200).json({
        success: true,
        message: isDisabling
          ? 'FCM token berhasil dihapus (push notification dinonaktifkan)'
          : 'FCM token berhasil diperbarui',
        data: updated,
      });
    } catch (error) {
      next(error);
    }
  },

  // GET /api/customers/:id/addresses
  async getAddresses(req, res, next) {
    try {
      const { id } = req.params;
      const addresses = await customerModel.getAddresses(id);
      res.status(200).json({
        success: true,
        data: addresses,
      });
    } catch (error) {
      next(error);
    }
  },

  // POST /api/customers/:id/addresses
  async saveAddress(req, res, next) {
    try {
      const { id } = req.params;
      const existing = await customerModel.getById(id);
      if (!existing) {
        return res.status(404).json({
          success: false,
          message: 'Akun pelanggan tidak ditemukan.',
        });
      }
      if (!req.body?.address || !String(req.body.address).trim()) {
        return res.status(400).json({
          success: false,
          message: 'Alamat pengiriman wajib diisi.',
        });
      }
      const addresses = await customerModel.saveAddress(id, req.body);
      res.status(200).json({
        success: true,
        message: 'Alamat pengiriman berhasil disimpan!',
        data: addresses,
      });
    } catch (error) {
      next(error);
    }
  },

  // DELETE /api/customers/:id/addresses/:addressId
  async deleteAddress(req, res, next) {
    try {
      const { id, addressId } = req.params;
      const deleted = await customerModel.deleteAddress(id, addressId);
      if (!deleted) {
        return res.status(404).json({
          success: false,
          message: 'Alamat tidak ditemukan.',
        });
      }
      const addresses = await customerModel.getAddresses(id);
      res.status(200).json({
        success: true,
        message: 'Alamat pengiriman berhasil dihapus.',
        data: addresses,
      });
    } catch (error) {
      next(error);
    }
  },

  // DELETE /api/customers/:id
  async delete(req, res, next) {
    try {
      const { id } = req.params;
      const deleted = await customerModel.delete(id);
      if (!deleted) {
        return res.status(404).json({
          success: false,
          message: `Pelanggan dengan ID ${id} tidak ditemukan`,
        });
      }
      res.status(200).json({
        success: true,
        message: 'Pelanggan berhasil dihapus',
      });
    } catch (error) {
      next(error);
    }
  },
};

module.exports = customerController;

