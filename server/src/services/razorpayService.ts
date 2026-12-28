import crypto from 'crypto';

export interface CreateRazorpayOrderParams {
  amountPaise: number;
  currency?: string;
  receipt: string;
  notes?: Record<string, string>;
}

export interface RazorpayOrderResult {
  id: string;
  amount: number;
  currency: string;
  receipt: string;
  status: string;
}

export class RazorpayConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RazorpayConfigError';
  }
}

export class RazorpayGatewayError extends Error {
  statusCode: number;

  constructor(message: string, statusCode: number = 502) {
    super(message);
    this.name = 'RazorpayGatewayError';
    this.statusCode = statusCode;
  }
}

export function isRazorpayConfigured(): boolean {
  const keyId = (process.env.RAZORPAY_KEY_ID || process.env.VITE_RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  return Boolean(keyId && keySecret);
}

export function getRazorpayCredentials(): { keyId: string; keySecret: string } {
  const keyId = (process.env.RAZORPAY_KEY_ID || process.env.VITE_RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) {
    throw new RazorpayConfigError(
      'Razorpay server credentials are missing. Configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET on the server.'
    );
  }
  return { keyId, keySecret };
}

/**
 * Generates an HMAC-SHA256 Razorpay payment signature for `<orderId>|<paymentId>`.
 */
export function computeRazorpaySignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  keySecret: string
): string {
  return crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
}

/**
 * Timing-safe verification of Razorpay checkout payment signature.
 */
export function verifyRazorpaySignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  razorpaySignature: string,
  keySecret?: string
): boolean {
  const secret = (keySecret ?? getRazorpayCredentials().keySecret).trim();
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature || !secret) {
    return false;
  }

  const expectedHex = computeRazorpaySignature(razorpayOrderId, razorpayPaymentId, secret);
  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const providedBuf = Buffer.from(razorpaySignature.trim(), 'utf8');

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Calls Razorpay Orders REST API using server credentials to create a locked-amount order.
 */
export async function createRazorpayOrderOnGateway(
  params: CreateRazorpayOrderParams
): Promise<RazorpayOrderResult> {
  const { keyId, keySecret } = getRazorpayCredentials();

  if (!Number.isInteger(params.amountPaise) || params.amountPaise <= 0) {
    throw new Error('Server order amount in paise must be a positive integer.');
  }

  const authHeader = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  let response: Response;
  try {
    response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authHeader,
      },
      body: JSON.stringify({
        amount: params.amountPaise,
        currency: params.currency || 'INR',
        receipt: params.receipt,
        notes: params.notes || {},
      }),
    });
  } catch (networkErr: any) {
    throw new RazorpayGatewayError(
      `Unable to reach Razorpay payment gateway: ${networkErr?.message || 'network error'}`,
      502
    );
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new RazorpayGatewayError(
      `Razorpay gateway rejected order creation (${response.status}).${errText ? ` ${errText}` : ''}`,
      502
    );
  }

  return (await response.json()) as RazorpayOrderResult;
}

/**
 * Fetches an existing Razorpay order from the gateway to cross-check amount integrity.
 */
export async function fetchRazorpayOrderFromGateway(razorpayOrderId: string): Promise<RazorpayOrderResult> {
  const { keyId, keySecret } = getRazorpayCredentials();
  const authHeader = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  let response: Response;
  try {
    response = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(razorpayOrderId)}`, {
      method: 'GET',
      headers: {
        Authorization: authHeader,
      },
    });
  } catch (networkErr: any) {
    throw new RazorpayGatewayError(
      `Unable to reach Razorpay payment gateway: ${networkErr?.message || 'network error'}`,
      502
    );
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new RazorpayGatewayError(
      `Failed to verify Razorpay order status (${response.status}).${errText ? ` ${errText}` : ''}`,
      502
    );
  }

  return (await response.json()) as RazorpayOrderResult;
}
