const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

process.env.JWT_SECRET = 'unit-test-jwt-secret-nutrimeal';
process.env.MIDTRANS_SERVER_KEY = 'SB-Mid-server-UNITTESTKEY123';
process.env.MIDTRANS_IS_PRODUCTION = 'false';

const { createPaymentModel } = require('../src/model/paymentModel');
const { createMidtransClient } = require('../src/lib/midtrans');
const { signJwt } = require('../src/lib/jwt');
const orderController = require('../src/controller/orderController');

function createMockDbState({ simulateDuplicateInsert = false } = {}) {
  const meals = [
    {
      id: 'meal-1',
      name: 'Grilled Chicken Rice Bowl',
      category: 'Tinggi Protein',
      calories: 520,
      price: 45000,
      image_url: '/uploads/chicken.jpg',
      schedule: 'Setiap Hari',
      delivery_time: '11:30 - 13:00 WIB',
      is_available: 1,
    },
    {
      id: 'meal-rabu',
      name: 'Pepes Tongkol Rabu',
      category: 'Ikan',
      calories: 480,
      price: 42000,
      image_url: '/uploads/pepes.jpg',
      schedule: 'Setiap Hari Rabu',
      delivery_time: '12:00 - 13:00 WIB',
      is_available: 1,
    },
    {
      id: 'meal-off',
      name: 'Menu Habis',
      category: 'Diet',
      calories: 400,
      price: 40000,
      image_url: '',
      delivery_time: '11:30 - 13:00 WIB',
      is_available: 0,
    },
  ];

  const packages = [
    {
      id: 'pkg-1',
      name: 'Paket Sehat Diet Mingguan',
      type: 'Mingguan',
      portions: '10 Porsi (Makan Siang & Malam)',
      price: 350000,
    },
    {
      id: 'pkg-popular',
      name: 'Paket Bulanan Lengkap',
      type: 'Bulanan',
      portions: '60 Box (Siang & Malam)',
      price: 750000,
    },
  ];

  const vouchers = [
    {
      id: 'voc-1',
      code: 'DISKON10',
      discount_type: 'percent',
      discount_value: 10,
      max_discount: 20000,
      min_spend: 40000,
      valid_until: '2099-12-31',
      quota: 50,
      used_count: 2,
      is_active: 1,
    },
    {
      id: 'voc-ship',
      code: 'GRATISONGKIR',
      discount_type: 'free_shipping',
      discount_value: 0,
      max_discount: null,
      min_spend: 30000,
      valid_until: '2099-12-31',
      quota: 50,
      used_count: 0,
      is_active: 1,
    },
    {
      id: 'voc-exp',
      code: 'KADALUARSA',
      discount_type: 'nominal',
      discount_value: 10000,
      max_discount: null,
      min_spend: 0,
      valid_until: '2020-01-01',
      quota: 50,
      used_count: 0,
      is_active: 1,
    },
    {
      id: 'voc-full',
      code: 'HABIS',
      discount_type: 'nominal',
      discount_value: 10000,
      max_discount: null,
      min_spend: 0,
      valid_until: '2099-12-31',
      quota: 5,
      used_count: 5,
      is_active: 1,
    },
  ];

  const customers = [
    { id: 'cst-a', name: 'Andi A', email: 'a@test.com', total_orders: 0, total_spent: 0 },
    { id: 'cst-b', name: 'Budi B', email: 'b@test.com', total_orders: 0, total_spent: 0 },
  ];

  const orders = [];
  const payments = [];
  const subscriptions = [];
  let dupBypassOnce = false;

  async function runQuery(sql, params = []) {
    const clean = sql.replace(/\s+/g, ' ').trim();

    if (clean.startsWith('SELECT id, package_name, status FROM subscriptions WHERE customer_id = ?')) {
      return [
        subscriptions.filter(
          (s) => s.customer_id === params[0] && ['Aktif', 'Dijeda'].includes(s.status)
        ),
      ];
    }
    if (clean.startsWith('SELECT * FROM packages WHERE id = ?')) {
      return [packages.filter((p) => p.id === params[0])];
    }
    if (clean.includes('FROM meals WHERE id IN')) {
      const set = new Set(params);
      return [meals.filter((m) => set.has(m.id))];
    }
    if (clean.startsWith('SELECT * FROM vouchers WHERE code = ?')) {
      return [vouchers.filter((v) => v.code === params[0])];
    }
    if (clean.startsWith('SELECT * FROM customers WHERE id = ?')) {
      return [customers.filter((c) => c.id === params[0])];
    }
    if (clean.startsWith('SELECT * FROM payments WHERE customer_id = ? AND idempotency_key = ?')) {
      if (simulateDuplicateInsert && !dupBypassOnce) {
        dupBypassOnce = true;
        return [[]];
      }
      return [payments.filter((p) => p.customer_id === params[0] && p.idempotency_key === params[1])];
    }
    if (clean.startsWith('SELECT * FROM payments WHERE customer_id = ?') && clean.includes("status = 'creating'")) {
      return [payments.filter((p) => p.customer_id === params[0] && p.status === 'creating')];
    }
    if (clean.startsWith('SELECT * FROM payments WHERE customer_id = ?') && clean.includes("status = 'pending'")) {
      return [payments.filter((p) => p.customer_id === params[0] && p.status === 'pending' && p.qr_string)];
    }
    if (clean.startsWith('SELECT * FROM payments WHERE provider_order_id = ?')) {
      return [payments.filter((p) => p.provider_order_id === params[0])];
    }
    if (clean.startsWith('SELECT * FROM payments WHERE id = ?')) {
      return [payments.filter((p) => p.id === params[0])];
    }
    if (clean.startsWith('SELECT * FROM orders WHERE id = ?')) {
      return [orders.filter((o) => o.id === params[0])];
    }
    if (clean.startsWith('INSERT INTO orders')) {
      const [
        id,
        customer_id,
        customer_name,
        customer_phone,
        customer_address,
        address_detail,
        package_name,
        package_detail,
        menu_name,
        menu_detail,
        portions_count,
        delivery_schedule,
        delivery_batch,
        day,
        total_price,
        courier_notes,
        kitchen_notes,
      ] = params;
      orders.push({
        id,
        customer_id,
        customer_name,
        customer_phone,
        customer_address,
        address_detail,
        package_name,
        package_detail,
        menu_name,
        menu_detail,
        portions_count,
        delivery_schedule,
        delivery_batch,
        day,
        status: 'Menunggu Pembayaran',
        total_price,
        payment_method: 'QRIS',
        payment_status: 'Menunggu Pembayaran',
        courier_notes,
        kitchen_notes,
      });
      return [{ affectedRows: 1 }];
    }
    if (clean.startsWith('INSERT INTO payments')) {
      const [
        id,
        order_id,
        customer_id,
        provider_order_id,
        gross_amount,
        idempotency_key,
        request_hash,
        midtrans_idempotency_key,
        request_snapshot,
      ] = params;
      if (payments.some((p) => p.customer_id === customer_id && p.idempotency_key === idempotency_key)) {
        const dupErr = new Error('Duplicate entry');
        dupErr.code = 'ER_DUP_ENTRY';
        throw dupErr;
      }
      payments.push({
        id,
        order_id,
        customer_id,
        provider: 'midtrans_qris',
        provider_order_id,
        transaction_id: null,
        gross_amount,
        status: 'creating',
        qr_string: null,
        qr_url: null,
        expires_at: null,
        paid_at: null,
        idempotency_key,
        request_hash,
        midtrans_idempotency_key,
        request_snapshot,
        raw_response: null,
        created_at: new Date(),
      });
      return [{ affectedRows: 1 }];
    }
    if (clean.startsWith("UPDATE payments SET status = 'pending', transaction_id =")) {
      const [transaction_id, qr_string, qr_url, expires_at, raw_response, id] = params;
      const p = payments.find((x) => x.id === id && ['creating', 'pending'].includes(x.status));
      if (p) {
        p.status = 'pending';
        p.transaction_id = transaction_id || p.transaction_id;
        p.qr_string = qr_string;
        p.qr_url = qr_url;
        p.expires_at = expires_at;
        p.raw_response = raw_response;
      }
      return [{ affectedRows: p ? 1 : 0 }];
    }
    if (clean.startsWith("UPDATE payments SET status = 'paid'")) {
      const [txId, raw, id] = params;
      const p = payments.find((x) => x.id === id);
      if (p) {
        p.status = 'paid';
        p.paid_at = p.paid_at || new Date();
        p.transaction_id = txId || p.transaction_id;
        p.raw_response = raw;
      }
      return [{ affectedRows: p ? 1 : 0 }];
    }
    if (clean.startsWith('UPDATE payments SET status = ?, transaction_id = COALESCE')) {
      const [status, txId, raw, id] = params;
      const p = payments.find((x) => x.id === id);
      if (p) {
        p.status = status;
        p.transaction_id = txId || p.transaction_id;
        p.raw_response = raw;
      }
      return [{ affectedRows: p ? 1 : 0 }];
    }
    if (clean.startsWith('UPDATE payments SET transaction_id = COALESCE(?, transaction_id)')) {
      const [txId, raw, id] = params;
      const p = payments.find((x) => x.id === id);
      if (p) {
        p.transaction_id = txId || p.transaction_id;
        p.raw_response = raw;
      }
      return [{ affectedRows: p ? 1 : 0 }];
    }
    if (clean.startsWith("UPDATE payments SET status = 'failed'")) {
      const [raw, id] = params;
      const p = payments.find((x) => x.id === id);
      if (p) {
        p.status = 'failed';
        p.raw_response = raw;
      }
      return [{ affectedRows: 1 }];
    }
    if (clean.startsWith("UPDATE orders SET payment_status = 'Lunas'")) {
      const o = orders.find((x) => x.id === params[0]);
      if (o) {
        o.payment_status = 'Lunas';
        if (o.status === 'Menunggu Pembayaran') o.status = 'Diterima';
      }
      return [{ affectedRows: o ? 1 : 0 }];
    }
    if (clean.startsWith('UPDATE orders SET status = CASE WHEN status =')) {
      if (params.length === 1) {
        const o = orders.find((x) => x.id === params[0]);
        if (o) {
          if (o.status === 'Menunggu Pembayaran') o.status = 'Dibatalkan';
          if (o.payment_status === 'Menunggu Pembayaran') o.payment_status = 'Dibatalkan';
        }
        return [{ affectedRows: o ? 1 : 0 }];
      }
      const [paymentStatus, id] = params;
      const o = orders.find((x) => x.id === id);
      if (o) {
        o.payment_status = paymentStatus;
        if (o.status === 'Menunggu Pembayaran') o.status = 'Dibatalkan';
      }
      return [{ affectedRows: o ? 1 : 0 }];
    }
    if (clean.startsWith('UPDATE customers SET total_orders = total_orders + 1')) {
      const [spent, id] = params;
      const c = customers.find((x) => x.id === id);
      if (c) {
        c.total_orders += 1;
        c.total_spent += Number(spent);
      }
      return [{ affectedRows: 1 }];
    }
    if (clean.startsWith('UPDATE customers SET active_subscription = ?')) {
      const [pkgName, id] = params;
      const c = customers.find((x) => x.id === id);
      if (c) c.active_subscription = pkgName;
      return [{ affectedRows: 1 }];
    }
    if (clean.startsWith('UPDATE vouchers SET used_count = used_count + 1')) {
      const v = vouchers.find((x) => x.id === params[0] && x.used_count < x.quota);
      if (v) v.used_count += 1;
      return [{ affectedRows: v ? 1 : 0 }];
    }
    if (clean.startsWith('INSERT INTO subscriptions')) {
      subscriptions.push({
        id: params[0],
        customer_id: params[1],
        package_name: params[4],
        total_days: params[10],
        status: 'Aktif',
      });
      return [{ affectedRows: 1 }];
    }

    throw new Error(`Unhandled SQL in mock pool: ${clean}`);
  }

  const pool = {
    query: runQuery,
    async getConnection() {
      return {
        query: runQuery,
        async beginTransaction() {},
        async commit() {},
        async rollback() {},
        release() {},
      };
    },
  };

  return { pool, orders, payments, vouchers, subscriptions, customers };
}

