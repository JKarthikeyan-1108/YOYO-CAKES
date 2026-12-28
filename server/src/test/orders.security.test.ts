import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import ordersRouter, { resolveAndValidateServerCoupon } from '../routes/orders';
import { PROMO_OFFERS } from '../config/offers';
import { auth as firebaseAdminAuth } from '../firebaseAdmin';
import { computeRazorpaySignature } from '../services/razorpayService';

describe('Express Orders Security, Promo Validation & Razorpay Endpoints', () => {
  let server: http.Server;
  let baseUrl = '';
  const originalFetch = global.fetch;

  before(async () => {
    process.env.RAZORPAY_KEY_ID = 'rzp_test_server_key';
    process.env.RAZORPAY_KEY_SECRET = 'server_secret_key_for_tests_12345';

    // Mock outbound Razorpay REST calls while leaving local Express HTTP traffic intact
    global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === 'https://api.razorpay.com/v1/orders' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body || '{}'));
        return new Response(
          JSON.stringify({
            id: 'order_rzp_mock_999',
            amount: body.amount,
            currency: body.currency || 'INR',
            receipt: body.receipt,
            status: 'created',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.startsWith('https://api.razorpay.com/v1/orders/order_rzp_mock_999')) {
        return new Response(
          JSON.stringify({
            id: 'order_rzp_mock_999',
            amount: 36000,
            currency: 'INR',
            status: 'created',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return originalFetch(input, init);
    }) as typeof fetch;

    const app = express();
    app.use(express.json());
    app.use('/api/orders', ordersRouter);

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    global.fetch = originalFetch;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('ignores client-supplied price/total/discount and computes canonical total on /create-razorpay-order', async () => {
    // cake-002 (Matilda Cake) canonical price = 200. Quantity 2 = 400. YOYO10 (10%) = 40 => total 360 (36000 paise)
    // Attacker tries sending price: 1, total: 1, discount: 999
    const resp = await originalFetch(`${baseUrl}/api/orders/create-razorpay-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ id: 'cake-002', quantity: 2, price: 1 }],
        fulfillment: 'pickup',
        couponCode: 'YOYO10',
        subtotal: 2,
        discount: 999,
        total: 1,
        amountPaise: 100,
      }),
    });

    assert.equal(resp.status, 200);
    const data = (await resp.json()) as any;
    assert.equal(data.subtotal, 400);
    assert.equal(data.discount, 40);
    assert.equal(data.total, 360);
    assert.equal(data.amountPaise, 36000);
    assert.equal(data.razorpayOrderId, 'order_rzp_mock_999');

    // Now test verification with an invalid/tampered signature -> must reject
    const badVerify = await originalFetch(`${baseUrl}/api/orders/verify-razorpay-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: data.orderId,
        razorpayOrderId: data.razorpayOrderId,
        razorpayPaymentId: 'pay_test_123456',
        razorpaySignature: 'tampered_invalid_signature',
      }),
    });
    assert.equal(badVerify.status, 400);
    const badData = (await badVerify.json()) as any;
    assert.equal(badData.verified, false);
    assert.equal(badData.error, 'InvalidSignature');

    // Valid HMAC-SHA256 signature -> accepted and returns server totals
    const validSig = computeRazorpaySignature(
      data.razorpayOrderId,
      'pay_test_123456',
      process.env.RAZORPAY_KEY_SECRET!
    );
    const goodVerify = await originalFetch(`${baseUrl}/api/orders/verify-razorpay-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: data.orderId,
        razorpayOrderId: data.razorpayOrderId,
        razorpayPaymentId: 'pay_test_123456',
        razorpaySignature: validSig,
      }),
    });
    assert.equal(goodVerify.status, 200);
    const goodData = (await goodVerify.json()) as any;
    assert.equal(goodData.verified, true);
    assert.equal(goodData.total, 360);
    assert.equal(goodData.discount, 40);
  });

  it('rejects inactive promo codes, enforces NEWYEAR10 & PONGAL15 IST rules, and rejects unknown product IDs on /create-razorpay-order', async () => {
    const newYearOffer = PROMO_OFFERS.find((o) => o.code === 'NEWYEAR10')!;
    const pongalOffer = PROMO_OFFERS.find((o) => o.code === 'PONGAL15')!;
    assert.equal(newYearOffer.active, true);
    assert.equal(pongalOffer.active, true);

    // Server coupon validation honours active festive windows & caps
    const nyValid = await resolveAndValidateServerCoupon('NEWYEAR10', 1500, new Date('2026-12-30T10:00:00.000Z'));
    assert.equal(nyValid.valid, true);
    assert.equal(nyValid.discount, 100);

    const pongalValid = await resolveAndValidateServerCoupon('PONGAL15', 2000, new Date('2027-01-12T10:00:00.000Z'));
    assert.equal(pongalValid.valid, true);
    assert.equal(pongalValid.discount, 150);

    // Temporarily add an inactive promo code to verify HTTP endpoint rejection regardless of wall clock date
    PROMO_OFFERS.push({
      code: 'INACTIVE_TEST',
      label: 'Inactive Test Offer',
      discountPercentage: 25,
      maxDiscount: 200,
      minOrderAmount: 100,
      startDate: '2025-01-01',
      endDate: '2099-12-31',
      active: false,
    });
    try {
      const inactiveResp = await originalFetch(`${baseUrl}/api/orders/create-razorpay-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ id: 'cake-002', quantity: 3 }],
          fulfillment: 'pickup',
          couponCode: 'INACTIVE_TEST',
        }),
      });
      assert.equal(inactiveResp.status, 400);
      const inactiveData = (await inactiveResp.json()) as any;
      assert.equal(inactiveData.error, 'InvalidCoupon');
      assert.match(inactiveData.message, /inactive/i);
    } finally {
      PROMO_OFFERS.pop();
    }

    const unknownProdResp = await originalFetch(`${baseUrl}/api/orders/create-razorpay-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ id: 'fake-cake-999', quantity: 1 }],
        fulfillment: 'pickup',
      }),
    });
    assert.equal(unknownProdResp.status, 400);
    const unknownData = (await unknownProdResp.json()) as any;
    assert.equal(unknownData.error, 'UnknownProduct');
  });

  it('requires Firebase OTP-verified phone token on /create and blocks reading another customer order with 403', async () => {
    const originalVerifyIdToken = firebaseAdminAuth.verifyIdToken.bind(firebaseAdminAuth);

    (firebaseAdminAuth as any).verifyIdToken = async (token: string) => {
      if (token === 'token-cust-a') {
        return { uid: 'cust-a-uid', phone_number: '+919876543210', admin: false };
      }
      if (token === 'token-cust-b') {
        return { uid: 'cust-b-uid', phone_number: '+919000011111', admin: false };
      }
      if (token === 'token-no-phone') {
        return { uid: 'email-only-uid', email: 'unverifiedphone@example.com', admin: false };
      }
      if (token === 'token-admin') {
        return { uid: 'admin-uid', email: 'admin@yoyocakes.com', admin: true };
      }
      throw new Error('Invalid token');
    };

    try {
      // 1. Unauthenticated read rejected with 401
      const unauthGet = await originalFetch(`${baseUrl}/api/orders/YOYO-12345`);
      assert.equal(unauthGet.status, 401);

      // 2. Non-admin token without Firebase OTP phone_number rejected with 403 on /create
      const noPhoneCreate = await originalFetch(`${baseUrl}/api/orders/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-no-phone',
        },
        body: JSON.stringify({
          items: [{ id: 'cake-001', quantity: 1 }],
          fulfillment: 'pickup',
        }),
      });
      assert.equal(noPhoneCreate.status, 403);
      const noPhoneBody = (await noPhoneCreate.json()) as any;
      assert.equal(noPhoneBody.error, 'PhoneVerificationRequired');

      // 3. OTP-verified Customer A creates an order
      const createResp = await originalFetch(`${baseUrl}/api/orders/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-cust-a',
        },
        body: JSON.stringify({
          items: [{ id: 'cake-001', quantity: 2, cakeMessages: ['Bday A', 'Bday B'] }],
          fulfillment: 'pickup',
          pickupDate: '2026-12-30',
          pickupSlot: '5:00 PM – 9:00 PM',
          customer: { name: 'Customer A', phone: '9876543210' },
        }),
      });
      assert.equal(createResp.status, 200);
      const created = (await createResp.json()) as any;
      assert.equal(created.order.userId, 'cust-a-uid');
      assert.equal(created.order.verifiedPhone, '+919876543210');

      // 4. Customer A can read their own order
      const ownRead = await originalFetch(`${baseUrl}/api/orders/${created.orderId}`, {
        headers: { Authorization: 'Bearer token-cust-a' },
      });
      assert.equal(ownRead.status, 200);

      // 5. Customer B CANNOT read Customer A's order -> 403 Forbidden
      const otherRead = await originalFetch(`${baseUrl}/api/orders/${created.orderId}`, {
        headers: { Authorization: 'Bearer token-cust-b' },
      });
      assert.equal(otherRead.status, 403);

      // 6. Customer B listing GET /api/orders does not receive Customer A's order
      const otherList = await originalFetch(`${baseUrl}/api/orders`, {
        headers: { Authorization: 'Bearer token-cust-b' },
      });
      assert.equal(otherList.status, 200);
      const otherListBody = (await otherList.json()) as any;
      assert.equal(
        otherListBody.orders.some((o: any) => o.id === created.orderId),
        false
      );

      // 7. Admin can read the order
      const adminRead = await originalFetch(`${baseUrl}/api/orders/${created.orderId}`, {
        headers: { Authorization: 'Bearer token-admin' },
      });
      assert.equal(adminRead.status, 200);
    } finally {
      (firebaseAdminAuth as any).verifyIdToken = originalVerifyIdToken;
    }
  });

  it('serves Render health endpoints without crashing and returns 503 cleanly when Razorpay secrets are missing', async () => {
    process.env.NODE_ENV = 'test';
    const { default: prodApp } = await import('../index');
    let prodServer!: http.Server;
    let prodBase = '';

    await new Promise<void>((resolve) => {
      prodServer = prodApp.listen(0, '127.0.0.1', () => {
        const addr = prodServer.address() as { port: number };
        prodBase = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const prevKeyId = process.env.RAZORPAY_KEY_ID;
    const prevKeySecret = process.env.RAZORPAY_KEY_SECRET;
    const prevViteKeyId = process.env.VITE_RAZORPAY_KEY_ID;

    try {
      delete process.env.RAZORPAY_KEY_ID;
      delete process.env.RAZORPAY_KEY_SECRET;
      delete process.env.VITE_RAZORPAY_KEY_ID;

      for (const path of ['/', '/health', '/api/health']) {
        const healthResp = await originalFetch(`${prodBase}${path}`);
        assert.equal(healthResp.status, 200);
        const healthBody = (await healthResp.json()) as any;
        assert.equal(healthBody.status, 'healthy');
        assert.equal(healthBody.service, 'yoyo-cakes-api');
        assert.equal(healthBody.checks.razorpayConfigured, false);
      }

      // Calling create-razorpay-order without Razorpay secrets returns 503 clearly (never crashes)
      const missingCredsOrder = await originalFetch(`${prodBase}/api/orders/create-razorpay-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ id: 'cake-002', quantity: 1 }],
          fulfillment: 'pickup',
        }),
      });
      assert.equal(missingCredsOrder.status, 503);
      const errBody = (await missingCredsOrder.json()) as any;
      assert.equal(errBody.error, 'RazorpayNotConfigured');
      assert.match(errBody.message, /RAZORPAY_KEY_SECRET/);
    } finally {
      if (prevKeyId !== undefined) process.env.RAZORPAY_KEY_ID = prevKeyId;
      if (prevKeySecret !== undefined) process.env.RAZORPAY_KEY_SECRET = prevKeySecret;
      if (prevViteKeyId !== undefined) process.env.VITE_RAZORPAY_KEY_ID = prevViteKeyId;
      await new Promise<void>((resolve) => prodServer.close(() => resolve()));
    }
  });
});
