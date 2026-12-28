import * as functions from 'firebase-functions';
import * as admin from 'firebase-admin';
import * as crypto from 'crypto';
import * as path from 'path';
import * as fs from 'fs';
import { findCanonicalProduct } from './data/catalog';
import { PROMO_OFFERS, evaluatePromoOffer, type PromoOffer } from './config/offers';

const serviceAccountPath = path.resolve(__dirname, '../serviceAccountKey.json');

if (!admin.apps.length) {
  if (fs.existsSync(serviceAccountPath)) {
    try {
      const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        databaseURL: process.env.FIREBASE_DATABASE_URL || 'https://yoyo-c46c3-default-rtdb.firebaseio.com',
        projectId: serviceAccount.project_id || process.env.FIREBASE_PROJECT_ID || 'yoyo-c46c3',
      });
    } catch (err) {
      console.warn('Failed reading local serviceAccountKey.json, falling back to default credentials:', err);
      admin.initializeApp({
        databaseURL: process.env.FIREBASE_DATABASE_URL || 'https://yoyo-c46c3-default-rtdb.firebaseio.com',
      });
    }
  } else {
    admin.initializeApp({
      databaseURL: process.env.FIREBASE_DATABASE_URL || 'https://yoyo-c46c3-default-rtdb.firebaseio.com',
    });
  }
}

const db = admin.firestore();

async function resolveCanonicalPrice(productId: string): Promise<{ price: number; name: string; category: string }> {
  const catalogItem = findCanonicalProduct(productId);
  try {
    const snap = await db.collection('products').doc(productId).get();
    if (snap.exists) {
      const data = snap.data();
      if (typeof data?.price === 'number' && data.price > 0) {
        return {
          price: data.price,
          name: data.name || catalogItem?.name || 'Cake Item',
          category: data.category || catalogItem?.category || 'Cakes',
        };
      }
    }
  } catch (err) {
    console.warn(`Product lookup failed for ${productId}:`, err);
  }

  if (catalogItem) {
    return {
      price: catalogItem.price,
      name: catalogItem.name,
      category: catalogItem.category,
    };
  }

  throw new functions.https.HttpsError('invalid-argument', `Unknown product: ${productId}`);
}

async function resolveAndValidatePromo(code: string, orderAmount: number) {
  const normalized = code.trim().toUpperCase();
  if (/[\s,;+]/.test(normalized)) {
    return evaluatePromoOffer(undefined, orderAmount, new Date(), normalized);
  }

  const configMatch = PROMO_OFFERS.find((o) => o.code.toUpperCase() === normalized);
  let resolvedOffer: PromoOffer | undefined = configMatch;

  try {
    const snap = await db.collection('coupons').where('code', '==', normalized).limit(1).get();
    if (!snap.empty) {
      const data = snap.docs[0].data() as Partial<PromoOffer>;
      resolvedOffer = {
        code: (data.code || normalized).toUpperCase(),
        label: data.label || configMatch?.label || normalized,
        discountPercentage: data.discountPercentage ?? configMatch?.discountPercentage ?? 0,
        maxDiscount: data.maxDiscount !== undefined ? data.maxDiscount : (configMatch?.maxDiscount ?? null),
        minOrderAmount: data.minOrderAmount ?? configMatch?.minOrderAmount ?? 0,
        startDate: data.startDate || configMatch?.startDate || '2025-01-01',
        endDate: data.endDate || configMatch?.endDate || '2099-12-31',
        active: typeof data.active === 'boolean' ? data.active : (configMatch?.active ?? false),
      };
    }
  } catch (err) {
    console.warn(`Coupon lookup failed for ${normalized}:`, err);
  }

  return evaluatePromoOffer(resolvedOffer, orderAmount, new Date(), normalized);
}

