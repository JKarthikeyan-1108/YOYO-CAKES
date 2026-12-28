import { Router, Response } from 'express';
import { z } from 'zod';
import { db } from '../firebaseAdmin';
import { checkDeliveryServiceability } from '../services/serviceability';
import { verifyAuth, optionalAuth, AuthenticatedRequest } from '../middleware/auth';
import { findCanonicalProduct } from '../data/catalog';
import { SHOP_NAME, SHOP_ADDRESS } from '../config/addresses';
import {
  PROMO_OFFERS,
  evaluatePromoOffer,
  type PromoOffer,
  type PromoValidationResult,
} from '../config/offers';
import {
  createRazorpayOrderOnGateway,
  fetchRazorpayOrderFromGateway,
  getRazorpayCredentials,
  RazorpayConfigError,
  RazorpayGatewayError,
  verifyRazorpaySignature,
} from '../services/razorpayService';

const router = Router();

const ItemSchema = z.object({
  id: z.string().min(1),
  quantity: z.number().int().positive(),
  customMessage: z.string().max(120).optional(),
  cakeMessages: z.array(z.string().max(30)).optional(),
  includeCandles: z.boolean().optional(),
});

const AddressSnapshotSchema = z.object({
  recipientName: z.string().min(2),
  phone: z.string().min(10).max(15),
  addressLine1: z.string().min(3),
  addressLine2: z.string().optional().default(''),
  locality: z.string().min(2),
  city: z.string().min(2),
  state: z.string().min(2),
  postalCode: z.string().min(4).max(10),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  deliveryInstructions: z.string().optional().default(''),
});

const OrderValidationSchema = z.object({
  items: z.array(ItemSchema).min(1),
  fulfillment: z.enum(['delivery', 'pickup']).default('pickup'),
  deliveryAddress: AddressSnapshotSchema.optional(),
  couponCode: z.string().optional(),
  paymentMethod: z.string().optional().default('Razorpay Online'),
  customer: z
    .object({
      name: z.string().optional(),
      email: z.string().optional(),
      phone: z.string().optional(),
      instructions: z.string().optional(),
    })
    .optional(),
  pickupLocation: z
    .object({
      name: z.string(),
      address: z.string(),
      phone: z.string().optional(),
      instructions: z.string().optional(),
    })
    .optional(),
  pickupDate: z.string().optional(),
  pickupSlot: z.string().optional(),
});

const CouponCheckSchema = z.object({
  couponCode: z.string().min(1),
  items: z.array(ItemSchema).optional(),
  subtotal: z.number().nonnegative().optional(),
});

const VerifyPaymentSchema = z.object({
  orderId: z.string().min(1),
  razorpayOrderId: z.string().min(1),
  razorpayPaymentId: z.string().min(1),
  razorpaySignature: z.string().min(1),
  items: z.array(ItemSchema).optional(),
  couponCode: z.string().optional(),
});

export class OrderPricingError extends Error {
  status: number;
  code: string;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = 'OrderPricingError';
    this.code = code;
    this.status = status;
  }
}

interface PendingRazorpayIntent {
  orderId: string;
  razorpayOrderId: string;
  userId?: string;
  verifiedPhone?: string;
  items: Array<{
    id: string;
    name: string;
    category: string;
    price: number;
    pricePaise: number;
    quantity: number;
    customMessage: string;
    cakeMessages?: string[];
    includeCandles: boolean;
  }>;
  subtotal: number;
  deliveryFee: number;
  discount: number;
  total: number;
  amountPaise: number;
  couponCode?: string;
  fulfillment: 'delivery' | 'pickup';
  customer?: {
    name?: string;
    email?: string;
    phone?: string;
    instructions?: string;
  };
  pickupLocation?: {
    name: string;
    address: string;
    phone?: string;
    instructions?: string;
  };
  pickupDate?: string;
  pickupSlot?: string;
  createdAt: string;
}

const pendingPaymentIntents = new Map<string, PendingRazorpayIntent>();
const createdOrdersFallbackStore = new Map<string, any>();

/**
 * Checks whether an authenticated caller owns an order (via Firebase UID or verified phone number) or is an admin.
 */
