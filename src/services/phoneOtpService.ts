import {
  RecaptchaVerifier,
  signInWithPhoneNumber,
  linkWithPhoneNumber,
  type ConfirmationResult,
  type User,
} from 'firebase/auth';
import { auth, isFirebaseConfigured } from '@/firebase';
import { useAuthStore } from '@/stores/authStore';

let activeRecaptchaVerifier: RecaptchaVerifier | null = null;

/**
 * Normalizes a customer phone number into E.164 format (+91XXXXXXXXXX for India).
 * Returns empty string if input does not contain enough digits.
 */
export function normalizePhoneToE164(rawInput: string): string {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('+')) {
    const digits = trimmed.slice(1).replace(/\D/g, '');
    if (digits.length >= 10 && digits.length <= 15) {
      return `+${digits}`;
    }
    return '';
  }

  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10) {
    return `+91${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return `+91${digits.slice(1)}`;
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+${digits}`;
  }
  return '';
}

export function clearCheckoutRecaptcha(): void {
  if (activeRecaptchaVerifier) {
    try {
      activeRecaptchaVerifier.clear();
    } catch {
      // Ignore cleanup errors if DOM container already unmounted
    }
    activeRecaptchaVerifier = null;
  }
}

export interface SendOtpResponse {
  confirmationResult: ConfirmationResult;
  e164Phone: string;
}

/**
 * Initiates Firebase Phone Auth OTP verification using invisible reCAPTCHA.
 * Supports both unauthenticated guests (signInWithPhoneNumber) and signed-in email/Google users (linkWithPhoneNumber).
 */
export async function sendCheckoutPhoneOtp(
  phoneInput: string,
  recaptchaContainerId: string = 'checkout-recaptcha-container'
): Promise<SendOtpResponse> {
  const e164Phone = normalizePhoneToE164(phoneInput);
  if (!e164Phone) {
    throw new Error('Please enter a valid 10-digit mobile number.');
  }

  if (!isFirebaseConfigured || !auth) {
    throw new Error(
      'Firebase Phone Auth is unavailable because Firebase credentials (VITE_FIREBASE_*) are not configured. You can switch to Demo Mode below to test local checkout.'
    );
  }

  clearCheckoutRecaptcha();
  const verifier = new RecaptchaVerifier(auth, recaptchaContainerId, {
    size: 'invisible',
  });
  activeRecaptchaVerifier = verifier;

  const currentUser = auth.currentUser;
  if (currentUser && !currentUser.phoneNumber) {
    try {
      const confirmationResult = await linkWithPhoneNumber(currentUser, e164Phone, verifier);
      return { confirmationResult, e164Phone };
    } catch (linkErr: any) {
      const code = String(linkErr?.code || '').toLowerCase();
      // If phone already belongs to another Firebase Phone Auth account or is already linked, sign in directly via Firebase Phone Auth
      if (
        code.includes('credential-already-in-use') ||
        code.includes('provider-already-linked')
      ) {
        const confirmationResult = await signInWithPhoneNumber(auth, e164Phone, verifier);
        return { confirmationResult, e164Phone };
      }
      clearCheckoutRecaptcha();
      throw new Error(formatPhoneOtpError(linkErr));
    }
  }

  try {
    const confirmationResult = await signInWithPhoneNumber(auth, e164Phone, verifier);
    return { confirmationResult, e164Phone };
  } catch (err: any) {
    clearCheckoutRecaptcha();
    throw new Error(formatPhoneOtpError(err));
  }
}

function formatPhoneOtpError(err: any): string {
  const code = String(err?.code || '').toLowerCase();
  switch (code) {
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Firebase Phone OTP. Add the site domain under Firebase Console -> Authentication -> Settings -> Authorized domains.';
    case 'auth/operation-not-allowed':
      return 'Phone Sign-In provider is disabled in Firebase Console. Enable Phone authentication or use Local Demo Mode.';
    case 'auth/too-many-requests':
      return 'Too many OTP requests were sent. Please wait a few minutes before retrying.';
    case 'auth/captcha-check-failed':
    case 'auth/invalid-app-credential':
      return 'reCAPTCHA verification failed for Firebase Phone Auth. Check authorized domains or refresh the page.';
    case 'auth/invalid-phone-number':
      return 'Please enter a valid phone number with country code (e.g. +91 98765 43210).';
    case 'auth/network-request-failed':
      return 'Network connection to Firebase Auth failed. Check your connection and retry.';
    default:
      return err?.message || 'Unable to send OTP via Firebase. Please check your phone number and try again.';
  }
}

/**
 * Confirms the 6-digit SMS OTP via Firebase Auth and updates authStore with the verified Firebase user.
 */
export async function confirmCheckoutPhoneOtp(
  confirmationResult: ConfirmationResult,
  otpCode: string
): Promise<User> {
  const cleanCode = (otpCode || '').trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    throw new Error('Please enter a valid 6-digit OTP.');
  }

  const credential = await confirmationResult.confirm(cleanCode);
  if (!credential?.user) {
    throw new Error('Firebase OTP verification did not return a verified user.');
  }

  // Force an ID token refresh so freshly linked phone_number claims are present for Firestore rules
  if (typeof credential.user.getIdToken === 'function') {
    try {
      await credential.user.getIdToken(true);
    } catch {
      // Ignore refresh failures in offline/mocked environments
    }
  }

  useAuthStore.getState().setUser(credential.user);
  clearCheckoutRecaptcha();
  return credential.user;
}