// 1. TRUSTED BACKEND OPERATION: ASSIGN ADMIN ROLE
export const setAdminClaim = functions.https.onCall(async (data, context) => {
  const callerEmail = context.auth?.token.email;
  const isMasterAdmin = callerEmail === 'admin@yoyocakes.com';
  const hasAdminClaim = context.auth?.token.admin === true;

  if (!context.auth || (!hasAdminClaim && !isMasterAdmin)) {
    throw new functions.https.HttpsError(
      'permission-denied',
      'Only authorized administrators can assign administrative privileges.'
    );
  }

  const { targetUid, isAdmin } = data;
  if (!targetUid) {
    throw new functions.https.HttpsError('invalid-argument', 'targetUid is required.');
  }

  await admin.auth().setCustomUserClaims(targetUid, { admin: Boolean(isAdmin) });

  await db.collection('users').doc(targetUid).set(
    {
      role: isAdmin ? 'admin' : 'customer',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  return { success: true, message: `Admin claim set to ${isAdmin} for ${targetUid}` };
});

// 2. TRUSTED BACKEND OPERATION: CALCULATE SERVER TOTAL & CREATE RAZORPAY ORDER
export const createRazorpayOrder = functions.https.onCall(async (data, context) => {
  const { items, couponCode, currency = 'INR', receipt } = data || {};

  if (!Array.isArray(items) || items.length === 0) {
    throw new functions.https.HttpsError('invalid-argument', 'Order items are required to compute server total.');
  }

  // Secrets must be supplied via environment variables or `firebase functions:config:set` — never hardcoded
  const razorpayKeyId = (process.env.RAZORPAY_KEY_ID || functions.config().razorpay?.key_id || '').trim();
  const razorpayKeySecret = (process.env.RAZORPAY_KEY_SECRET || functions.config().razorpay?.key_secret || '').trim();

  if (!razorpayKeyId || !razorpayKeySecret) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      'Razorpay keys are not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET via environment variables or `firebase functions:config:set razorpay.key_id="..." razorpay.key_secret="..."`.'
    );
  }

  let subtotal = 0;
  const verifiedItems = [];

  for (const item of items) {
    const qty = Number(item?.quantity);
    if (!item?.id || !Number.isInteger(qty) || qty <= 0) {
      throw new functions.https.HttpsError('invalid-argument', 'Each order item requires valid id and positive integer quantity.');
    }
    const canonical = await resolveCanonicalPrice(String(item.id));
    subtotal += canonical.price * qty;
    verifiedItems.push({
      id: String(item.id),
      name: canonical.name,
      category: canonical.category,
      price: canonical.price,
      pricePaise: canonical.price * 100,
      quantity: qty,
    });
  }

  let discount = 0;
  let appliedCouponCode: string | null = null;
  if (typeof couponCode === 'string' && couponCode.trim()) {
    const validation = await resolveAndValidatePromo(couponCode, subtotal);
    if (!validation.valid) {
      throw new functions.https.HttpsError('invalid-argument', validation.message);
    }
    discount = validation.discount;
    appliedCouponCode = validation.code;
  }

  const total = Math.max(0, subtotal - discount);
  const amountPaise = Math.round(total * 100);
  if (amountPaise <= 0) {
    throw new functions.https.HttpsError('invalid-argument', 'Calculated order total must be greater than ₹0.');
  }

  const orderId = receipt || `YOYO-${Date.now().toString(36).toUpperCase()}`;

  try {
    const authHeader = 'Basic ' + Buffer.from(`${razorpayKeyId}:${razorpayKeySecret}`).toString('base64');
    const response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authHeader,
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency,
        receipt: orderId,
        notes: {
          orderId,
          couponCode: appliedCouponCode || '',
        },
      }),
    });

    if (!response.ok) {
      const errBody = await response.text();
      throw new Error(`Razorpay API error: ${errBody}`);
    }

    const rzpOrder = (await response.json()) as { id: string; amount: number; currency: string; status: string };

    await db.collection('paymentIntents').doc(rzpOrder.id).set({
      orderId,
      razorpayOrderId: rzpOrder.id,
      userId: context.auth?.uid || null,
      verifiedPhone: context.auth?.token?.phone_number || null,
      items: verifiedItems,
      subtotal,
      discount,
      total,
      amountPaise,
      couponCode: appliedCouponCode,
      createdAt: new Date().toISOString(),
    });

    return {
      ...rzpOrder,
      orderId,
      razorpayOrderId: rzpOrder.id,
      keyId: razorpayKeyId,
      amountPaise,
      subtotal,
      discount,
      total,
      couponCode: appliedCouponCode,
    };
  } catch (error: any) {
    throw new functions.https.HttpsError('internal', error.message || 'Razorpay order creation failed.');
  }
});

// 3. TRUSTED BACKEND OPERATION: VERIFY PAYMENT SIGNATURE
export const verifyRazorpayPayment = functions.https.onCall(async (data, context) => {
  const { razorpayOrderId, razorpayPaymentId, razorpaySignature, orderId } = data || {};

  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'razorpayOrderId, razorpayPaymentId, and razorpaySignature are required.'
    );
  }

  // Secrets must be supplied via environment variables or `firebase functions:config:set` — never hardcoded
  const razorpayKeySecret = (process.env.RAZORPAY_KEY_SECRET || functions.config().razorpay?.key_secret || '').trim();
  if (!razorpayKeySecret) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      'Razorpay secret key is not configured on the server. Set RAZORPAY_KEY_SECRET via environment variables or `firebase functions:config:set razorpay.key_secret="..."`.'
    );
  }

  const expectedSignature = crypto
    .createHmac('sha256', razorpayKeySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  const providedBuf = Buffer.from(String(razorpaySignature).trim(), 'utf8');
  const isValid = expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf);

  if (!isValid) {
    throw new functions.https.HttpsError('permission-denied', 'Invalid payment signature.');
  }

  const intentSnap = await db.collection('paymentIntents').doc(razorpayOrderId).get();
  const intent = intentSnap.exists ? intentSnap.data() : null;
  const resolvedOrderId = intent?.orderId || orderId;

  const isCallerAdmin =
    context.auth?.token?.admin === true || context.auth?.token?.email === 'admin@yoyocakes.com';
  if (intent?.userId && !isCallerAdmin && context.auth?.uid !== intent.userId) {
    throw new functions.https.HttpsError('permission-denied', 'Cannot verify another customer\'s payment.');
  }

  if (intent && orderId && intent.orderId !== orderId) {
    throw new functions.https.HttpsError('invalid-argument', 'Order ID mismatch for payment.');
  }

  if (resolvedOrderId) {
    await db.collection('orders').doc(resolvedOrderId).set(
      {
        paymentStatus: 'paid',
        orderStatus: 'confirmed',
        razorpayOrderId,
        razorpayPaymentId,
        ...(intent?.verifiedPhone || context.auth?.token?.phone_number
          ? { verifiedPhone: intent?.verifiedPhone || context.auth?.token?.phone_number }
          : {}),
        ...(intent
          ? {
              subtotal: intent.subtotal,
              discount: intent.discount,
              total: intent.total,
              totalPaise: intent.amountPaise,
              couponCode: intent.couponCode || null,
            }
          : {}),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    await db.collection('payments').doc(`pay-${resolvedOrderId}`).set({
      id: `pay-${resolvedOrderId}`,
      orderId: resolvedOrderId,
      userId: context.auth?.uid || intent?.userId || null,
      amount: intent?.total || null,
      amountPaise: intent?.amountPaise || null,
      razorpayOrderId,
      razorpayPaymentId,
      status: 'captured',
      currency: 'INR',
      createdAt: new Date().toISOString(),
    });
  }

  return {
    verified: true,
    orderId: resolvedOrderId,
    subtotal: intent?.subtotal,
    discount: intent?.discount,
    total: intent?.total,
    couponCode: intent?.couponCode || null,
  };
});