export function canAccessOrder(
  orderData: { userId?: string | null; verifiedPhone?: string | null },
  user?: AuthenticatedRequest['user']
): boolean {
  if (!user) return false;
  if (user.admin || user.email === 'admin@yoyocakes.com') return true;
  if (orderData.userId && orderData.userId === user.uid) return true;
  if (user.phone_number && orderData.verifiedPhone && orderData.verifiedPhone === user.phone_number) {
    return true;
  }
  return false;
}

/**
 * Resolves canonical product price from Firestore first, then canonical server catalog.
 * Never trusts unit prices or totals sent by the browser.
 */
async function resolveCanonicalProduct(productId: string): Promise<{ price: number; name: string; category: string }> {
  const catalogMatch = findCanonicalProduct(productId);
  try {
    const docSnap = await db.collection('products').doc(productId).get();
    if (docSnap.exists) {
      const data = docSnap.data();
      if (typeof data?.price === 'number' && data.price > 0) {
        return {
          price: data.price,
          name: data.name || catalogMatch?.name || 'Cake Item',
          category: data.category || catalogMatch?.category || 'Cakes',
        };
      }
    }
  } catch (err) {
    console.warn(`[Orders Route] Firestore product lookup skipped for ${productId}:`, err);
  }

  if (catalogMatch) {
    return {
      price: catalogMatch.price,
      name: catalogMatch.name,
      category: catalogMatch.category,
    };
  }

  throw new OrderPricingError('UnknownProduct', `Product "${productId}" does not exist in catalog.`, 400);
}

/**
 * Looks up promo rule in Firestore coupons collection (without filtering out inactive coupons)
 * merged with centralized config rules, then validates date window (Asia/Kolkata), active flag,
 * minimum order amount, and max discount cap.
 */
export async function resolveAndValidateServerCoupon(
  couponCode: string,
  subtotal: number,
  now: Date = new Date()
): Promise<PromoValidationResult> {
  const normalized = couponCode.trim().toUpperCase();
  if (/[\s,;+]/.test(normalized)) {
    return evaluatePromoOffer(undefined, subtotal, now, normalized);
  }

  const configMatch = PROMO_OFFERS.find((o) => o.code.toUpperCase() === normalized);
  let resolvedOffer: PromoOffer | undefined = configMatch;

  try {
    const couponSnap = await db.collection('coupons').where('code', '==', normalized).limit(1).get();
    if (!couponSnap.empty) {
      const cData = couponSnap.docs[0].data() as Partial<PromoOffer>;
      resolvedOffer = {
        code: (cData.code || normalized).toUpperCase(),
        label: cData.label || configMatch?.label || normalized,
        discountPercentage: cData.discountPercentage ?? configMatch?.discountPercentage ?? 0,
        maxDiscount: cData.maxDiscount !== undefined ? cData.maxDiscount : (configMatch?.maxDiscount ?? null),
        minOrderAmount: cData.minOrderAmount ?? configMatch?.minOrderAmount ?? 0,
        startDate: cData.startDate || configMatch?.startDate || '2025-01-01',
        endDate: cData.endDate || configMatch?.endDate || '2099-12-31',
        active: typeof cData.active === 'boolean' ? cData.active : (configMatch?.active ?? false),
      };
    }
  } catch (err) {
    console.warn(`[Orders Route] Firestore coupon lookup skipped for ${normalized}:`, err);
  }

  return evaluatePromoOffer(resolvedOffer, subtotal, now, normalized);
}

/**
 * Calculates authoritative subtotal, delivery fee, promo discount, and final total strictly on server.
 */
