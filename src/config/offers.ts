export interface PromoOffer {
  code: string;
  label: string;
  discountPercentage: number;
  maxDiscount: number | null;
  minOrderAmount: number;
  startDate: string; // YYYY-MM-DD (inclusive, Asia/Kolkata)
  endDate: string;   // YYYY-MM-DD (inclusive, Asia/Kolkata)
  active: boolean;
}

export type PromoRejectionReason =
  | 'not_found'
  | 'inactive'
  | 'not_started'
  | 'expired'
  | 'min_order'
  | 'multiple_codes';

export interface PromoValidationResult {
  valid: boolean;
  code: string;
  label?: string;
  discount: number;
  discountPercentage: number;
  maxDiscount: number | null;
  minOrderAmount: number;
  reason?: PromoRejectionReason;
  message: string;
}

export const PROMO_TIMEZONE = 'Asia/Kolkata';

/**
 * Single source of truth for all promotional and festive offers.
 * Dates are inclusive in Asia/Kolkata (IST).
 * Festive offers activate automatically within their configured IST date ranges.
 */
export const PROMO_OFFERS: PromoOffer[] = [
  {
    code: 'YOYO10',
    label: 'YOYO10 (10% OFF)',
    discountPercentage: 10,
    maxDiscount: null,
    minOrderAmount: 200,
    startDate: '2025-01-01',
    endDate: '2099-12-31',
    active: true,
  },
  {
    code: 'FIRST50',
    label: 'FIRST50 (₹50 OFF)',
    discountPercentage: 100,
    maxDiscount: 50,
    minOrderAmount: 300,
    startDate: '2025-01-01',
    endDate: '2099-12-31',
    active: true,
  },
  {
    code: 'SWEET20',
    label: 'SWEET20 (20% OFF)',
    discountPercentage: 20,
    maxDiscount: 200,
    minOrderAmount: 600,
    startDate: '2025-01-01',
    endDate: '2099-12-31',
    active: true,
  },
  {
    code: 'NEWYEAR10',
    label: 'New Year Special — 10% OFF (Up to ₹100)',
    discountPercentage: 10,
    maxDiscount: 100,
    minOrderAmount: 400,
    startDate: '2026-12-29',
    endDate: '2027-01-03',
    active: true,
  },
  {
    code: 'PONGAL15',
    label: 'Pongal Harvest Offer — 15% OFF (Up to ₹150)',
    discountPercentage: 15,
    maxDiscount: 150,
    minOrderAmount: 500,
    startDate: '2027-01-10',
    endDate: '2027-01-17',
    active: true,
  },
];

/**
 * Returns the YYYY-MM-DD calendar date in Asia/Kolkata for reliable timezone-safe comparisons.
 */
export function getKolkataDateString(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: PROMO_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value || '1970';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  return `${year}-${month}-${day}`;
}

/**
 * Formats an ISO YYYY-MM-DD date string for human-readable rejection and banner messages.
 */
export function formatOfferDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const utcDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: PROMO_TIMEZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(utcDate);
}

/**
 * Returns true if an offer is both active and within its inclusive Asia/Kolkata date range.
 */
export function isOfferCurrentlyValid(offer: PromoOffer, now: Date = new Date()): boolean {
  if (!offer.active) return false;
  const todayIST = getKolkataDateString(now);
  if (offer.startDate && todayIST < offer.startDate) return false;
  if (offer.endDate && todayIST > offer.endDate) return false;
  return true;
}

/**
 * Lists only offers that are active and currently within their valid IST date range.
 */
export function getActiveValidOffers(
  now: Date = new Date(),
  offers: PromoOffer[] = PROMO_OFFERS
): PromoOffer[] {
  return offers.filter((offer) => isOfferCurrentlyValid(offer, now));
}

/**
 * Evaluates a single promo offer against order subtotal and Asia/Kolkata date window.
 */
