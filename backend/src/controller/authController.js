const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const adminModel = require('../model/adminModel');
const customerModel = require('../model/customerModel');
const emailVerificationModel = require('../model/emailVerificationModel');
const { sendVerificationOtp, sendPasswordResetOtp } = require('../lib/mailer');
const { OAuth2Client } = require('google-auth-library');
const { signJwt, verifyJwt } = require('../lib/jwt');
const { ADMIN_ROLES, extractBearerToken } = require('../middleware/authMiddleware');

const DEFAULT_GOOGLE_WEB_CLIENT_ID =
  '692683965471-fhlmrbkuf99b6mo2gh366vv18g50tpc2.apps.googleusercontent.com';

let googleOAuthClient = null;
if (process.env.GOOGLE_CLIENT_ID || DEFAULT_GOOGLE_WEB_CLIENT_ID) {
  googleOAuthClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID || DEFAULT_GOOGLE_WEB_CLIENT_ID);
}

function isBcryptHash(value) {
  return (
    typeof value === 'string' &&
    (value.startsWith('$2a$') || value.startsWith('$2b$') || value.startsWith('$2y$'))
  );
}

async function verifyAndUpgradePassword(plainPassword, storedPassword, onUpgradeHash) {
  if (!plainPassword || !storedPassword) return false;
  if (isBcryptHash(storedPassword)) {
    return bcrypt.compare(String(plainPassword), storedPassword);
  }
  // Kompatibilitas akun lama (plaintext): cocokkan sekali, lalu upgrade ke bcrypt
  if (String(storedPassword) !== String(plainPassword)) {
    return false;
  }
  if (typeof onUpgradeHash === 'function') {
    try {
      const upgraded = await bcrypt.hash(String(plainPassword), 10);
      await onUpgradeHash(upgraded);
    } catch (_) {}
  }
  return true;
}