export async function computeAuthoritativePricing(
  input: z.infer<typeof OrderValidationSchema>,
  now: Date = new Date()
) {
  let subtotal = 0;
  const verifiedItems = [];

  for (const item of input.items) {
    const canonical = await resolveCanonicalProduct(item.id);
    subtotal += canonical.price * item.quantity;
    verifiedItems.push({
      id: item.id,
      name: canonical.name,
      category: canonical.category,
      price: canonical.price,
      pricePaise: canonical.price * 100,
      quantity: item.quantity,
      customMessage: item.customMessage || '',
      ...(item.cakeMessages ? { cakeMessages: item.cakeMessages.map((m) => m.slice(0, 30)) } : {}),
      includeCandles: Boolean(item.includeCandles),
    });
  }

  let deliveryFee = 0;
  let distanceKm = 0;
  let estimatedMinutes = 30;

  if (input.fulfillment === 'delivery') {
    if (!input.deliveryAddress) {
      throw new OrderPricingError(
        'MissingDeliveryAddress',
        'Delivery address and GPS coordinates are required for doorstep delivery.',
        400
      );
    }

    const serviceResult = await checkDeliveryServiceability(
      input.deliveryAddress.latitude,
      input.deliveryAddress.longitude,
      subtotal,
      'delivery',
      undefined,
      input.deliveryAddress.postalCode
    );

    if (!serviceResult.serviceable) {
      throw new OrderPricingError(
        'UnserviceableLocation',
        serviceResult.reason || 'Selected address is outside the delivery area.',
        400
      );
    }

    deliveryFee = serviceResult.deliveryFee;
    distanceKm = serviceResult.distanceKm;
    estimatedMinutes = serviceResult.estimatedMinutes;
  }

  let discount = 0;
  let couponDetails: PromoValidationResult | null = null;

  if (input.couponCode && input.couponCode.trim()) {
    const validation = await resolveAndValidateServerCoupon(input.couponCode, subtotal, now);
    if (!validation.valid) {
      throw new OrderPricingError(
        'InvalidCoupon',
        validation.message,
        400
      );
    }
    discount = validation.discount;
    couponDetails = validation;
  }

  const total = Math.max(0, subtotal + deliveryFee - discount);
  const amountPaise = Math.round(total * 100);

  return {
    verifiedItems,
    subtotal,
    subtotalPaise: Math.round(subtotal * 100),
    deliveryFee,
    deliveryFeePaise: Math.round(deliveryFee * 100),
    discount,
    discountPaise: Math.round(discount * 100),
    total,
    amountPaise,
    distanceKm,
    estimatedMinutes,
    coupon: couponDetails
      ? {
          code: couponDetails.code,
          label: couponDetails.label,
          discountPercentage: couponDetails.discountPercentage,
          discount: couponDetails.discount,
          message: couponDetails.message,
        }
      : null,
  };
}

/**
 * POST /api/orders/validate-coupon
 * Validates a promo code against authoritative items/subtotal and IST schedule.
 */
router.post('/validate-coupon', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = CouponCheckSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        valid: false,
        discount: 0,
        message: 'Promo code is required.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    let subtotal = parsed.data.subtotal || 0;
    if (parsed.data.items && parsed.data.items.length > 0) {
      subtotal = 0;
      for (const item of parsed.data.items) {
        const canonical = await resolveCanonicalProduct(item.id);
        subtotal += canonical.price * item.quantity;
      }
    }

    const result = await resolveAndValidateServerCoupon(parsed.data.couponCode, subtotal);
    res.json({
      ...result,
      subtotal,
      total: Math.max(0, subtotal - result.discount),
    });
  } catch (error: any) {
    if (error instanceof OrderPricingError) {
      res.status(error.status).json({ valid: false, error: error.code, message: error.message });
      return;
    }
    res.status(500).json({ error: 'InternalServerError', message: error.message });
  }
});

/**
 * POST /api/orders/recalculate-and-verify
 * Recalculates order subtotal, fulfillment fee, and coupon discount without trusting browser totals.
 */
router.post('/recalculate-and-verify', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = OrderValidationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'ValidationError',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const calculated = await computeAuthoritativePricing(parsed.data);

    res.json({
      verified: true,
      subtotal: calculated.subtotal,
      subtotalPaise: calculated.subtotalPaise,
      deliveryFee: calculated.deliveryFee,
      deliveryFeePaise: calculated.deliveryFeePaise,
      discount: calculated.discount,
      discountPaise: calculated.discountPaise,
      total: calculated.total,
      amountPaise: calculated.amountPaise,
      distanceKm: calculated.distanceKm,
      estimatedMinutes: calculated.estimatedMinutes,
      items: calculated.verifiedItems,
      coupon: calculated.coupon,
      fulfillment: parsed.data.fulfillment,
    });
  } catch (error: any) {
    if (error instanceof OrderPricingError) {
      res.status(error.status).json({ verified: false, error: error.code, message: error.message });
      return;
    }
    console.error('[Orders Route] Error recalculating order:', error);
    res.status(500).json({ error: 'InternalServerError', message: error.message });
  }
});

/**
 * POST /api/orders/create-razorpay-order
 * Calculates prices & discounts on the server and creates the Razorpay order there.
 * Browser-supplied prices/totals/discounts are completely ignored.
 */
