// Razorpay client integration utility
import { triggerHaptic } from '@/services/mobileService';

declare global {
  interface Window {
    Razorpay?: any;
  }
}

export interface RazorpayOptions {
  key: string;
  amount: number; // in paise (e.g. ₹150 = 15000)
  currency: string;
  name: string;
  description: string;
  image?: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  notes?: Record<string, string>;
  theme?: {
    color?: string;
  };
  handler?: (response: RazorpayPaymentSuccessResponse) => void;
  modal?: {
    ondismiss?: () => void;
  };
}

export interface RazorpayPaymentSuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export async function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(false);
    if (window.Razorpay) return resolve(true);

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export const RAZORPAY_TEST_KEY_ID = (
  import.meta.env.VITE_RAZORPAY_KEY_ID || ''
).trim();

export async function openRazorpayCheckout({
  amountPaise,
  razorpayOrderId,
  keyId,
  orderId,
  customerName,
  customerEmail,
  customerPhone,
  onSuccess,
  onDismiss,
  onError,
}: {
  amountPaise: number;
  razorpayOrderId: string;
  keyId?: string;
  orderId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  onSuccess: (response: RazorpayPaymentSuccessResponse) => void;
  onDismiss?: () => void;
  onError?: (message: string) => void;
}): Promise<void> {
  if (!razorpayOrderId || !Number.isInteger(amountPaise) || amountPaise <= 0) {
    triggerHaptic('error');
    onError?.('Invalid server payment order. Please retry checkout.');
    return;
  }

  const activeKey = (keyId || RAZORPAY_TEST_KEY_ID).trim();

  if (!activeKey) {
    triggerHaptic('error');
    onError?.('Razorpay public key is not configured (VITE_RAZORPAY_KEY_ID / server RAZORPAY_KEY_ID). Select "Pay at Kitchen Counter on Collection" to complete your order.');
    return;
  }

  const isLoaded = await loadRazorpayScript();

  // Sanitize Indian phone number (10 digits) for Razorpay checkout prefill
  const digits = (customerPhone || '').replace(/\D/g, '');
  const cleanPhone = digits.length >= 10 ? digits.slice(-10) : digits;

  if (!isLoaded || !window.Razorpay) {
    triggerHaptic('error');
    onError?.('Unable to load Razorpay Checkout gateway. Please check your connection or pay at the kitchen counter.');
    return;
  }

  try {
    const options: RazorpayOptions = {
      key: activeKey,
      amount: amountPaise,
      currency: 'INR',
      order_id: razorpayOrderId,
      name: 'YOYO CAKES',
      description: `Order #${orderId} — Artisanal Bakery`,
      image: '/images/logo.png',
      theme: {
        color: '#7F5643',
      },
      prefill: {
        name: customerName,
        email: customerEmail,
        contact: cleanPhone || customerPhone,
      },
      notes: {
        orderId,
        businessName: 'YOYO CAKES',
      },
      handler: (response: RazorpayPaymentSuccessResponse) => {
        triggerHaptic('success');
        onSuccess(response);
      },
      modal: {
        ondismiss: () => {
          triggerHaptic('warning');
          onDismiss?.();
        },
      },
    };

    const rzp = new window.Razorpay(options);
    rzp.on('payment.failed', (response: any) => {
      console.warn('Payment failed:', response?.error);
      triggerHaptic('error');
      onError?.(response?.error?.description || 'Payment failed. Please try again.');
    });
    rzp.open();
  } catch (err: any) {
    console.warn('Error launching Razorpay modal:', err);
    triggerHaptic('error');
    onError?.(err?.message || 'Unable to launch Razorpay payment window.');
  }
}
