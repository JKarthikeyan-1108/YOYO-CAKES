import { app, auth, isFirebaseConfigured } from '@/firebase';
import {
  PROMO_OFFERS,
  validatePromoCode,
  type PromoValidationResult,
} from '@/config/offers';
import type { CartItem } from '@/stores/cartStore';
import { getItemCakeMessages } from '@/stores/cartStore';

const configuredApiBase = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  ''
)
  .trim()
  .replace(/\/$/, '');

const isNativeCapacitorRuntime =
  typeof window !== 'undefined' &&
  (window.location.protocol === 'capacitor:' || window.location.protocol === 'file:');

const ORDERS_API_BASE =
  configuredApiBase || (isNativeCapacitorRuntime ? 'https://yoyo-cakes-api.onrender.com' : '');

export interface ServerOrderCalculation {
  verified: boolean;
  subtotal: number;
  subtotalPaise: number;
  deliveryFee: number;
  discount: number;
  total: number;
  amountPaise: number;
  couponCode: string | null;
}

export interface ServerRazorpayOrderResponse {
  orderId: string;
  razorpayOrderId: string;
  keyId?: string;
  amountPaise: number;
  currency: string;
  subtotal: number;
  deliveryFee: number;
  discount: number;
  total: number;
  couponCode: string | null;
}

export interface ServerPaymentVerificationResponse {
  verified: boolean;
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  subtotal?: number;
  discount?: number;
  total?: number;
  couponCode?: string | null;
}

function isTransientNetworkOrAbortError(err: any): boolean {
  const name = String(err?.name || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  return (
    name === 'aborterror' ||
    name === 'typeerror' ||
    msg.includes('fetch') ||
    msg.includes('network') ||
    msg.includes('abort') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('failed to execute')
  );
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function getOptionalAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  try {
    const currentUser = auth?.currentUser;
    if (currentUser && typeof currentUser.getIdToken === 'function') {
      const token = await currentUser.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch {
    // Proceed cleanly if running with fallback auth session
  }
  return headers;
}

function serializeItems(items: CartItem[]) {
  return items.map((item) => ({
    id: item.product.id,
    quantity: item.quantity,
    customMessage: item.customMessage || undefined,
    cakeMessages: getItemCakeMessages(item),
    includeCandles: Boolean(item.includeCandles),
  }));
}

/**
 * Recalculates cart subtotal, promo discount, and total with the backend server
 * prior to saving a pickup counter order. Falls back cleanly to canonical local pricing
 * if the backend API is offline or hibernating.
 */
export async function recalculateOrderBeforeConfirmation(params: {
  items: CartItem[];
  couponCode?: string | null;
  now?: Date;
}): Promise<ServerOrderCalculation> {
  const headers = await getOptionalAuthHeaders();

  try {
    const response = await fetchWithTimeout(
      `${ORDERS_API_BASE}/api/orders/recalculate-and-verify`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          items: serializeItems(params.items),
          fulfillment: 'pickup',
          couponCode: params.couponCode || undefined,
        }),
      },
      5000
    );

    const data = await response.json().catch(() => ({}));
    if (response.status >= 400 && response.status < 500 && response.status !== 404) {
      throw new Error(data?.message || 'Order validation failed on server.');
    }

    if (response.ok && typeof data?.total === 'number') {
      return {
        verified: true,
        subtotal: data.subtotal,
        subtotalPaise: data.subtotalPaise,
        deliveryFee: data.deliveryFee || 0,
        discount: data.discount || 0,
        total: data.total,
        amountPaise: data.amountPaise,
        couponCode: data.coupon?.code || null,
      };
    }
  } catch (err: any) {
    // Propagate explicit business/coupon/product validation errors
    if (
      err?.message &&
      (err.message.includes('Promo code') ||
        err.message.includes('Minimum order') ||
        err.message.includes('Product') ||
        err.message.includes('Only one promo'))
    ) {
      throw err;
    }
    console.warn(
      '[OrderPricingService] Express server unreachable for counter order check, verifying with canonical local config.'
    );
  }

  // Canonical local verification when server API is unreachable for Pay-at-Counter pickup orders
  const subtotal = params.items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  let discount = 0;
  let validCode: string | null = null;

  if (params.couponCode) {
    const check: PromoValidationResult = validatePromoCode(
      params.couponCode,
      subtotal,
      PROMO_OFFERS,
      params.now
    );
    if (!check.valid) {
      throw new Error(check.message);
    }
    discount = check.discount;
    validCode = check.code;
  }

  const total = Math.max(0, subtotal - discount);
  return {
    verified: false,
    subtotal,
    subtotalPaise: Math.round(subtotal * 100),
    deliveryFee: 0,
    discount,
    total,
    amountPaise: Math.round(total * 100),
    couponCode: validCode,
  };
}

/**
 * Creates a server-priced Razorpay order via Express backend (primary)
 * or Firebase Cloud Functions (secondary). Never sends or trusts browser totals.
 */