router.post('/create-razorpay-order', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = OrderValidationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'ValidationError',
        message: 'Invalid order items or checkout fields.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const calculated = await computeAuthoritativePricing(parsed.data);
    if (calculated.amountPaise <= 0) {
      res.status(400).json({
        error: 'InvalidOrderAmount',
        message: 'Order payable total must be greater than ₹0 for online payment.',
      });
      return;
    }

    const orderId = `YOYO-${Date.now().toString(36).toUpperCase()}`;
    const { keyId } = getRazorpayCredentials();

    const rzpOrder = await createRazorpayOrderOnGateway({
      amountPaise: calculated.amountPaise,
      currency: 'INR',
      receipt: orderId,
      notes: {
        orderId,
        couponCode: calculated.coupon?.code || '',
        fulfillment: parsed.data.fulfillment,
      },
    });

    const intentRecord: PendingRazorpayIntent = {
      orderId,
      razorpayOrderId: rzpOrder.id,
      ...(req.user?.uid ? { userId: req.user.uid } : {}),
      ...(req.user?.phone_number ? { verifiedPhone: req.user.phone_number } : {}),
      items: calculated.verifiedItems,
      subtotal: calculated.subtotal,
      deliveryFee: calculated.deliveryFee,
      discount: calculated.discount,
      total: calculated.total,
      amountPaise: calculated.amountPaise,
      ...(calculated.coupon?.code ? { couponCode: calculated.coupon.code } : {}),
      fulfillment: parsed.data.fulfillment,
      ...(parsed.data.customer ? { customer: parsed.data.customer } : {}),
      ...(parsed.data.pickupLocation ? { pickupLocation: parsed.data.pickupLocation } : {}),
      ...(parsed.data.pickupDate ? { pickupDate: parsed.data.pickupDate } : {}),
      ...(parsed.data.pickupSlot ? { pickupSlot: parsed.data.pickupSlot } : {}),
      createdAt: new Date().toISOString(),
    };

    pendingPaymentIntents.set(rzpOrder.id, intentRecord);

    // Best-effort Firestore intent persistence (works alongside in-memory map)
    try {
      await db.collection('paymentIntents').doc(rzpOrder.id).set(intentRecord);
    } catch (fsErr) {
      console.warn('[Orders Route] Skipping Firestore paymentIntent persistence:', fsErr);
    }

    res.json({
      success: true,
      orderId,
      razorpayOrderId: rzpOrder.id,
      keyId,
      amount: calculated.amountPaise,
      amountPaise: calculated.amountPaise,
      currency: rzpOrder.currency || 'INR',
      subtotal: calculated.subtotal,
      subtotalPaise: calculated.subtotalPaise,
      deliveryFee: calculated.deliveryFee,
      discount: calculated.discount,
      discountPaise: calculated.discountPaise,
      total: calculated.total,
      couponCode: calculated.coupon?.code || null,
      coupon: calculated.coupon,
      items: calculated.verifiedItems,
    });
  } catch (error: any) {
    if (error instanceof OrderPricingError) {
      res.status(error.status).json({ error: error.code, message: error.message });
      return;
    }
    if (error instanceof RazorpayConfigError) {
      res.status(503).json({ error: 'RazorpayNotConfigured', message: error.message });
      return;
    }
    if (error instanceof RazorpayGatewayError) {
      console.error('[Orders Route] Razorpay gateway failure:', error.message);
      res.status(error.statusCode).json({
        error: 'PaymentGatewayUnavailable',
        message: 'Razorpay payment gateway is temporarily unavailable. Please retry or choose Pay at Kitchen Counter.',
      });
      return;
    }
    console.error('[Orders Route] Razorpay order creation error:', error);
    res.status(500).json({ error: 'InternalServerError', message: error.message });
  }
});

/**
 * POST /api/orders/verify-razorpay-payment
 * Cryptographically verifies HMAC-SHA256 Razorpay signature and validates paid amount
 * against server-calculated intent before confirming payment.
 */