export function evaluatePromoOffer(
  offer: PromoOffer | undefined,
  subtotal: number,
  now: Date = new Date(),
  rawCodeInput?: string
): PromoValidationResult {
  const normalizedInput = (rawCodeInput || offer?.code || '').trim().toUpperCase();

  if (!normalizedInput) {
    return {
      valid: false,
      code: '',
      discount: 0,
      discountPercentage: 0,
      maxDiscount: null,
      minOrderAmount: 0,
      reason: 'not_found',
      message: 'Please enter a promo code.',
    };
  }

  // Enforce single code per order
  if (/[\s,;+]/.test(normalizedInput)) {
    return {
      valid: false,
      code: normalizedInput,
      discount: 0,
      discountPercentage: 0,
      maxDiscount: null,
      minOrderAmount: 0,
      reason: 'multiple_codes',
      message: 'Only one promo code can be used per order.',
    };
  }

  if (!offer) {
    return {
      valid: false,
      code: normalizedInput,
      discount: 0,
      discountPercentage: 0,
      maxDiscount: null,
      minOrderAmount: 0,
      reason: 'not_found',
      message: `Promo code "${normalizedInput}" is invalid.`,
    };
  }

  if (!offer.active) {
    return {
      valid: false,
      code: offer.code,
      label: offer.label,
      discount: 0,
      discountPercentage: offer.discountPercentage,
      maxDiscount: offer.maxDiscount ?? null,
      minOrderAmount: offer.minOrderAmount || 0,
      reason: 'inactive',
      message: `Promo code ${offer.code} is currently inactive.`,
    };
  }

  const todayIST = getKolkataDateString(now);

  if (offer.startDate && todayIST < offer.startDate) {
    return {
      valid: false,
      code: offer.code,
      label: offer.label,
      discount: 0,
      discountPercentage: offer.discountPercentage,
      maxDiscount: offer.maxDiscount ?? null,
      minOrderAmount: offer.minOrderAmount || 0,
      reason: 'not_started',
      message: `Promo code ${offer.code} is not active yet. Valid from ${formatOfferDate(offer.startDate)} (IST).`,
    };
  }

  if (offer.endDate && todayIST > offer.endDate) {
    return {
      valid: false,
      code: offer.code,
      label: offer.label,
      discount: 0,
      discountPercentage: offer.discountPercentage,
      maxDiscount: offer.maxDiscount ?? null,
      minOrderAmount: offer.minOrderAmount || 0,
      reason: 'expired',
      message: `Promo code ${offer.code} expired on ${formatOfferDate(offer.endDate)}.`,
    };
  }

  const minOrderAmount = offer.minOrderAmount || 0;
  if (subtotal < minOrderAmount) {
    return {
      valid: false,
      code: offer.code,
      label: offer.label,
      discount: 0,
      discountPercentage: offer.discountPercentage,
      maxDiscount: offer.maxDiscount ?? null,
      minOrderAmount,
      reason: 'min_order',
      message: `Minimum order amount of ₹${minOrderAmount} required for ${offer.code}.`,
    };
  }

  const rawDiscount = Math.round((subtotal * offer.discountPercentage) / 100);
  const capped =
    offer.maxDiscount !== null && offer.maxDiscount !== undefined
      ? Math.min(rawDiscount, offer.maxDiscount)
      : rawDiscount;
  const discount = Math.max(0, Math.min(capped, Math.round(subtotal)));

  return {
    valid: true,
    code: offer.code,
    label: offer.label,
    discount,
    discountPercentage: offer.discountPercentage,
    maxDiscount: offer.maxDiscount ?? null,
    minOrderAmount,
    message: `${offer.label} applied (-₹${discount})!`,
  };
}

/**
 * Validates a promo code string against the offer list for the given order subtotal.
 */
export function validatePromoCode(
  code: string,
  subtotal: number,
  offers: PromoOffer[] = PROMO_OFFERS,
  now: Date = new Date()
): PromoValidationResult {
  const normalized = (code || '').trim().toUpperCase();
  if (/[\s,;+]/.test(normalized)) {
    return evaluatePromoOffer(undefined, subtotal, now, normalized);
  }
  const match = offers.find((o) => o.code.toUpperCase() === normalized);
  return evaluatePromoOffer(match, subtotal, now, normalized);
}

/**
 * Builds stable Firestore / Realtime DB coupon documents directly from PROMO_OFFERS.
 */
export function getSeedCouponDocuments(): Array<PromoOffer & { id: string }> {
  return PROMO_OFFERS.map((offer) => ({
    id: `coupon-${offer.code.toLowerCase()}`,
    ...offer,
  }));
}