function makeSig(orderId, statusCode, grossAmount) {
  return crypto
    .createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${process.env.MIDTRANS_SERVER_KEY}`)
    .digest('hex');
}

test('calculateQuote computes exact server totals and rejects invalid vouchers/meals', async () => {
  const { pool } = createMockDbState();
  const model = createPaymentModel({ pool });

  const quote = await model.calculateQuote({
    items: [{ meal_id: 'meal-1', qty: 2 }],
    voucher_code: 'DISKON10',
  });
  assert.equal(quote.subtotal, 90000);
  assert.equal(quote.tax, 0);
  assert.equal(quote.shipping_fee, 10000);
  assert.equal(quote.discount, 9000);
  assert.equal(quote.total, 91000);

  const shipQuote = await model.calculateQuote({
    items: [{ meal_id: 'meal-1', qty: 1 }],
    voucher_code: 'GRATISONGKIR',
  });
  assert.equal(shipQuote.tax, 0);
  assert.equal(shipQuote.discount, 10000);
  assert.equal(shipQuote.total, 45000);

  const dualQuote = await model.calculateQuote({
    items: [{ meal_id: 'meal-1', qty: 2 }],
    voucher_codes: ['DISKON10', 'GRATISONGKIR'],
  });
  assert.equal(dualQuote.tax, 0);
  assert.equal(dualQuote.discount, 19000);
  assert.equal(dualQuote.total, 90000 + 10000 - 19000);

  await assert.rejects(
    () => model.calculateQuote({ items: [{ meal_id: 'meal-off', qty: 1 }] }),
    (err) => err.statusCode === 400
  );
  await assert.rejects(
    () => model.calculateQuote({ items: [{ meal_id: 'meal-1', qty: 1 }], voucher_code: 'KADALUARSA' }),
    (err) => err.statusCode === 400
  );
  await assert.rejects(
    () => model.calculateQuote({ items: [{ meal_id: 'meal-1', qty: 1 }], voucher_code: 'HABIS' }),
    (err) => err.statusCode === 400
  );
  await assert.rejects(
    () => model.calculateQuote({ items: [{ meal_id: 'meal-1', qty: 0 }] }),
    (err) => err.statusCode === 400
  );
});

test('idempotency enforces UUID v4, request_hash mismatch (422), creating processing (409), ER_DUP_ENTRY, and closed state (409)', async () => {
  const state = createMockDbState({ simulateDuplicateInsert: true });
  let chargeCalls = 0;
  let capturedIdempotencyHeader = null;
  let cancelCalledWithIdempotency = false;

  const mockFetch = async (url, init) => {
    if (String(url).includes('/v2/charge')) {
      chargeCalls += 1;
      capturedIdempotencyHeader = init.headers['Idempotency-Key'];
      const body = JSON.parse(init.body);
      return new Response(
        JSON.stringify({
          status_code: '201',
          transaction_id: `tx-${chargeCalls}`,
          order_id: body.transaction_details.order_id,
          gross_amount: `${body.transaction_details.gross_amount}.00`,
          transaction_status: 'pending',
          qr_string: `000201-${body.transaction_details.order_id}`,
          actions: [{ name: 'generate-qr-code', url: `https://sandbox/qr/${body.transaction_details.order_id}` }],
          expiry_time: '2099-12-31 23:59:59',
        }),
        { status: 201 }
      );
    }
    if (String(url).endsWith('/cancel')) {
      cancelCalledWithIdempotency = Boolean(init.headers['Idempotency-Key']);
      return new Response(JSON.stringify({ status_code: '200', transaction_status: 'cancel' }), { status: 200 });
    }
    if (String(url).endsWith('/status')) {
      return new Response(
        JSON.stringify({ status_code: '201', transaction_status: 'pending' }),
        { status: 200 }
      );
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const realMidtrans = createMidtransClient({ fetchImpl: mockFetch });
  const model = createPaymentModel({
    pool: state.pool,
    midtrans: realMidtrans,
    notificationService: { sendToCustomer: async () => {} },
    getNow: () => new Date('2026-12-07T03:00:00.000Z'), // Senin 10:00 WIB
  });

  // Non-UUID key rejected
  await assert.rejects(
    () =>
      model.createQrisPayment({
        customerId: 'cst-a',
        body: {
          idempotency_key: 'not-a-uuid',
          items: [{ meal_id: 'meal-1', qty: 1 }],
          customer_phone: '08123456789',
          customer_address: 'Jl. Soekarno Hatta No. 1',
        },
      }),
    (err) => err.statusCode === 400
  );

  const validUuid = crypto.randomUUID();
  const payload = {
    idempotency_key: validUuid,
    items: [{ meal_id: 'meal-1', qty: 1 }],
    customer_phone: '08123456789',
    customer_address: 'Jl. Soekarno Hatta No. 1',
  };

  const first = await model.createQrisPayment({ customerId: 'cst-a', body: payload });
  assert.equal(chargeCalls, 1);
  assert.ok(capturedIdempotencyHeader && capturedIdempotencyHeader.length <= 46);

  // Concurrent duplicate insert (ER_DUP_ENTRY) returns exact same payment without second charge
  const concurrentDup = await model.createQrisPayment({ customerId: 'cst-a', body: payload });
  assert.equal(chargeCalls, 1);
  assert.equal(concurrentDup.payment_id, first.payment_id);

  // Different payload with same idempotency_key -> 422 IDEMPOTENCY_MISMATCH
  await assert.rejects(
    () =>
      model.createQrisPayment({
        customerId: 'cst-a',
        body: { ...payload, items: [{ meal_id: 'meal-1', qty: 2 }] },
      }),
    (err) => err.statusCode === 422 && err.errorCode === 'IDEMPOTENCY_MISMATCH'
  );

  // Fresh 'creating' record -> 409 PAYMENT_PROCESSING
  const creatingUuid = crypto.randomUUID();
  state.payments.push({
    id: 'PAY-CREATING-1',
    order_id: 'ORD-CREATING-1',
    customer_id: 'cst-a',
    provider_order_id: 'ORD-CREATING-1',
    gross_amount: 57250,
    status: 'creating',
    idempotency_key: creatingUuid,
    request_hash: state.payments[0].request_hash,
    created_at: new Date(),
  });
  await assert.rejects(
    () =>
      model.createQrisPayment({
        customerId: 'cst-a',
        body: { ...payload, idempotency_key: creatingUuid },
      }),
    (err) => err.statusCode === 409 && err.errorCode === 'PAYMENT_PROCESSING'
  );

  // Customer B cannot read or cancel Customer A's payment
  await assert.rejects(
    () => model.getPaymentById({ paymentId: first.payment_id, customerId: 'cst-b' }),
    (err) => err.statusCode === 403
  );
  await assert.rejects(
    () => model.cancelPayment({ paymentId: first.payment_id, customerId: 'cst-b' }),
    (err) => err.statusCode === 403
  );

  // Cancel does not send Idempotency-Key header, then reusing cancelled UUID returns 409 PAYMENT_CLOSED
  await model.cancelPayment({ paymentId: first.payment_id, customerId: 'cst-a' });
  assert.equal(cancelCalledWithIdempotency, false);
  await assert.rejects(
    () => model.createQrisPayment({ customerId: 'cst-a', body: payload }),
    (err) => err.statusCode === 409 && err.errorCode === 'PAYMENT_CLOSED'
  );
});