export async function createVerifiedRazorpayOrderOnServer(params: {
  items: CartItem[];
  couponCode?: string | null;
  customer: {
    name: string;
    email: string;
    phone: string;
    instructions?: string;
  };
  pickupLocation: {
    name: string;
    address: string;
    phone?: string;
    instructions?: string;
  };
  pickupDate?: string;
  pickupSlot?: string;
}): Promise<ServerRazorpayOrderResponse> {
  const headers = await getOptionalAuthHeaders();
  let serverConfigErrorMsg = '';

  try {
    const response = await fetchWithTimeout(
      `${ORDERS_API_BASE}/api/orders/create-razorpay-order`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          items: serializeItems(params.items),
          fulfillment: 'pickup',
          couponCode: params.couponCode || undefined,
          customer: params.customer,
          pickupLocation: params.pickupLocation,
          pickupDate: params.pickupDate,
          pickupSlot: params.pickupSlot,
        }),
      },
      10000
    );

    const data = await response.json().catch(() => ({}));

    if (response.ok && data?.razorpayOrderId) {
      return {
        orderId: data.orderId,
        razorpayOrderId: data.razorpayOrderId,
        keyId: data.keyId,
        amountPaise: data.amountPaise,
        currency: data.currency || 'INR',
        subtotal: data.subtotal,
        deliveryFee: data.deliveryFee || 0,
        discount: data.discount || 0,
        total: data.total,
        couponCode: data.couponCode || null,
      };
    }

    if (response.status === 503 && data?.error === 'RazorpayNotConfigured') {
      serverConfigErrorMsg = data?.message || '';
    } else if (response.status >= 400 && response.status < 500 && response.status !== 404) {
      throw new Error(data?.message || 'Unable to verify order pricing on server.');
    }
  } catch (err: any) {
    if (!isTransientNetworkOrAbortError(err)) {
      throw err;
    }
  }

  // Secondary server path: Firebase Cloud Functions createRazorpayOrder (only when Firebase is configured)
  if (isFirebaseConfigured && app) {
    try {
      const { getFunctions, httpsCallable } = await import('firebase/functions');
      const functions = getFunctions(app);
      const callCreateOrder = httpsCallable<Record<string, unknown>, any>(functions, 'createRazorpayOrder');
      const result = await callCreateOrder({
        items: serializeItems(params.items),
        couponCode: params.couponCode || undefined,
        fulfillment: 'pickup',
      });
      const payload = result.data;
      if (payload?.razorpayOrderId || payload?.id) {
        return {
          orderId: payload.orderId,
          razorpayOrderId: payload.razorpayOrderId || payload.id,
          keyId: payload.keyId,
          amountPaise: payload.amountPaise || payload.amount,
          currency: payload.currency || 'INR',
          subtotal: payload.subtotal,
          deliveryFee: 0,
          discount: payload.discount || 0,
          total: payload.total,
          couponCode: payload.couponCode || null,
        };
      }
    } catch (fnErr: any) {
      const fnMsg = String(fnErr?.message || '');
      if (fnMsg.includes('Promo code') || fnMsg.includes('Minimum order') || fnMsg.includes('Only one promo')) {
        throw new Error(fnMsg);
      }
      console.warn('[OrderPricingService] Cloud Function createRazorpayOrder unavailable:', fnMsg);
    }
  }

  if (serverConfigErrorMsg) {
    throw new Error(
      'Online payment credentials are not configured on the payment server. Please select "Pay at Kitchen Counter on Collection" to place your order.'
    );
  }

  throw new Error(
    'Online payment server is temporarily offline or waking up. Please retry in a moment or select "Pay at Kitchen Counter on Collection".'
  );
}

/**
 * Verifies the Razorpay payment HMAC-SHA256 signature on the server before marking an order paid.
 */
export async function verifyRazorpayPaymentOnServer(params: {
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  items: CartItem[];
  couponCode?: string | null;
}): Promise<ServerPaymentVerificationResponse> {
  const headers = await getOptionalAuthHeaders();

  try {
    const response = await fetchWithTimeout(
      `${ORDERS_API_BASE}/api/orders/verify-razorpay-payment`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          orderId: params.orderId,
          razorpayOrderId: params.razorpayOrderId,
          razorpayPaymentId: params.razorpayPaymentId,
          razorpaySignature: params.razorpaySignature,
          items: serializeItems(params.items),
          couponCode: params.couponCode || undefined,
        }),
      },
      10000
    );

    const data = await response.json().catch(() => ({}));
    if (response.ok && data?.verified === true) {
      return data as ServerPaymentVerificationResponse;
    }

    if (response.status >= 400 && response.status < 500 && response.status !== 404) {
      throw new Error(data?.message || 'Payment signature verification failed.');
    }
  } catch (err: any) {
    if (!isTransientNetworkOrAbortError(err)) {
      throw err;
    }
  }

  // Secondary server path: Firebase Cloud Functions verifyRazorpayPayment
  if (isFirebaseConfigured && app) {
    try {
      const { getFunctions, httpsCallable } = await import('firebase/functions');
      const functions = getFunctions(app);
      const callVerify = httpsCallable<Record<string, unknown>, any>(functions, 'verifyRazorpayPayment');
      const result = await callVerify({
        orderId: params.orderId,
        razorpayOrderId: params.razorpayOrderId,
        razorpayPaymentId: params.razorpayPaymentId,
        razorpaySignature: params.razorpaySignature,
      });
      if (result.data?.verified === true) {
        return {
          verified: true,
          orderId: result.data.orderId || params.orderId,
          razorpayOrderId: params.razorpayOrderId,
          razorpayPaymentId: params.razorpayPaymentId,
          subtotal: result.data.subtotal,
          discount: result.data.discount,
          total: result.data.total,
          couponCode: result.data.couponCode ?? null,
        };
      }
    } catch (fnErr: any) {
      throw new Error(fnErr?.message || 'Payment signature verification failed on server.');
    }
  }

  throw new Error(
    'Payment verification server is temporarily unreachable. Please contact the bakery kitchen with your payment reference before reordering.'
  );
}