router.post('/verify-razorpay-payment', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = VerifyPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        verified: false,
        error: 'ValidationError',
        message: 'orderId, razorpayOrderId, razorpayPaymentId, and razorpaySignature are required.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature, items, couponCode } = parsed.data;

    // Step 1: Ensure secret is configured & cryptographically verify HMAC-SHA256 signature
    getRazorpayCredentials();
    const isSignatureValid = verifyRazorpaySignature(
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature
    );

    if (!isSignatureValid) {
      res.status(400).json({
        verified: false,
        error: 'InvalidSignature',
        message: 'Payment signature verification failed.',
      });
      return;
    }

    // Step 2: Load server-authoritative expected order amount (never trust client totals)
    let intent: PendingRazorpayIntent | undefined = pendingPaymentIntents.get(razorpayOrderId);

    if (!intent) {
      try {
        const fsDoc = await db.collection('paymentIntents').doc(razorpayOrderId).get();
        if (fsDoc.exists) {
          intent = fsDoc.data() as PendingRazorpayIntent;
        }
      } catch (fsErr) {
        console.warn('[Orders Route] Payment intent Firestore lookup skipped:', fsErr);
      }
    }

    // Cross-check against Razorpay gateway order amount when intent isn't in memory
    if (intent) {
      try {
        const remoteOrder = await fetchRazorpayOrderFromGateway(razorpayOrderId);
        if (remoteOrder.amount !== intent.amountPaise) {
          res.status(400).json({
            verified: false,
            error: 'AmountMismatch',
            message: 'Gateway payment amount does not match server-calculated order total.',
          });
          return;
        }
      } catch (gatewayErr) {
        console.warn('[Orders Route] Gateway cross-check skipped:', gatewayErr);
      }
    } else if (items && items.length > 0) {
      const recalculated = await computeAuthoritativePricing({
        items,
        fulfillment: 'pickup',
        couponCode,
        paymentMethod: 'Razorpay',
      });
      const remoteOrder = await fetchRazorpayOrderFromGateway(razorpayOrderId);
      if (remoteOrder.amount !== recalculated.amountPaise) {
        res.status(400).json({
          verified: false,
          error: 'AmountMismatch',
          message: 'Paid amount does not match recalculated server total.',
        });
        return;
      }
      intent = {
        orderId,
        razorpayOrderId,
        userId: req.user?.uid,
        items: recalculated.verifiedItems,
        subtotal: recalculated.subtotal,
        deliveryFee: recalculated.deliveryFee,
        discount: recalculated.discount,
        total: recalculated.total,
        amountPaise: recalculated.amountPaise,
        couponCode: recalculated.coupon?.code,
        fulfillment: 'pickup',
        createdAt: new Date().toISOString(),
      };
    } else {
      res.status(400).json({
        verified: false,
        error: 'UnknownPaymentOrder',
        message: 'No matching server payment order found for verification.',
      });
      return;
    }

    if (intent.userId && !canAccessOrder(intent, req.user)) {
      res.status(req.user ? 403 : 401).json({
        verified: false,
        error: req.user ? 'Forbidden' : 'Unauthorized',
        message: 'You do not have permission to verify another customer\'s payment.',
      });
      return;
    }

    if (intent.orderId !== orderId) {
      res.status(400).json({
        verified: false,
        error: 'OrderMismatch',
        message: 'Order reference does not match server payment order.',
      });
      return;
    }

    // Best-effort update in Firestore
    const nowIso = new Date().toISOString();
    const persistedOrder = {
      id: orderId,
      orderNumber: orderId,
      userId: intent.userId || req.user?.uid || null,
      verifiedPhone: intent.verifiedPhone || req.user?.phone_number || null,
      items: intent.items,
      subtotal: intent.subtotal,
      subtotalPaise: intent.subtotal * 100,
      deliveryFee: intent.deliveryFee,
      deliveryFeePaise: intent.deliveryFee * 100,
      discount: intent.discount,
      discountPaise: intent.discount * 100,
      total: intent.total,
      totalPaise: intent.amountPaise,
      couponCode: intent.couponCode || null,
      fulfillment: intent.fulfillment,
      ...(intent.pickupDate ? { scheduledDate: intent.pickupDate } : {}),
      ...(intent.pickupSlot ? { deliverySlot: intent.pickupSlot } : {}),
      orderStatus: 'confirmed',
      paymentStatus: 'paid',
      paymentMethod: 'Razorpay',
      razorpayOrderId,
      razorpayPaymentId,
      updatedAt: nowIso,
    };
    createdOrdersFallbackStore.set(orderId, persistedOrder);

    try {
      await db.collection('orders').doc(orderId).set(persistedOrder, { merge: true });

      await db.collection('payments').doc(`pay-${orderId}`).set({
        id: `pay-${orderId}`,
        orderId,
        userId: intent.userId || req.user?.uid || null,
        amount: intent.total,
        amountPaise: intent.amountPaise,
        currency: 'INR',
        razorpayOrderId,
        razorpayPaymentId,
        status: 'captured',
        createdAt: nowIso,
      });
    } catch (fsErr) {
      console.warn('[Orders Route] Firestore confirmation persistence skipped:', fsErr);
    }

    pendingPaymentIntents.delete(razorpayOrderId);

    res.json({
      verified: true,
      orderId,
      razorpayOrderId,
      razorpayPaymentId,
      subtotal: intent.subtotal,
      deliveryFee: intent.deliveryFee,
      discount: intent.discount,
      total: intent.total,
      amountPaise: intent.amountPaise,
      couponCode: intent.couponCode || null,
      items: intent.items,
    });
  } catch (error: any) {
    if (error instanceof OrderPricingError) {
      res.status(error.status).json({ verified: false, error: error.code, message: error.message });
      return;
    }
    if (error instanceof RazorpayConfigError) {
      res.status(503).json({ verified: false, error: 'RazorpayNotConfigured', message: error.message });
      return;
    }
    if (error instanceof RazorpayGatewayError) {
      console.error('[Orders Route] Razorpay verification gateway failure:', error.message);
      res.status(error.statusCode).json({
        verified: false,
        error: 'PaymentGatewayUnavailable',
        message: 'Could not reach Razorpay gateway to confirm order amount. Please retry shortly.',
      });
      return;
    }
    console.error('[Orders Route] Error verifying Razorpay payment:', error);
    res.status(500).json({ verified: false, error: 'InternalServerError', message: error.message });
  }
});