test('202 / timeout on charge recovers via same Midtrans Idempotency-Key without falsely marking failed', async () => {
  const state = createMockDbState();
  let chargeAttempts = 0;

  const mockMidtrans = {
    verifySignatureKey: () => true,
    parseMidtransExpiryToDate: () => new Date(Date.now() + 900000),
    async chargeQris({ orderId, grossAmount }) {
      chargeAttempts += 1;
      if (chargeAttempts === 1) {
        return {
          isPending202: true,
          statusCode: '202',
          transactionId: 'tx-202',
          orderId,
          grossAmount,
          transactionStatus: 'pending',
          qrString: null,
          qrUrl: null,
          rawResponse: { status_code: '202' },
        };
      }
      return {
        isPending202: false,
        statusCode: '201',
        transactionId: 'tx-202',
        orderId,
        grossAmount,
        transactionStatus: 'pending',
        qrString: '000201-RECOVERED',
        qrUrl: 'https://sandbox/qr-recovered',
        expiryTime: new Date(Date.now() + 900000),
        rawResponse: { status_code: '201', transaction_status: 'pending' },
      };
    },
    async getTransactionStatus() {
      return { httpStatus: 200, data: { status_code: '201', transaction_status: 'pending' } };
    },
  };

  const model = createPaymentModel({
    pool: state.pool,
    midtrans: mockMidtrans,
    notificationService: { sendToCustomer: async () => {} },
    getNow: () => new Date('2026-12-07T03:00:00.000Z'), // Senin 10:00 WIB
  });

  const payment = await model.createQrisPayment({
    customerId: 'cst-a',
    body: {
      idempotency_key: crypto.randomUUID(),
      items: [{ meal_id: 'meal-1', qty: 1 }],
      customer_phone: '08123456789',
      customer_address: 'Jl. Ijen No. 1',
    },
  });

  assert.equal(chargeAttempts, 2);
  assert.equal(payment.status, 'pending');
  assert.equal(payment.qr_string, '000201-RECOVERED');
});