const authController = {
  // POST /api/auth/login (Login Admin atau Customer)
  async login(req, res, next) {
    try {
      const { email, password } = req.body;

      if (!email || !password) {
        return res.status(400).json({
          success: false,
          message: 'Email dan password wajib diisi.',
        });
      }

      const cleanEmail = email.toLowerCase().trim();

      // 1. Coba cari di akun Admin
      const admin = await adminModel.findByEmail(cleanEmail);
      if (admin) {
        // Verifikasi password admin (mendukung bcrypt & migrasi otomatis akun lama)
        const isValidAdminPassword = await verifyAndUpgradePassword(
          password,
          admin.password,
          (hashed) => adminModel.updatePassword(admin.id, hashed)
        );
        if (!isValidAdminPassword) {
          return res.status(401).json({
            success: false,
            message: 'Email atau password salah.',
          });
        }

        const token = signJwt({
          sub: admin.id,
          name: admin.name,
          email: admin.email,
          role: admin.role || 'admin',
          type: 'admin',
        });
        return res.status(200).json({
          success: true,
          message: 'Login berhasil.',
          data: {
            id: admin.id,
            name: admin.name,
            email: admin.email,
            role: admin.role,
            token,
          },
        });
      }

      // 2. Jika bukan admin, cek di akun Customer (Mobile App)
      const customer = await customerModel.findByEmail(cleanEmail);
      if (customer) {
        // Verifikasi password customer (mendukung bcrypt & migrasi otomatis akun lama)
        const passwordMatch = await verifyAndUpgradePassword(
          password,
          customer.password,
          (hashed) => customerModel.update(customer.id, { password: hashed })
        );
        if (!passwordMatch) {
          return res.status(401).json({
            success: false,
            message: 'Email atau password salah.',
          });
        }

        const token = signJwt({
          sub: customer.id,
          email: customer.email,
          role: 'customer',
          type: 'customer',
        });
        return res.status(200).json({
          success: true,
          message: 'Login berhasil.',
          data: {
            id: customer.id,
            name: customer.name,
            email: customer.email,
            role: 'customer',
            customer: {
              id: customer.id,
              name: customer.name,
              email: customer.email,
              is_verified: Boolean(customer.is_verified),
              email_verified: Boolean(customer.email_verified),
              phone: customer.phone,
              address: customer.address,
              avatar_url: customer.avatar_url || null,
              height_cm: customer.height_cm,
              weight_kg: customer.weight_kg,
              age: customer.age,
              allergies: customer.allergies,
              dietary_goals: customer.dietary_goals,
              target_calories: customer.target_calories,
              two_factor_auth: customer.two_factor_auth,
              total_transactions: Number(customer.total_orders || 0),
              total_orders: Number(customer.total_orders || 0),
              total_spent: customer.total_spent,
              active_subscription: customer.active_subscription,
            },
            token,
          },
        });
      }

      // 3. Email tidak terdaftar baik di admin maupun customer
      return res.status(401).json({
        success: false,
        message: 'Email atau password salah.',
      });
    } catch (error) {
      next(error);
    }
  },

  // GET /api/auth/me (Admin Info - baca & verifikasi JWT di header)
  async getMe(req, res, next) {
    try {
      const token = extractBearerToken(req);
      const payload = verifyJwt(token);
      if (!payload || !payload.sub || !ADMIN_ROLES.has(payload.role)) {
        return res.status(401).json({ success: false, message: 'Token admin tidak valid atau telah berakhir.' });
      }
      const admin = await adminModel.findById(payload.sub);
      if (!admin) {
        return res.status(404).json({ success: false, message: 'Admin tidak ditemukan.' });
      }
      res.status(200).json({
        success: true,
        data: {
          id: admin.id,
          name: admin.name,
          email: admin.email,
          role: admin.role,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  // POST /api/auth/google (Google Sign-In: Mobile Customer & Web Admin — wajib idToken)
  async googleAuth(req, res, next) {
    try {
      const { idToken, forAdmin } = req.body;

      // Wajib mengirimkan idToken Google yang valid untuk semua login Google
      if (!idToken || typeof idToken !== 'string') {
        return res.status(400).json({
          success: false,
          message: 'Login Google wajib menyertakan idToken Google yang valid.',
        });
      }

      let verifiedEmail = null;
      let verifiedName = null;
      let verifiedGoogleId = null;
      let verifiedAvatar = null;

      try {
        const additionalAudiences = (process.env.GOOGLE_ADDITIONAL_AUDIENCES || '')
          .split(',')
          .map((aud) => aud.trim())
          .filter(Boolean);

        const validAudiences = [
          process.env.GOOGLE_CLIENT_ID || DEFAULT_GOOGLE_WEB_CLIENT_ID,
          process.env.GOOGLE_ANDROID_CLIENT_ID,
          ...additionalAudiences,
        ].filter(Boolean);

        const client = googleOAuthClient || new OAuth2Client(validAudiences[0]);

        const ticket = await client.verifyIdToken({
          idToken,
          audience: validAudiences.length > 0 ? validAudiences : undefined,
        });

        const payload = ticket.getPayload();
        if (!payload || payload.email_verified === false) {
          return res.status(401).json({
            success: false,
            message: 'Email akun Google belum terverifikasi.',
          });
        }
        verifiedEmail = payload.email;
        verifiedName = payload.name || payload.given_name || null;
        verifiedGoogleId = payload.sub;
        verifiedAvatar = payload.picture || null;
      } catch (tokenErr) {
        return res.status(401).json({
          success: false,
          message: 'Google idToken tidak valid atau kedaluwarsa: ' + tokenErr.message,
        });
      }

      if (!verifiedEmail) {
        return res.status(400).json({
          success: false,
          message: 'Data autentikasi Google tidak lengkap: email tidak ditemukan dari token.',
        });
      }

      // Untuk Web Admin: JANGAN membuat admin baru otomatis. Hanya izinkan admin terdaftar.
      const existingAdmin = await adminModel.findByEmail(verifiedEmail.toLowerCase().trim());
      if (forAdmin) {
        if (!existingAdmin) {
          return res.status(403).json({
            success: false,
            message: 'Akun Google Anda tidak terdaftar sebagai admin NutriMeal.',
          });
        }

        const token = signJwt({
          sub: existingAdmin.id,
          name: existingAdmin.name,
          email: existingAdmin.email,
          role: existingAdmin.role || 'admin',
          type: 'admin',
        });
        return res.status(200).json({
          success: true,
          message: 'Login Google Admin berhasil.',
          data: {
            id: existingAdmin.id,
            name: existingAdmin.name,
            email: existingAdmin.email,
            role: existingAdmin.role,
            token,
          },
        });
      }

      // Cari atau buat customer di database untuk Mobile Customer
      const customer = await customerModel.findOrCreateGoogleUser({
        googleId: verifiedGoogleId,
        email: verifiedEmail.toLowerCase().trim(),
        name: verifiedName || 'Pengguna NutriMeal',
        avatarUrl: verifiedAvatar,
        phone: req.body.phone || '',
      });

      if (!customer) {
        return res.status(500).json({
          success: false,
          message: 'Terjadi kendala saat memproses akun Anda. Silakan coba lagi.',
        });
      }

      const token = signJwt({
        sub: customer.id,
        email: customer.email,
        role: 'customer',
        type: 'customer',
      });

      return res.status(200).json({
        success: true,
        message: 'Autentikasi Google berhasil.',
        data: {
          customer: {
            id: customer.id,
            name: customer.name,
            email: customer.email,
            is_verified: Boolean(customer.is_verified ?? true),
            email_verified: Boolean(customer.email_verified ?? true),
            phone: customer.phone || '',
            address: customer.address || '',
            avatar_url: customer.avatar_url || verifiedAvatar || null,
            height_cm: customer.height_cm ?? null,
            weight_kg: customer.weight_kg ?? null,
            age: customer.age ?? null,
            allergies: customer.allergies || [],
            dietary_goals: customer.dietary_goals || [],
            target_calories: customer.target_calories ?? 1800,
            two_factor_auth: customer.two_factor_auth,
            total_transactions: Number(customer.total_orders || 0),
            total_orders: Number(customer.total_orders || 0),
            total_spent: Number(customer.total_spent || 0),
            active_subscription: customer.active_subscription || null,
          },
          token,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  // GET /api/auth/customer-me (Cek Sesi Customer Mobile - wajib JWT valid)
  async getCustomerMe(req, res, next) {
    try {
      const token = extractBearerToken(req);
      const payload = verifyJwt(token);
      if (!payload || !payload.sub || payload.role !== 'customer') {
        return res.status(401).json({
          success: false,
          message: 'Token sesi customer tidak valid atau telah berakhir.',
        });
      }

      const customer = await customerModel.getById(payload.sub);
      if (!customer) {
        return res.status(404).json({
          success: false,
          message: 'Customer tidak ditemukan atau sesi telah berakhir.',
        });
      }

      return res.status(200).json({
        success: true,
        data: customer,
      });
    } catch (error) {
      next(error);
    }
  },

  // POST /api/auth/register (Daftar Admin Baru — Hanya untuk Superadmin)
  async registerAdmin(req, res, next) {
    try {
      const { name, email, password, role } = req.body;

      if (!name || !email || !password) {
        return res.status(400).json({
          success: false,
          message: 'Nama, email, dan password wajib diisi.',
        });
      }

      // Cek apakah email sudah terdaftar
      const existing = await adminModel.findByEmail(email);
      if (existing) {
        return res.status(409).json({
          success: false,
          message: 'Email sudah terdaftar sebagai admin.',
        });
      }

      const hashedPassword = await bcrypt.hash(String(password), 10);
      const newAdmin = await adminModel.create({
        name: name.trim(),
        email: email.toLowerCase().trim(),
        password: hashedPassword,
        role: role || 'admin',
      });

      return res.status(201).json({
        success: true,
        message: 'Akun admin berhasil dibuat.',
        data: {
          id: newAdmin.id,
          name: newAdmin.name,
          email: newAdmin.email,
          role: newAdmin.role,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  // POST /api/auth/customer-register (Daftar Customer Baru dari Mobile)
  async registerCustomer(req, res, next) {
    try {
      const { name, email, phone, password } = req.body;

      if (!name || !email || !password) {
        return res.status(400).json({
          success: false,
          message: 'Nama, email, dan password wajib diisi.',
        });
      }

      const cleanEmail = email.toLowerCase().trim();
      const existing = await customerModel.findByEmail(cleanEmail);
      if (existing) {
        return res.status(409).json({
          success: false,
          message: 'Email sudah terdaftar pada akun lain.',
        });
      }

      const normalizedPhone = customerModel.normalizePhoneNumber(phone);
      if (normalizedPhone) {
        const existingPhone = await customerModel.findByPhone(normalizedPhone);
        if (existingPhone) {
          return res.status(409).json({
            success: false,
            message: 'Nomor WhatsApp sudah terdaftar pada akun lain.',
          });
        }
      }

      const hashedPassword = await bcrypt.hash(String(password), 10);
      let newCustomer;
      try {
        newCustomer = await customerModel.create({
          name: name.trim(),
          email: cleanEmail,
          phone: normalizedPhone,
          password: hashedPassword,
        });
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

      const token = signJwt({
        sub: newCustomer.id,
        email: newCustomer.email,
        role: 'customer',
        type: 'customer',
      });

      return res.status(201).json({
        success: true,
        message: 'Pendaftaran berhasil! Akun Anda siap digunakan.',
        data: {
          customer: {
            id: newCustomer.id,
            name: newCustomer.name,
            email: newCustomer.email,
            is_verified: Boolean(newCustomer.is_verified),
            email_verified: Boolean(newCustomer.email_verified),
            phone: newCustomer.phone,
            address: newCustomer.address,
            avatar_url: newCustomer.avatar_url || null,
          },
          token,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  // POST /api/auth/send-email-verification
  async sendEmailVerification(req, res, next) {
    try {
      const body = req.body || {};
      const token = extractBearerToken(req);
      let authCustomerId = null;
      if (token) {
        try {
          const payload = verifyJwt(token);
          if (payload && payload.sub && payload.role === 'customer') {
            authCustomerId = String(payload.sub);
          }
        } catch {
          authCustomerId = null;
        }
      }

      const customerId = body.customer_id || body.customerId || authCustomerId || null;
      const customer = customerId ? await customerModel.getById(customerId) : null;
      const rawEmail = body.email || customer?.email || '';
      const cleanEmail = String(rawEmail).toLowerCase().trim();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

      if (!cleanEmail || !emailRegex.test(cleanEmail)) {
        return res.status(400).json({
          success: false,
          message: 'Alamat email wajib diisi dengan format yang valid.',
        });
      }

      if (customer && cleanEmail !== String(customer.email || '').toLowerCase().trim()) {
        const dup = await customerModel.findByEmail(cleanEmail);
        if (dup && dup.id !== customer.id) {
          return res.status(409).json({
            success: false,
            message: 'Email sudah digunakan oleh akun lain.',
          });
        }
      }

      const otpCode = String(crypto.randomInt(1000, 10000));
      await emailVerificationModel.createOtp({
        customerId: customer?.id || customerId,
        email: cleanEmail,
        otpCode,
        ttlMinutes: 10,
      });

      await sendVerificationOtp({
        to: cleanEmail,
        otp: otpCode,
        name: customer?.name || 'Pelanggan NutriMeal',
      });

      return res.status(200).json({
        success: true,
        message: 'Kode verifikasi telah dikirim ke email Anda.',
      });
    } catch (error) {
      next(error);
    }
  },

  // POST /api/auth/verify-email
  async verifyEmail(req, res, next) {
    try {
      const body = req.body || {};
      const token = extractBearerToken(req);
      let authCustomerId = null;
      if (token) {
        try {
          const payload = verifyJwt(token);
          if (payload && payload.sub && payload.role === 'customer') {
            authCustomerId = String(payload.sub);
          }
        } catch {
          authCustomerId = null;
        }
      }

      const customerId = body.customer_id || body.customerId || authCustomerId || null;
      const otp = String(body.otp || '').trim();
      let customer = customerId ? await customerModel.getById(customerId) : null;
      const cleanEmail = String(body.email || customer?.email || '').toLowerCase().trim();

      if (!cleanEmail || !otp) {
        return res.status(400).json({
          success: false,
          message: 'Email dan kode OTP wajib diisi.',
        });
      }

      const verification = await emailVerificationModel.verifyOtp({
        email: cleanEmail,
        customerId: customer?.id || customerId,
        otp,
      });

      if (!verification.valid) {
        return res.status(400).json({
          success: false,
          message: 'Kode verifikasi salah atau sudah kedaluwarsa.',
        });
      }

      if (!customer) {
        customer = await customerModel.findByEmail(cleanEmail);
      }

      let updatedCustomer = customer;
      if (customer) {
        const updatePayload = { is_verified: true };
        if (cleanEmail !== String(customer.email || '').toLowerCase().trim()) {
          const dup = await customerModel.findByEmail(cleanEmail);
          if (dup && dup.id !== customer.id) {
            return res.status(409).json({
              success: false,
              message: 'Email sudah digunakan oleh akun lain.',
            });
          }
          updatePayload.email = cleanEmail;
        }
        updatedCustomer = await customerModel.update(customer.id, updatePayload);
      }

      return res.status(200).json({
        success: true,
        message: 'Email berhasil diverifikasi!',
        data: updatedCustomer,
      });
    } catch (error) {
      next(error);
    }
  },

  // POST /api/auth/forgot-password
  async forgotPassword(req, res, next) {
    try {
      const cleanEmail = String(req.body?.email || '').toLowerCase().trim();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!cleanEmail || !emailRegex.test(cleanEmail)) {
        return res.status(400).json({
          success: false,
          message: 'Format email tidak valid.',
        });
      }

      const customer = await customerModel.findByEmail(cleanEmail);
      const admin = customer ? null : await adminModel.findByEmail(cleanEmail);
      const account = customer || admin;
      if (!account) {
        return res.status(404).json({
          success: false,
          message: 'Email tidak terdaftar.',
        });
      }

      const otpCode = String(crypto.randomInt(1000, 10000));
      await emailVerificationModel.createOtp({
        customerId: customer ? customer.id : null,
        email: cleanEmail,
        otpCode,
        purpose: 'password_reset',
        ttlMinutes: 10,
      });

      await sendPasswordResetOtp({
        to: cleanEmail,
        otp: otpCode,
        name: account.name || 'Pengguna NutriMeal',
      });

      return res.status(200).json({
        success: true,
        message: 'Kode OTP reset kata sandi telah dikirim ke email Anda.',
      });
    } catch (error) {
      next(error);
    }
  },

  // POST /api/auth/verify-reset-otp
  async verifyResetOtp(req, res, next) {
    try {
      const cleanEmail = String(req.body?.email || '').toLowerCase().trim();
      const otp = String(req.body?.otp || '').trim();
      if (!cleanEmail || !otp) {
        return res.status(400).json({
          success: false,
          message: 'Email dan kode OTP wajib diisi.',
        });
      }

      const result = await emailVerificationModel.issueResetToken({
        email: cleanEmail,
        otp,
      });

      if (!result.valid) {
        return res.status(400).json({
          success: false,
          message: 'Kode OTP salah atau sudah kedaluwarsa.',
        });
      }

      return res.status(200).json({
        success: true,
        message: 'Kode OTP valid!',
        data: {
          reset_token: result.resetToken,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  // POST /api/auth/reset-password
  async resetPassword(req, res, next) {
    try {
      const cleanEmail = String(req.body?.email || '').toLowerCase().trim();
      const otp = String(req.body?.otp || '').trim();
      const newPassword = String(req.body?.new_password || '');
      const resetToken = req.body?.reset_token ? String(req.body.reset_token).trim() : null;

      if (!cleanEmail || !otp) {
        return res.status(400).json({
          success: false,
          message: 'Email dan kode OTP wajib diisi.',
        });
      }

      if (newPassword.length < 8) {
        return res.status(400).json({
          success: false,
          message: 'Kata sandi baru minimal 8 karakter.',
        });
      }

      const customer = await customerModel.findByEmail(cleanEmail);
      const admin = await adminModel.findByEmail(cleanEmail);
      if (!customer && !admin) {
        return res.status(404).json({
          success: false,
          message: 'Email tidak terdaftar.',
        });
      }

      const record = await emailVerificationModel.findActiveOtp({
        email: cleanEmail,
        otp,
        purpose: 'password_reset',
        resetToken,
      });

      if (!record) {
        return res.status(400).json({
          success: false,
          message: 'Kode OTP salah atau sudah kedaluwarsa.',
        });
      }

      const hashedPassword = await bcrypt.hash(newPassword, 10);
      if (customer) {
        await customerModel.update(customer.id, { password: hashedPassword });
      }
      if (admin) {
        await adminModel.updatePassword(admin.id, hashedPassword);
      }
      await emailVerificationModel.consumeOtpById(record.id);

      return res.status(200).json({
        success: true,
        message: 'Kata sandi berhasil diperbarui!',
      });
    } catch (error) {
      next(error);
    }
  },
};

module.exports = authController;