/**
 * POST /api/orders/create
 * Secure order creation: executes verified calculations, attaches server-authenticated userId,
 * and records immutable snapshot in Firestore.
 */
router.post('/create', verifyAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.uid;
    const userEmail = req.user?.email || '';
    const userName = req.user?.name || '';
    const verifiedPhone = req.user?.phone_number || '';

    if (!userId) {
      res.status(401).json({ error: 'Unauthorized', message: 'User must be authenticated.' });
      return;
    }

    if (!verifiedPhone && !req.user?.admin && req.user?.email !== 'admin@yoyocakes.com') {
      res.status(403).json({
        error: 'PhoneVerificationRequired',
        message: 'Verify your phone number with Firebase OTP before placing an order.',
      });
      return;
    }

    const parsed = OrderValidationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'ValidationError',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { fulfillment, deliveryAddress, paymentMethod } = parsed.data;
    const calculated = await computeAuthoritativePricing(parsed.data);

    const orderId = `YOYO-${Math.floor(10000 + Math.random() * 90000)}`;

    const orderData: any = {
      id: orderId,
      orderNumber: orderId,
      userId,
      verifiedPhone: verifiedPhone || null,
      customer: {
        name: deliveryAddress?.recipientName || parsed.data.customer?.name || userName || 'Customer',
        email: parsed.data.customer?.email || userEmail,
        phone: deliveryAddress?.phone || parsed.data.customer?.phone || verifiedPhone || '',
        address: deliveryAddress
          ? `${deliveryAddress.addressLine1}${deliveryAddress.addressLine2 ? ', ' + deliveryAddress.addressLine2 : ''}`
          : undefined,
        city: deliveryAddress?.city,
        pincode: deliveryAddress?.postalCode,
        instructions: deliveryAddress?.deliveryInstructions || parsed.data.customer?.instructions,
      },
      items: calculated.verifiedItems,
      subtotal: calculated.subtotal,
      subtotalPaise: calculated.subtotalPaise,
      deliveryFee: calculated.deliveryFee,
      deliveryFeePaise: calculated.deliveryFeePaise,
      discount: calculated.discount,
      discountPaise: calculated.discountPaise,
      total: calculated.total,
      totalPaise: calculated.amountPaise,
      couponCode: calculated.coupon?.code || null,
      fulfillment,
      ...(parsed.data.pickupDate ? { scheduledDate: parsed.data.pickupDate } : {}),
      ...(parsed.data.pickupSlot ? { deliverySlot: parsed.data.pickupSlot } : {}),
      distanceKm: fulfillment === 'delivery' ? calculated.distanceKm : 0,
      orderStatus: 'placed',
      paymentStatus: 'pending',
      paymentMethod,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (fulfillment === 'delivery' && deliveryAddress) {
      orderData.deliveryAddressSnapshot = {
        recipientName: deliveryAddress.recipientName,
        phone: deliveryAddress.phone,
        addressLine1: deliveryAddress.addressLine1,
        addressLine2: deliveryAddress.addressLine2 || '',
        locality: deliveryAddress.locality,
        city: deliveryAddress.city,
        state: deliveryAddress.state,
        postalCode: deliveryAddress.postalCode,
        latitude: deliveryAddress.latitude,
        longitude: deliveryAddress.longitude,
        deliveryInstructions: deliveryAddress.deliveryInstructions || '',
        capturedAt: new Date().toISOString(),
      };
    } else {
      orderData.pickupLocation = parsed.data.pickupLocation || {
        name: SHOP_NAME,
        address: SHOP_ADDRESS,
        phone: '+91 84288 55444',
      };
    }

    createdOrdersFallbackStore.set(orderId, orderData);
    try {
      await db.collection('orders').doc(orderId).set(orderData);
    } catch (fsErr) {
      console.warn('[Orders Route] Firestore order persistence skipped:', fsErr);
    }

    res.json({
      success: true,
      orderId,
      order: orderData,
      total: calculated.total,
      amountPaise: calculated.amountPaise,
    });
  } catch (error: any) {
    if (error instanceof OrderPricingError) {
      res.status(error.status).json({ error: error.code, message: error.message });
      return;
    }
    console.error('[Orders Route] Error creating verified order:', error);
    res.status(500).json({ error: 'InternalServerError', message: error.message });
  }
});