test('webhook signature validation, idempotent settlement, and anti-downgrade guard', async () => {
  const state = createMockDbState();
  let notificationsSent = 0;

  const realMidtrans = createMidtransClient();
  const mockMidtrans = {
    verifySignatureKey: realMidtrans.verifySignatureKey,
    async chargeQris({ orderId, grossAmount }) {
      return {
        isPending202: false,
        statusCode: '201',
        transactionId: 'tx-settle-1',
        orderId,
        grossAmount: String(grossAmount),
        qrString: '000201-SUB',
        qrUrl: 'https://sandbox/qr',
        expiryTime: new Date(Date.now() + 15 * 60 * 1000),
        rawResponse: { transaction_status: 'pending' },
      };
    },
    async getTransactionStatus(orderId) {
      const p = state.payments.find((x) => x.provider_order_id === orderId);
      return {
        httpStatus: 200,
        data: {
          order_id: orderId,
          transaction_id: 'tx-settle-1',
          transaction_status: 'settlement',
          status_code: '200',
          gross_amount: `${p.gross_amount}.00`,
        },
      };
    },
  };

  const model = createPaymentModel({
    pool: state.pool,
    midtrans: mockMidtrans,
    notificationService: {
      sendToCustomer: async () => {
        notificationsSent += 1;
      },
    },
    getNow: () => new Date('2026-12-07T03:00:00.000Z'), // Senin 10:00 WIB
  });

  const payment = await model.createQrisPayment({
    customerId: 'cst-a',
    body: {
      idempotency_key: crypto.randomUUID(),
      package_id: 'pkg-popular',
      customer_phone: '08123456789',
      customer_address: 'Jl. Ijen No. 8',
    },
  });

  await assert.rejects(
    () =>
      model.handleWebhookNotification({
        order_id: payment.provider_order_id,
        status_code: '200',
        gross_amount: `${payment.amount}.00`,
        signature_key: 'bad-signature',
      }),
    (err) => err.statusCode === 401
  );

  const validSig = makeSig(payment.provider_order_id, '200', `${payment.amount}.00`);
  const settled1 = await model.handleWebhookNotification({
    order_id: payment.provider_order_id,
    status_code: '200',
    gross_amount: `${payment.amount}.00`,
    signature_key: validSig,
    transaction_status: 'settlement',
  });
  assert.equal(settled1.status, 'paid');
  assert.equal(settled1.payment_status, 'Lunas');
  assert.equal(state.subscriptions.length, 1);
  assert.equal(state.subscriptions[0].total_days, 30);
  assert.equal(notificationsSent, 1);

  const settled2 = await model.handleWebhookNotification({
    order_id: payment.provider_order_id,
    status_code: '200',
    gross_amount: `${payment.amount}.00`,
    signature_key: validSig,
    transaction_status: 'settlement',
  });
  assert.equal(settled2.status, 'paid');
  assert.equal(state.subscriptions.length, 1);
  assert.equal(notificationsSent, 1);

  const afterExpire = await model.syncPaymentStatus({
    paymentId: payment.payment_id,
    midtransData: { transaction_status: 'expire' },
  });
  assert.equal(afterExpire.status, 'paid');
});

test('cancelPayment returns 409 Conflict if Midtrans reports already settled', async () => {
  const state = createMockDbState();
  const mockMidtrans = {
    verifySignatureKey: () => true,
    async chargeQris({ orderId, grossAmount }) {
      return {
        isPending202: false,
        statusCode: '201',
        transactionId: 'tx-c1',
        orderId,
        grossAmount: String(grossAmount),
        qrString: '000201-C1',
        qrUrl: 'https://sandbox/c1',
        expiryTime: new Date(Date.now() + 15 * 60 * 1000),
        rawResponse: {},
      };
    },
    async getTransactionStatus(orderId) {
      const p = state.payments.find((x) => x.provider_order_id === orderId);
      return {
        httpStatus: 200,
        data: {
          order_id: orderId,
          transaction_id: 'tx-c1',
          transaction_status: 'settlement',
          status_code: '200',
          gross_amount: `${p.gross_amount}.00`,
        },
      };
    },
    async cancelTransaction() {
      throw new Error('Should not cancel an already settled transaction');
    },
  };

  const model = createPaymentModel({
    pool: state.pool,
    midtrans: mockMidtrans,
    notificationService: { sendToCustomer: async () => {} },
    getNow: () => new Date('2026-12-07T03:00:00.000Z'), // Senin 10:00 WIB
  });

  const payment = await model.createQrisPayment({
    customerId: 'cst-a',
    body: {
      idempotency_key: crypto.randomUUID(),
      items: [{ meal_id: 'meal-1', qty: 1 }],
      customer_phone: '08123456789',
      customer_address: 'Jl. Malang No. 5',
    },
  });

  await assert.rejects(
    () => model.cancelPayment({ paymentId: payment.payment_id, customerId: 'cst-a' }),
    (err) => err.statusCode === 409 && err.payment?.status === 'paid'
  );
});

test('POST /api/orders rejects payment_status Lunas from customer or unauthenticated caller', async () => {
  const customerJwt = signJwt({ id: 'cst-a', role: 'customer', email: 'a@test.com' });

  const makeReq = (token) => ({
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: {
      customer_name: 'Andi',
      customer_phone: '081234',
      customer_address: 'Jl. Testing',
      package_name: 'Grilled Chicken',
      total_price: 50000,
      payment_status: 'Lunas',
    },
  });

  const makeRes = () => {
    const out = { statusCode: 200, jsonBody: null };
    return {
      status(code) {
        out.statusCode = code;
        return this;
      },
      json(body) {
        out.jsonBody = body;
        return out;
      },
    };
  };

  const unauthRes = await orderController.create(makeReq(null), makeRes(), (e) => {
    throw e;
  });
  assert.equal(unauthRes.statusCode, 403);

  const custRes = await orderController.create(makeReq(customerJwt), makeRes(), (e) => {
    throw e;
  });
  assert.equal(custRes.statusCode, 403);
});

