require('dotenv').config();
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const path = require('path');

// Import Middleware Error Handler
const { errorHandler, notFoundHandler } = require('./src/lib/errorHandler');

// Import Routes
const mealRoutes = require('./src/routes/mealRoutes');
const packageRoutes = require('./src/routes/packageRoutes');
const orderRoutes = require('./src/routes/orderRoutes');
const voucherRoutes = require('./src/routes/voucherRoutes');
const customerRoutes = require('./src/routes/customerRoutes');
const subscriptionRoutes = require('./src/routes/subscriptionRoutes');
const faqRoutes = require('./src/routes/faqRoutes');
const authRoutes = require('./src/routes/authRoutes');
const uploadRoutes = require('./src/routes/uploadRoutes');
const notificationRoutes = require('./src/routes/notificationRoutes');
const aiPlannerRoutes = require('./src/routes/aiPlannerRoutes');
const chatRoutes = require('./src/routes/chatRoutes');
const paymentRoutes = require('./src/routes/paymentRoutes');

const app = express();
const PORT = process.env.PORT || 5000;

// ==========================================
// 1. Middleware Global (Urutan Sesuai Soal UTS)
// ==========================================

// a. CORS - Izinkan origin frontend (Next.js Admin Vercel, Flutter Web, & Mobile Native)
const configuredOrigins = [
  process.env.FRONTEND_URL,
  ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim()) : []),
].filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Izinkan request mobile native, server-to-server, webhook, atau tools (tanpa header origin)
      if (!origin || origin === 'null') {
        return callback(null, true);
      }

      // Di mode development, izinkan semua origin localhost dan LAN
      if (process.env.NODE_ENV !== 'production') {
        return callback(null, true);
      }

      // Di mode produksi, izinkan origin terdaftar atau preview domain Vercel
      let isAllowed = configuredOrigins.includes(origin);
      if (!isAllowed) {
        try {
          const hostname = new URL(origin).hostname;
          if (hostname.endsWith('.vercel.app')) {
            isAllowed = true;
          }
        } catch (_) {}
      }

      if (isAllowed) {
        return callback(null, true);
      }

      return callback(new Error(`Akses CORS ditolak untuk origin: ${origin}`));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    credentials: true,
  })
);

// b. Express JSON Body Parser
app.use(express.json());

// c. Logger Request (Morgan)
app.use(morgan('dev'));

// d. File Statis untuk Gambar Upload
app.use(
  '/uploads',
  express.static(path.join(__dirname, 'public/uploads'), {
    dotfiles: 'ignore',
    maxAge: '1d',
  })
);

// ==========================================
// 2. Health Check Root & API Status
// ==========================================
app.get(['/', '/api', '/health'], (req, res) => {
  res.status(200).json({
    success: true,
    message: 'NutriMeal REST API Server Berjalan Normal',
    version: '1.0.0',
    documentation: {
      meals: '/api/meals',
      packages: '/api/packages',
      orders: '/api/orders',
      vouchers: '/api/vouchers',
      customers: '/api/customers',
      subscriptions: '/api/subscriptions',
      faqs: '/api/faqs',
      auth: '/api/auth',
      upload: '/api/upload',
    },
  });
});

// ==========================================
// 3. Pendaftaran Router
// ==========================================
app.use('/api/meals', mealRoutes);
app.use('/api/packages', packageRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/vouchers', voucherRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/faqs', faqRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/ai-planner', aiPlannerRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/payments', paymentRoutes);

// ==========================================
// 4. Handler 404 (Membalas JSON)
// ==========================================
app.use(notFoundHandler);

// ==========================================
// 5. Error Handler 4 Parameter di Paling Akhir
// ==========================================
app.use(errorHandler);

// ==========================================
// 6. Jalankan Server
// ==========================================
app.listen(PORT, () => {
  console.log(`ðŸš€ Server NutriMeal Backend berjalan pada port http://localhost:${PORT}`);
  console.log(`ðŸ“‹ Environment: ${process.env.NODE_ENV || 'development'}`);
});