// 4. TRUSTED BACKEND OPERATION: SERVER-SIDE COUPON VALIDATION
export const validateCoupon = functions.https.onCall(async (data, _context) => {
  const { code, orderAmount } = data || {};
  if (!code) {
    throw new functions.https.HttpsError('invalid-argument', 'Coupon code is required.');
  }

  return resolveAndValidatePromo(String(code), Number(orderAmount) || 0);
});

// 5. FIRESTORE TRIGGER: AUDIT ORDER STATUS CHANGES
export const onOrderStatusChanged = functions.firestore
  .document('orders/{orderId}')
  .onUpdate(async (change, context) => {
    const beforeData = change.before.data();
    const afterData = change.after.data();

    if (beforeData.orderStatus !== afterData.orderStatus) {
      const orderId = context.params.orderId;
      const historyId = `hist-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
      await db.collection('orderStatusHistory').doc(historyId).set({
        id: historyId,
        orderId,
        userId: afterData.userId || null,
        status: afterData.orderStatus,
        previousStatus: beforeData.orderStatus,
        notes: `Status transitioned from ${beforeData.orderStatus} to ${afterData.orderStatus}`,
        updatedBy: 'system-trigger',
        timestamp: new Date().toISOString(),
      });
    }
  });

// 6. TRUSTED BACKEND OPERATION: VERIFIED RAZORPAY WEBHOOK ENDPOINT
export const razorpayWebhook = functions.https.onRequest(async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).send('Method Not Allowed');
    return;
  }

  // Secrets must be supplied via environment variables or `firebase functions:config:set` — never hardcoded
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || functions.config().razorpay?.webhook_secret || '').trim();
  const signature = req.headers['x-razorpay-signature'] as string;

  if (!webhookSecret) {
    res.status(503).send('Webhook secret is not configured on the server.');
    return;
  }
  if (!signature) {
    res.status(400).send('Webhook signature header missing');
    return;
  }

  const expectedSignature = crypto
    .createHmac('sha256', webhookSecret)
    .update(JSON.stringify(req.body))
    .digest('hex');

  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  const providedBuf = Buffer.from(signature, 'utf8');
  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    console.warn('Invalid Razorpay webhook signature');
    res.status(400).send('Invalid signature');
    return;
  }

  const event = req.body.event;
  const payload = req.body.payload;

  console.log(`Received Razorpay webhook event: ${event}`);

  if (event === 'payment.captured' || event === 'order.paid') {
    const payment = payload.payment?.entity;
    const orderId = payment?.notes?.orderId || payment?.order_id;

    if (orderId) {
      const orderRef = db.collection('orders').doc(orderId);
      await orderRef.set(
        {
          paymentStatus: 'paid',
          orderStatus: 'confirmed',
          razorpayPaymentId: payment.id,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      await db.collection('payments').doc(`pay-${payment.id}`).set({
        id: `pay-${payment.id}`,
        orderId,
        amount: payment.amount ? payment.amount / 100 : 0,
        amountPaise: payment.amount,
        currency: payment.currency || 'INR',
        razorpayPaymentId: payment.id,
        razorpayOrderId: payment.order_id,
        status: 'captured',
        method: payment.method,
        createdAt: new Date().toISOString(),
      });
    }
  } else if (event === 'payment.failed') {
    const payment = payload.payment?.entity;
    const orderId = payment?.notes?.orderId || payment?.order_id;
    if (orderId) {
      await db.collection('orders').doc(orderId).set(
        {
          paymentStatus: 'failed',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    }
  }

  res.status(200).json({ status: 'ok', received: true });
});