/**
 * GET /api/orders
 * Returns ONLY the authenticated customer's own orders (or all orders for admin).
 */
router.get('/', verifyAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const isAdmin = Boolean(user.admin || user.email === 'admin@yoyocakes.com');
    const resultsMap = new Map<string, any>();

    try {
      if (isAdmin) {
        const snap = await db.collection('orders').orderBy('createdAt', 'desc').get();
        snap.docs.forEach((d) => resultsMap.set(d.id, d.data()));
      } else {
        const byUidSnap = await db.collection('orders').where('userId', '==', user.uid).get();
        byUidSnap.docs.forEach((d) => resultsMap.set(d.id, d.data()));

        if (user.phone_number) {
          const byPhoneSnap = await db
            .collection('orders')
            .where('verifiedPhone', '==', user.phone_number)
            .get();
          byPhoneSnap.docs.forEach((d) => resultsMap.set(d.id, d.data()));
        }
      }
    } catch (fsErr) {
      console.warn('[Orders Route] Firestore list orders skipped:', fsErr);
    }

    for (const [id, ord] of createdOrdersFallbackStore.entries()) {
      if (canAccessOrder(ord, user) && !resultsMap.has(id)) {
        resultsMap.set(id, ord);
      }
    }

    const orders = Array.from(resultsMap.values()).filter((ord) => canAccessOrder(ord, user));
    res.json({ orders });
  } catch (error: any) {
    res.status(500).json({ error: 'InternalServerError', message: error.message });
  }
});

/**
 * GET /api/orders/:orderId
 * Strict single-order read: rejects any customer attempting to read another customer's order with 403 Forbidden.
 */
router.get('/:orderId', verifyAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orderId = String(req.params.orderId || '').trim();
    if (!orderId) {
      res.status(400).json({ error: 'ValidationError', message: 'Order ID is required.' });
      return;
    }

    let orderData: any = null;
    try {
      const snap = await db.collection('orders').doc(orderId).get();
      if (snap.exists) {
        orderData = snap.data();
      }
    } catch (fsErr) {
      console.warn(`[Orders Route] Firestore read skipped for ${orderId}:`, fsErr);
    }

    if (!orderData && createdOrdersFallbackStore.has(orderId)) {
      orderData = createdOrdersFallbackStore.get(orderId);
    }

    if (!orderData) {
      res.status(404).json({ error: 'NotFound', message: 'Order not found.' });
      return;
    }

    if (!canAccessOrder(orderData, req.user)) {
      res.status(403).json({
        error: 'Forbidden',
        message: 'You do not have permission to read another customer\'s order.',
      });
      return;
    }

    res.json({ order: orderData });
  } catch (error: any) {
    res.status(500).json({ error: 'InternalServerError', message: error.message });
  }
});

export default router;