test('checkoutSchedule enforces lunch (00:00-13:00 WIB) and dinner (13:00-17:00 WIB) windows and meal days', async () => {
  const {
    validateCheckoutWindow,
    getCheckoutSlotsStatus,
    getMealOrderAvailability,
  } = require('../src/lib/checkoutSchedule');

  // 7 Des 2026 adalah hari Senin
  const wibMon = (hh, mm) => new Date(Date.UTC(2026, 11, 7, hh - 7, mm, 0));

  // Makan Siang: 00:00 - 13:00 WIB
  assert.equal(validateCheckoutWindow({ deliveryBatch: 'Pagi/Siang', now: wibMon(0, 0) }), 'Pagi/Siang');
  assert.equal(validateCheckoutWindow({ deliveryBatch: 'Pagi/Siang', now: wibMon(12, 30) }), 'Pagi/Siang');
  assert.equal(validateCheckoutWindow({ deliveryBatch: 'Pagi/Siang', now: wibMon(13, 0) }), 'Pagi/Siang');
  assert.throws(
    () => validateCheckoutWindow({ deliveryBatch: 'Pagi/Siang', now: wibMon(13, 1) }),
    (err) => err.statusCode === 400 && err.errorCode === 'CHECKOUT_WINDOW_CLOSED'
  );
  assert.throws(
    () => validateCheckoutWindow({ deliveryBatch: 'Pagi/Siang', now: wibMon(15, 0) }),
    (err) => err.statusCode === 400 && err.errorCode === 'CHECKOUT_WINDOW_CLOSED'
  );

  // Makan Malam: 13:00 - 17:00 WIB
  assert.equal(validateCheckoutWindow({ deliveryBatch: 'Sore/Malam', now: wibMon(13, 0) }), 'Sore/Malam');
  assert.equal(validateCheckoutWindow({ deliveryBatch: 'Sore/Malam', now: wibMon(17, 0) }), 'Sore/Malam');
  assert.throws(
    () => validateCheckoutWindow({ deliveryBatch: 'Sore/Malam', now: wibMon(12, 45) }),
    (err) => err.statusCode === 400 && err.errorCode === 'CHECKOUT_WINDOW_CLOSED'
  );
  assert.throws(
    () => validateCheckoutWindow({ deliveryBatch: 'Sore/Malam', now: wibMon(17, 1) }),
    (err) => err.statusCode === 400 && err.errorCode === 'CHECKOUT_WINDOW_CLOSED'
  );

  // Slot status helper
  const statusAt1230 = getCheckoutSlotsStatus(wibMon(12, 30));
  assert.equal(statusAt1230.slots['Pagi/Siang'].is_open, true);
  assert.equal(statusAt1230.slots['Pagi/Siang'].checkout_window, '00:00 - 13:00 WIB');
  assert.equal(statusAt1230.slots['Pagi/Siang'].cutoff_window, '00:00–13:00 WIB');
  assert.equal(statusAt1230.slots['Sore/Malam'].is_open, false);

  const statusAt14 = getCheckoutSlotsStatus(wibMon(14, 0));
  assert.equal(statusAt14.slots['Pagi/Siang'].is_open, false);
  assert.equal(statusAt14.slots['Pagi/Siang'].checkout_window, '00:00 - 13:00 WIB');
  assert.equal(statusAt14.slots['Pagi/Siang'].cutoff_window, '00:00–13:00 WIB');
  assert.equal(statusAt14.slots['Pagi/Siang'].delivery_window, '12:00 - 13:00 WIB');
  assert.equal(statusAt14.slots['Sore/Malam'].is_open, true);
  assert.equal(statusAt14.slots['Sore/Malam'].cutoff_window, '13:00–17:00 WIB');
  assert.equal(statusAt14.slots['Sore/Malam'].delivery_window, '18:00 - 19:00 WIB');

  // Per-meal availability: Menu hari Rabu dicek hari Senin 10:00 WIB -> terkunci dengan info Rabu, 9 Des 2026 • 00:00 - 13:00 WIB
  const wedAvailOnMon = getMealOrderAvailability(
    { name: 'Pepes Tongkol', schedule: 'Setiap Hari Rabu', delivery_time: '12:00 - 13:00 WIB' },
    wibMon(10, 0)
  );
  assert.equal(wedAvailOnMon.can_order_now, false);
  assert.equal(wedAvailOnMon.next_available_day, 'Rabu');
  assert.equal(wedAvailOnMon.next_available_date, '2026-12-09');
  assert.equal(wedAvailOnMon.next_available_time, '00:00 - 13:00 WIB');
  assert.equal(wedAvailOnMon.next_available_label, 'Rabu, 9 Des 2026 • 00:00 - 13:00 WIB');

  // Subscription daily cutoff (Makan Siang 00:00-13:00 WIB)
  const subscriptionDailyModel = require('../src/model/subscriptionDailyModel');
  assert.equal(subscriptionDailyModel.getBatchWindowInfo('Pagi/Siang').cutoff_window, '00:00–13:00 WIB');
  assert.equal(subscriptionDailyModel.isBatchPastCutoff('2026-12-07', 'Pagi/Siang', wibMon(13, 0)), false);
  assert.equal(subscriptionDailyModel.isBatchPastCutoff('2026-12-07', 'Pagi/Siang', wibMon(13, 1)), true);

  // Menu Belum Dijadwalkan
  const unscheduledAvail = getMealOrderAvailability(
    { name: 'Menu Baru', schedule: 'Belum Dijadwalkan', delivery_time: '12:00 - 13:00 WIB' },
    wibMon(10, 0)
  );
  assert.equal(unscheduledAvail.can_order_now, false);
  assert.equal(unscheduledAvail.next_available_label, 'Belum dijadwalkan');

  // createQrisPayment rejects lunch checkout at 19:00 WIB & rejects Wednesday meal on Monday 10:00 WIB
  const state = createMockDbState();
  const modelAt19 = createPaymentModel({
    pool: state.pool,
    midtrans: { async chargeQris() { throw new Error('Should not charge'); } },
    notificationService: { sendToCustomer: async () => {} },
    getNow: () => wibMon(19, 0),
  });

  await assert.rejects(
    () =>
      modelAt19.createQrisPayment({
        customerId: 'cst-a',
        body: {
          idempotency_key: crypto.randomUUID(),
          items: [{ meal_id: 'meal-1', qty: 1 }],
          delivery_batch: 'Pagi/Siang',
          customer_phone: '08123456789',
          customer_address: 'Jl. Malang No. 5',
        },
      }),
    (err) => err.statusCode === 400 && err.errorCode === 'CHECKOUT_WINDOW_CLOSED'
  );

  const modelAtMon10 = createPaymentModel({
    pool: state.pool,
    midtrans: { async chargeQris() { throw new Error('Should not charge'); } },
    notificationService: { sendToCustomer: async () => {} },
    getNow: () => wibMon(10, 0),
  });

  await assert.rejects(
    () =>
      modelAtMon10.createQrisPayment({
        customerId: 'cst-a',
        body: {
          idempotency_key: crypto.randomUUID(),
          items: [{ meal_id: 'meal-rabu', qty: 1 }],
          delivery_batch: 'Pagi/Siang',
          customer_phone: '08123456789',
          customer_address: 'Jl. Malang No. 5',
        },
      }),
    (err) =>
      err.statusCode === 400 &&
      err.errorCode === 'CHECKOUT_WINDOW_CLOSED' &&
      err.availability?.next_available_day === 'Rabu'
  );
});

test('computeSubscriptionSchedule calculates total_portions, remaining_portions, and daily selection exports exist', () => {
  const { computeSubscriptionSchedule } = require('../src/model/paymentModel');
  const subscriptionDailyModel = require('../src/model/subscriptionDailyModel');
  const subscriptionController = require('../src/controller/subscriptionController');

  const scheduleExplicit = computeSubscriptionSchedule(
    {
      id: 'pkg-popular',
      name: 'Paket Bulanan Lengkap',
      type: 'Bulanan',
      total_days: 30,
      total_portions: 60,
      meal_slot: 'Siang & Malam',
    },
    new Date('2026-12-07T03:00:00Z')
  );
  assert.equal(scheduleExplicit.total_days, 30);
  assert.equal(scheduleExplicit.days_remaining, 30);
  assert.equal(scheduleExplicit.total_portions, 60);
  assert.equal(scheduleExplicit.remaining_portions, 60);
  assert.equal(scheduleExplicit.meal_slot, 'Siang & Malam');

  const scheduleLunchOnly = computeSubscriptionSchedule(
    {
      id: 'pkg-lunch',
      name: 'Paket Hemat Siang',
      type: 'Bulanan',
      portions: '30x Makan Siang',
    },
    new Date('2026-12-07T03:00:00Z')
  );
  assert.equal(scheduleLunchOnly.total_days, 30);
  assert.equal(scheduleLunchOnly.total_portions, 30);
  assert.equal(scheduleLunchOnly.remaining_portions, 30);
  assert.equal(scheduleLunchOnly.meal_slot, 'Makan Siang');

  assert.equal(typeof subscriptionDailyModel.getDailySelectionsForSubscription, 'function');
  assert.equal(typeof subscriptionDailyModel.selectMealForDate, 'function');
  assert.equal(typeof subscriptionDailyModel.getDailyQueue, 'function');
  assert.equal(typeof subscriptionDailyModel.lockSessionAndAssignBestSeller, 'function');
  assert.equal(typeof subscriptionDailyModel.updateDeliveryStatus, 'function');
  assert.equal(typeof subscriptionDailyModel.getSubscriptionHistory, 'function');

  assert.equal(typeof subscriptionController.getDailyQueue, 'function');
  assert.equal(typeof subscriptionController.lockSession, 'function');
  assert.equal(typeof subscriptionController.updateDeliveryStatus, 'function');
  assert.equal(typeof subscriptionController.getDailySelections, 'function');
  assert.equal(typeof subscriptionController.selectMeal, 'function');
  assert.equal(typeof subscriptionController.getHistory, 'function');
});

test('meals availability.session, delivery_time normalization, and dynamic subscription delivery_time_slot without auto_renew', () => {
  const { normalizeDeliveryTime, getMealOrderAvailability } = require('../src/lib/checkoutSchedule');
  const subscriptionModel = require('../src/model/subscriptionModel');

  assert.equal(normalizeDeliveryTime('11:30 - 13:00 WIB'), '12:00 - 13:00 WIB');
  assert.equal(normalizeDeliveryTime('17:00 - 18:30 WIB'), '18:00 - 19:00 WIB');

  const wibMonMorning = new Date(Date.UTC(2026, 11, 7, 10 - 7, 0, 0)); // Mon 10:00 WIB
  const dinnerAvail = getMealOrderAvailability(
    { name: 'Opor Ayam', schedule: 'Setiap Hari Rabu', delivery_time: '18:00 - 19:00 WIB' },
    wibMonMorning
  );
  assert.equal(dinnerAvail.session, 'Sore/Malam');
  assert.deepEqual(dinnerAvail.scheduled_days, ['Rabu']);

  const lunchAvail = getMealOrderAvailability(
    { name: 'Grilled Chicken', schedule: 'Setiap Hari', delivery_time: '12:00 - 13:00 WIB' },
    wibMonMorning
  );
  assert.equal(lunchAvail.session, 'Pagi/Siang');
  assert.deepEqual(lunchAvail.scheduled_days, ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat']);

  // Date formatting must not shift backwards on local midnight Date objects
  const localMidnight = new Date(2026, 11, 9, 0, 0, 0);
  assert.equal(subscriptionModel.formatDateYmd(localMidnight), '2026-12-09');

  // Dynamic delivery_time_slot
  const wibMon12 = new Date(Date.UTC(2026, 11, 7, 12 - 7, 0, 0));
  const wibMon15 = new Date(Date.UTC(2026, 11, 7, 15 - 7, 0, 0));
  const wibMon20 = new Date(Date.UTC(2026, 11, 7, 20 - 7, 0, 0));
  const wibFri20 = new Date(Date.UTC(2026, 11, 11, 20 - 7, 0, 0));
  const wibSat10 = new Date(Date.UTC(2026, 11, 12, 10 - 7, 0, 0));

  assert.equal(
    subscriptionModel.computeDynamicDeliveryTimeSlot({ status: 'Dijeda', meal_slot: 'Siang & Malam', remaining_portions: 10 }, wibMon12),
    'Langganan dijeda'
  );
  assert.equal(
    subscriptionModel.computeDynamicDeliveryTimeSlot({ status: 'Aktif', meal_slot: 'Siang & Malam', remaining_portions: 10 }, wibMon12),
    '12:00 - 13:00 WIB (Makan Siang Hari Ini)'
  );
  assert.equal(
    subscriptionModel.computeDynamicDeliveryTimeSlot({ status: 'Aktif', meal_slot: 'Siang & Malam', remaining_portions: 10 }, wibMon15),
    '18:00 - 19:00 WIB (Makan Malam Hari Ini)'
  );
  assert.equal(
    subscriptionModel.computeDynamicDeliveryTimeSlot({ status: 'Aktif', meal_slot: 'Siang & Malam', remaining_portions: 10 }, wibMon20),
    '12:00 - 13:00 WIB (Makan Siang Besok)'
  );
  assert.equal(
    subscriptionModel.computeDynamicDeliveryTimeSlot({ status: 'Aktif', meal_slot: 'Siang & Malam', remaining_portions: 10 }, wibFri20),
    '12:00 - 13:00 WIB (Makan Siang Senin)'
  );
  assert.equal(
    subscriptionModel.computeDynamicDeliveryTimeSlot({ status: 'Aktif', meal_slot: 'Siang & Malam', remaining_portions: 10 }, wibSat10),
    '12:00 - 13:00 WIB (Makan Siang Senin)'
  );

  const formattedRow = subscriptionModel.formatSubscriptionRow(
    {
      id: 'sub-1',
      status: 'Aktif',
      meal_slot: 'Siang & Malam',
      start_date: localMidnight,
      end_date: new Date(2026, 11, 16, 0, 0, 0),
      total_days: 7,
      days_remaining: 7,
      total_portions: 14,
      remaining_portions: 14,
      auto_renew: 1,
    },
    wibMon15
  );
  assert.equal('auto_renew' in formattedRow, false);
  assert.equal(formattedRow.start_date, '2026-12-09');
  assert.equal(formattedRow.end_date, '2026-12-16');
  assert.equal(formattedRow.delivery_time_slot, '18:00 - 19:00 WIB (Makan Malam Hari Ini)');
});

test('dynamic Haversine shipping fee from UB Vokasi Dieng and phone normalization helper', async () => {
  const { computeDynamicShippingFee } = require('../src/model/paymentModel');
  const customerModel = require('../src/model/customerModel');
  const { pool } = createMockDbState();
  const model = createPaymentModel({ pool });

  // Same point as UB Vokasi Dieng -> minimum Rp 2.000
  const near = computeDynamicShippingFee({ latitude: -7.9718, longitude: 112.5963 });
  assert.equal(near.distanceKm, 0);
  assert.equal(near.shippingFee, 2000);

  // ~3.98 km away (Alun-alun Malang approx -7.9826, 112.6308 -> ~3.98 km * 2000 = ~7969)
  const far = computeDynamicShippingFee({ latitude: -7.9826, longitude: 112.6308 });
  assert.ok(far.distanceKm > 3 && far.distanceKm < 5);
  assert.ok(far.shippingFee >= 7000 && far.shippingFee <= 9000);

  // Fallback Rp 10.000 when coordinates missing
  const fallback = computeDynamicShippingFee({});
  assert.equal(fallback.distanceKm, null);
  assert.equal(fallback.shippingFee, 10000);

  // Quote with coordinates + free_shipping voucher
  const quoteWithCoords = await model.calculateQuote({
    items: [{ meal_id: 'meal-1', qty: 1 }],
    voucher_code: 'GRATISONGKIR',
    latitude: -7.9826,
    longitude: 112.6308,
  });
  assert.equal(quoteWithCoords.tax, 0);
  assert.equal(quoteWithCoords.shipping_fee, far.shippingFee);
  assert.equal(quoteWithCoords.discount, far.shippingFee);
  assert.equal(quoteWithCoords.total, 45000);

  // Phone normalization
  assert.equal(customerModel.normalizePhoneNumber('+62 857-3629-2760'), '085736292760');
  assert.equal(customerModel.normalizePhoneNumber('6285736292760'), '085736292760');
  assert.equal(customerModel.normalizePhoneNumber('85736292760'), '085736292760');
  assert.equal(customerModel.normalizePhoneNumber('085736292760'), '085736292760');
});

test('comma-separated voucher_code parses multiple vouchers in quote, QRIS, and used_count increment', async () => {
  const { pool, vouchers } = createMockDbState();
  const midtrans = {
    async chargeQris(payload) {
      return {
        isPending202: false,
        statusCode: '201',
        transactionId: 'tx-multi-1',
        orderId: payload.orderId,
        grossAmount: payload.grossAmount,
        transactionStatus: 'pending',
        qrString: '000201010212MOCKQR',
        qrUrl: 'https://api.sandbox.midtrans.com/v2/qris/mock/qr-code',
        expiryTime: new Date(Date.now() + 15 * 60 * 1000),
        rawResponse: { status_code: '201' },
      };
    },
  };
  const wibMorning = new Date(Date.UTC(2026, 11, 11, 9 - 7, 0, 0));
  const model = createPaymentModel({ pool, midtrans, getNow: () => wibMorning });

  const quote = await model.calculateQuote({
    items: [{ meal_id: 'meal-1', qty: 2 }], // subtotal 90.000, shipping 10.000
    voucher_code: 'GRATISONGKIR, DISKON10',
  });
  // DISKON10 = 10% * 90.000 = 9.000, GRATISONGKIR = 10.000 -> total discount = 19.000, total = 81.000
  assert.deepEqual(quote.voucher_codes, ['GRATISONGKIR', 'DISKON10']);
  assert.equal(quote.discount, 19000);
  assert.equal(quote.total, 81000);

  const created = await model.createQrisPayment({
    customerId: 'cst-a',
    body: {
      idempotency_key: crypto.randomUUID(),
      items: [{ meal_id: 'meal-1', qty: 2 }],
      voucher_code: 'GRATISONGKIR, DISKON10',
      customer_phone: '081234567890',
      customer_address: 'Jl. Veteran No. 1 Malang',
      delivery_batch: 'Pagi/Siang',
    },
  });
  assert.equal(created.amount, 81000);
  assert.equal(created.discount, 19000);
  assert.equal(created.voucher_code, 'GRATISONGKIR, DISKON10');
  assert.ok(created.qr_string);

  const beforeShip = vouchers.find((v) => v.code === 'GRATISONGKIR').used_count;
  const beforeDisc = vouchers.find((v) => v.code === 'DISKON10').used_count;
  await model.syncPaymentStatus({
    paymentId: created.payment_id,
    midtransData: {
      transaction_status: 'settlement',
      gross_amount: '81000',
      transaction_id: 'tx-multi-1',
    },
  });
  assert.equal(vouchers.find((v) => v.code === 'GRATISONGKIR').used_count, beforeShip + 1);
  assert.equal(vouchers.find((v) => v.code === 'DISKON10').used_count, beforeDisc + 1);
});

test('prevents duplicate subscription purchase (409) in quote and QRIS when Aktif or Dijeda', async () => {
  const state = createMockDbState();
  state.subscriptions.push({
    id: 'SUB-ACTIVE-1',
    customer_id: 'cst-a',
    package_name: 'Paket Bulanan Lengkap',
    status: 'Aktif',
  });
  state.subscriptions.push({
    id: 'SUB-PAUSED-2',
    customer_id: 'cst-b',
    package_name: 'Paket Sehat Diet Mingguan',
    status: 'Dijeda',
  });

  const model = createPaymentModel({ pool: state.pool });
  const { createPaymentController } = require('../src/controller/paymentController');
  const paymentController = createPaymentController({ model });

  await assert.rejects(
    () => model.calculateQuote({ package_id: 'pkg-1', customer_id: 'cst-a' }),
    (err) => err.statusCode === 409 && err.errorCode === 'ACTIVE_SUBSCRIPTION_EXISTS'
  );

  await assert.rejects(
    () =>
      model.createQrisPayment({
        customerId: 'cst-b',
        body: {
          idempotency_key: crypto.randomUUID(),
          package_id: 'pkg-1',
          customer_phone: '081234567890',
          customer_address: 'Jl. Veteran No. 1 Malang',
        },
      }),
    (err) => err.statusCode === 409 && err.errorCode === 'ACTIVE_SUBSCRIPTION_EXISTS'
  );

  // HTTP 409 via paymentController.quote
  const req = {
    customerId: 'cst-a',
    body: { package_id: 'pkg-1' },
  };
  let statusOut = 0;
  let jsonOut = null;
  const res = {
    status(code) {
      statusOut = code;
      return this;
    },
    json(payload) {
      jsonOut = payload;
      return this;
    },
  };
  await paymentController.quote(req, res, (e) => {
    throw e;
  });
  assert.equal(statusOut, 409);
  assert.equal(jsonOut.success, false);
  assert.equal(jsonOut.code, 'ACTIVE_SUBSCRIPTION_EXISTS');
});

test('orderModel.enrichOrders returns complete Shopee-style order fields for QRIS and manual Admin orders', async () => {
  const orderModel = require('../src/model/orderModel');
  const mockDb = {
    async query(sql) {
      const clean = sql.replace(/\s+/g, ' ').trim();
      if (clean.includes('FROM payments')) {
        return [
          [
            {
              order_id: 'ORD-QRIS-1',
              payment_tx_status: 'paid',
              gross_amount: 81000,
              request_snapshot: JSON.stringify({
                voucher_code: 'GRATISONGKIR, DISKON10',
                breakdown: {
                  subtotal: 90000,
                  shipping_fee: 10000,
                  distance_km: 4.5,
                  discount: 19000,
                  total: 81000,
                },
                delivery: {
                  address_detail: 'Gerbang hijau',
                },
                items: [
                  {
                    meal_id: 'meal-1',
                    name: 'Grilled Chicken Rice Bowl',
                    unit_price: 45000,
                    qty: 2,
                    line_total: 90000,
                    image_url: '/uploads/chicken.jpg',
                  },
                ],
              }),
            },
          ],
        ];
      }
      if (clean.includes('FROM meals')) {
        return [
          [
            {
              id: 'meal-1',
              name: 'Grilled Chicken Rice Bowl',
              price: 45000,
              image_url: '/uploads/chicken.jpg',
            },
          ],
        ];
      }
      return [[]];
    },
  };

  const rows = [
    {
      id: 'ORD-QRIS-1',
      customer_id: 'cst-a',
      customer_address: 'Jl. Candi Penataran 43',
      delivery_batch: 'Pagi/Siang',
      delivery_schedule: '12:00 - 13:00 WIB',
      status: 'Diterima',
      payment_status: 'Lunas',
      payment_method: 'QRIS',
      total_price: 81000,
      portions_count: 2,
      kitchen_notes: 'Kurangi sambal',
      created_at: '2026-12-11T00:00:00.000Z',
    },
    {
      id: 'ORD-ADMIN-1',
      customer_id: 'cst-a',
      customer_address: 'Jl. Soekarno Hatta',
      delivery_batch: 'Sore/Malam',
      delivery_schedule: '18:00 - 19:00 WIB',
      package_name: 'Grilled Chicken Rice Bowl',
      menu_name: 'Grilled Chicken Rice Bowl',
      status: 'Diterima',
      payment_status: 'Lunas',
      payment_method: 'QRIS',
      total_price: 90000,
      portions_count: 2,
      courier_notes: 'Titip satpam',
      created_at: '2026-12-11T01:00:00.000Z',
    },
  ];

  const enriched = await orderModel.enrichOrders(rows, mockDb);
  assert.equal(enriched.length, 2);

  const qrisOrder = enriched[0];
  assert.equal(qrisOrder.order_code, '#ORD-QRIS-1');
  assert.equal(qrisOrder.delivery_address, 'Jl. Candi Penataran 43');
  assert.equal(qrisOrder.notes, 'Kurangi sambal');
  assert.equal(qrisOrder.subtotal, 90000);
  assert.equal(qrisOrder.shipping_fee, 10000);
  assert.equal(qrisOrder.distance_km, 4.5);
  assert.equal(qrisOrder.discount, 19000);
  assert.equal(qrisOrder.voucher_code, 'GRATISONGKIR, DISKON10');
  assert.equal(qrisOrder.total_price, 81000);
  assert.deepEqual(qrisOrder.items, [
    {
      meal_id: 'meal-1',
      menu_name: 'Grilled Chicken Rice Bowl',
      image_url: '/uploads/chicken.jpg',
      quantity: 2,
      unit_price: 45000,
      line_total: 90000,
    },
  ]);

  const adminOrder = enriched[1];
  assert.equal(adminOrder.order_code, '#ORD-ADMIN-1');
  assert.equal(adminOrder.delivery_address, 'Jl. Soekarno Hatta');
  assert.equal(adminOrder.notes, 'Titip satpam');
  assert.equal(adminOrder.subtotal, 90000);
  assert.equal(adminOrder.shipping_fee, 0);
  assert.equal(adminOrder.distance_km, null);
  assert.equal(adminOrder.discount, 0);
  assert.equal(adminOrder.voucher_code, null);
  assert.equal(adminOrder.total_price, 90000);
  assert.deepEqual(adminOrder.items, [
    {
      meal_id: 'meal-1',
      menu_name: 'Grilled Chicken Rice Bowl',
      image_url: '/uploads/chicken.jpg',
      quantity: 2,
      unit_price: 45000,
      line_total: 90000,
    },
  ]);
});

test('orderController sends customer notification when status changes to Dikirim or Selesai', async () => {
  const orderModel = require('../src/model/orderModel');
  const notificationService = require('../src/lib/notificationService');

  const sentNotifications = [];
  const origGetById = orderModel.getById;
  const origUpdateStatus = orderModel.updateStatus;
  const origSendToCustomer = notificationService.sendToCustomer;

  let currentOrder = {
    id: 'ORD-NOTIF-1',
    order_code: '#ORD-NOTIF-1',
    customer_id: 'cst-notif-1',
    customer_phone: '081234567890',
    payment_status: 'Lunas',
    status: 'Diproses',
  };

  orderModel.getById = async () => ({ ...currentOrder });
  orderModel.updateStatus = async (_id, nextStatus) => {
    currentOrder = { ...currentOrder, status: nextStatus };
    return { ...currentOrder };
  };
  notificationService.sendToCustomer = async (payload) => {
    sentNotifications.push(payload);
    return { success: true, notificationId: sentNotifications.length, pushSent: false, hasToken: false };
  };

  const makeStatusReqRes = (statusVal) => {
    let codeOut = 0;
    let bodyOut = null;
    return {
      req: { params: { id: 'ORD-NOTIF-1' }, body: { status: statusVal } },
      res: {
        status(code) {
          codeOut = code;
          return this;
        },
        json(payload) {
          bodyOut = payload;
          return this;
        },
      },
      getResult: () => ({ codeOut, bodyOut }),
    };
  };

  try {
    const r1 = makeStatusReqRes('Dikirim');
    await orderController.updateStatus(r1.req, r1.res, (e) => {
      throw e;
    });
    assert.equal(r1.getResult().codeOut, 200);
    assert.equal(sentNotifications.length, 1);
    assert.equal(sentNotifications[0].customerId, 'cst-notif-1');
    assert.equal(sentNotifications[0].type, 'pesanan');
    assert.equal(sentNotifications[0].orderId, '#ORD-NOTIF-1');
    assert.equal(sentNotifications[0].title, 'Pesanan Sedang Dikirim (#ORD-NOTIF-1)');
    assert.equal(sentNotifications[0].route, '/riwayat-pesanan');
    assert.deepEqual(sentNotifications[0].data, {
      type: 'pesanan',
      order_id: '#ORD-NOTIF-1',
      status: 'Dikirim',
      route: '/riwayat-pesanan',
    });

    const r2 = makeStatusReqRes('Selesai');
    await orderController.updateStatus(r2.req, r2.res, (e) => {
      throw e;
    });
    assert.equal(r2.getResult().codeOut, 200);
    assert.equal(sentNotifications.length, 2);
    assert.equal(sentNotifications[1].title, 'Pesanan Telah Sampai (#ORD-NOTIF-1)');
    assert.equal(
      sentNotifications[1].body,
      'Pesanan Anda sudah sampai di tujuan. Selamat menikmati hidangan sehat NutriMeal!'
    );
    assert.equal(sentNotifications[1].route, '/riwayat-pesanan');
    assert.deepEqual(sentNotifications[1].data, {
      type: 'pesanan',
      order_id: '#ORD-NOTIF-1',
      status: 'Selesai',
      route: '/riwayat-pesanan',
    });
  } finally {
    orderModel.getById = origGetById;
    orderModel.updateStatus = origUpdateStatus;
    notificationService.sendToCustomer = origSendToCustomer;
  }
});

test('chatController creates admin notification when customer sends a message', async () => {
  const chatController = require('../src/controller/chatController');
  const chatModel = require('../src/model/chatModel');
  const adminNotificationModel = require('../src/model/adminNotificationModel');

  const createdNotifs = [];
  const origCreateMsg = chatModel.createMessage;
  const origAdminCreate = adminNotificationModel.create;

  chatModel.createMessage = async (payload) => ({
    id: 'm-test-1',
    sender: payload.sender,
    text: payload.text,
    time: '08:20',
  });
  adminNotificationModel.create = async (payload) => {
    createdNotifs.push(payload);
    return { id: 99, ...payload, is_read: false };
  };

  try {
    let statusCode = 0;
    const res = {
      status(c) {
        statusCode = c;
        return this;
      },
      json() {
        return this;
      },
    };
    await chatController.sendMessage(
      {
        body: {
          customerId: 'cst-1',
          customerName: 'Budi Santoso',
          sender: 'customer',
          text: 'Halo kak, pesanan saya jam berapa dikirim?',
        },
      },
      res,
      (e) => {
        throw e;
      }
    );
    assert.equal(statusCode, 201);
    assert.equal(createdNotifs.length, 1);
    assert.equal(createdNotifs[0].type, 'chat');
    assert.equal(createdNotifs[0].title, 'Chat Baru dari Budi Santoso');
    assert.equal(createdNotifs[0].route, '/admin/chat');
  } finally {
    chatModel.createMessage = origCreateMsg;
    adminNotificationModel.create = origAdminCreate;
  }
});
