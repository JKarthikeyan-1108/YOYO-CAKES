import { describe, it, expect, beforeEach, vi } from 'vitest';
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  PROMO_OFFERS,
  getActiveValidOffers,
  getKolkataDateString,
  validatePromoCode,
  type PromoOffer,
} from '@/config/offers';
import { PROMO_OFFERS as SERVER_PROMO_OFFERS } from '../../server/src/config/offers';
import { PROMO_OFFERS as FUNCTIONS_PROMO_OFFERS } from '../../functions/src/config/offers';
import { PRODUCTS, getProductById } from '@/data/products';
import { CANONICAL_PRODUCTS as SERVER_CATALOG } from '../../server/src/data/catalog';
import { CANONICAL_PRODUCTS as FUNCTIONS_CATALOG } from '../../functions/src/data/catalog';
import {
  computeRazorpaySignature,
  verifyRazorpaySignature,
} from '../../server/src/services/razorpayService';
import { HOME_ADDRESS, SHOP_ADDRESS } from '@/config/addresses';
import { useCartStore } from '@/stores/cartStore';
import { useAuthStore } from '@/stores/authStore';
import { validateCouponInFirestore } from '@/services/firestoreService';
import { recalculateOrderBeforeConfirmation } from '@/services/orderPricingService';
import { saveOrder, getOrderById, type Order } from '@/lib/orders';
import HomePage from '@/pages/HomePage';
import CartPage from '@/pages/CartPage';
import CheckoutPage from '@/pages/CheckoutPage';

vi.mock('@/services/firestoreService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/firestoreService')>();
  return {
    ...actual,
    createFirestoreOrder: vi.fn().mockResolvedValue(undefined),
    updateFirestoreOrderStatus: vi.fn().mockResolvedValue(undefined),
    getCartFromFirestore: vi.fn().mockResolvedValue(null),
    syncCartToFirestore: vi.fn().mockResolvedValue(undefined),
  };
});

describe('Promo Offers, Address Config, Checkout Sync & Payment Security', () => {
  beforeEach(() => {
    localStorage.clear();
    useCartStore.getState().clearCart();
    useCartStore.getState().removeCoupon();
  });

  describe('1. Centralized Config Consistency & Addresses', () => {
    it('keeps promo rules consistent across app, server, and functions', () => {
      expect(SERVER_PROMO_OFFERS).toEqual(PROMO_OFFERS);
      expect(FUNCTIONS_PROMO_OFFERS).toEqual(PROMO_OFFERS);

      for (const offer of PROMO_OFFERS) {
        expect(offer).toHaveProperty('code');
        expect(offer).toHaveProperty('label');
        expect(offer).toHaveProperty('discountPercentage');
        expect(offer).toHaveProperty('maxDiscount');
        expect(offer).toHaveProperty('minOrderAmount');
        expect(offer).toHaveProperty('startDate');
        expect(offer).toHaveProperty('endDate');
        expect(offer).toHaveProperty('active');
      }
    });

    it('keeps canonical product catalog prices identical across app, server, and functions', () => {
      const appPrices = PRODUCTS.map((p) => ({ id: p.id, name: p.name, price: p.price }));
      const serverPrices = SERVER_CATALOG.map((p) => ({ id: p.id, name: p.name, price: p.price }));
      const fnPrices = FUNCTIONS_CATALOG.map((p) => ({ id: p.id, name: p.name, price: p.price }));

      expect(serverPrices).toEqual(appPrices);
      expect(fnPrices).toEqual(appPrices);
    });

    it('keeps HOME_ADDRESS as TODO and uses the confirmed Coimbatore shop address', () => {
      expect(HOME_ADDRESS).toBe('TODO');
      expect(SHOP_ADDRESS).toBe(
        '13, Barathi AVENUE, Seryampalayam Main Road, Vellanaipatti, Sarkarsamakulam block, Coimbatore, Tamil Nadu – 641048'
      );
    });

    it('enables NEWYEAR10 and PONGAL15 with exact confirmed rules', () => {
      const newYear = PROMO_OFFERS.find((o) => o.code === 'NEWYEAR10')!;
      const pongal = PROMO_OFFERS.find((o) => o.code === 'PONGAL15')!;

      expect(newYear).toMatchObject({
        code: 'NEWYEAR10',
        discountPercentage: 10,
        maxDiscount: 100,
        minOrderAmount: 400,
        startDate: '2026-12-29',
        endDate: '2027-01-03',
        active: true,
      });

      expect(pongal).toMatchObject({
        code: 'PONGAL15',
        discountPercentage: 15,
        maxDiscount: 150,
        minOrderAmount: 500,
        startDate: '2027-01-10',
        endDate: '2027-01-17',
        active: true,
      });
    });
  });

  describe('2. Promo Validation Rules (Asia/Kolkata Inclusive Dates)', () => {
    const confirmedTestOffers: PromoOffer[] = PROMO_OFFERS;
    const inactiveTestOffers: PromoOffer[] = PROMO_OFFERS.map((offer) =>
      offer.code === 'NEWYEAR10' || offer.code === 'PONGAL15'
        ? { ...offer, active: false }
        : offer
    );

    it('applies valid code correctly within date range and minimum', () => {
      const yoyo = validatePromoCode('yoyo10', 500);
      expect(yoyo.valid).toBe(true);
      expect(yoyo.code).toBe('YOYO10');
      expect(yoyo.discount).toBe(50);

      // Inclusive start in Asia/Kolkata: 2026-12-29 00:05 IST = 2026-12-28T18:35:00Z
      const startIST = new Date('2026-12-28T18:35:00.000Z');
      expect(getKolkataDateString(startIST)).toBe('2026-12-29');
      const nyStart = validatePromoCode('NEWYEAR10', 600, confirmedTestOffers, startIST);
      expect(nyStart.valid).toBe(true);
      expect(nyStart.discount).toBe(60);

      // Inclusive end in Asia/Kolkata: 2027-01-03 23:55 IST = 2027-01-03T18:25:00Z
      const endIST = new Date('2027-01-03T18:25:00.000Z');
      expect(getKolkataDateString(endIST)).toBe('2027-01-03');
      const nyEnd = validatePromoCode('NEWYEAR10', 800, confirmedTestOffers, endIST);
      expect(nyEnd.valid).toBe(true);
      expect(nyEnd.discount).toBe(80);
    });

    it('rejects inactive codes even inside their date range with a clear message', () => {
      const duringNewYear = new Date('2026-12-30T10:00:00.000Z');
      const duringPongal = new Date('2027-01-12T10:00:00.000Z');

      const nyInactive = validatePromoCode('NEWYEAR10', 1000, inactiveTestOffers, duringNewYear);
      expect(nyInactive.valid).toBe(false);
      expect(nyInactive.reason).toBe('inactive');
      expect(nyInactive.message.toLowerCase()).toContain('inactive');

      const pongalInactive = validatePromoCode('PONGAL15', 1000, inactiveTestOffers, duringPongal);
      expect(pongalInactive.valid).toBe(false);
      expect(pongalInactive.reason).toBe('inactive');
      expect(pongalInactive.message.toLowerCase()).toContain('inactive');
    });

    it('rejects not-yet-started codes with a clear message', () => {
      // 2026-12-28 23:55 IST (10 mins before 29 Dec IST)
      const beforeNewYear = new Date('2026-12-28T18:25:00.000Z');
      expect(getKolkataDateString(beforeNewYear)).toBe('2026-12-28');

      const resNY = validatePromoCode('NEWYEAR10', 1000, confirmedTestOffers, beforeNewYear);
      expect(resNY.valid).toBe(false);
      expect(resNY.reason).toBe('not_started');
      expect(resNY.message).toContain('not active yet');

      // 2027-01-09 23:55 IST (5 mins before 10 Jan IST)
      const beforePongal = new Date('2027-01-09T18:25:00.000Z');
      const resPongal = validatePromoCode('PONGAL15', 1000, confirmedTestOffers, beforePongal);
      expect(resPongal.valid).toBe(false);
      expect(resPongal.reason).toBe('not_started');
      expect(resPongal.message).toContain('not active yet');
    });

    it('rejects expired codes with a clear message', () => {
      // 2027-01-04 00:05 IST = 2027-01-03T18:35:00Z
      const afterNewYear = new Date('2027-01-03T18:35:00.000Z');
      expect(getKolkataDateString(afterNewYear)).toBe('2027-01-04');

      const resNY = validatePromoCode('NEWYEAR10', 1000, confirmedTestOffers, afterNewYear);
      expect(resNY.valid).toBe(false);
      expect(resNY.reason).toBe('expired');
      expect(resNY.message.toLowerCase()).toContain('expired');

      // 2027-01-18 00:05 IST = 2027-01-17T18:35:00Z
      const afterPongal = new Date('2027-01-17T18:35:00.000Z');
      const resPongal = validatePromoCode('PONGAL15', 1000, confirmedTestOffers, afterPongal);
      expect(resPongal.valid).toBe(false);
      expect(resPongal.reason).toBe('expired');
      expect(resPongal.message.toLowerCase()).toContain('expired');
    });

    it('rejects orders below minimum order amount with a clear message', () => {
      const duringNewYear = new Date('2026-12-30T10:00:00.000Z');
      const duringPongal = new Date('2027-01-12T10:00:00.000Z');

      const nyLow = validatePromoCode('NEWYEAR10', 399, confirmedTestOffers, duringNewYear);
      expect(nyLow.valid).toBe(false);
      expect(nyLow.reason).toBe('min_order');
      expect(nyLow.message).toContain('₹400');

      const pongalLow = validatePromoCode('PONGAL15', 499, confirmedTestOffers, duringPongal);
      expect(pongalLow.valid).toBe(false);
      expect(pongalLow.reason).toBe('min_order');
      expect(pongalLow.message).toContain('₹500');

      const sweetLow = validatePromoCode('SWEET20', 550);
      expect(sweetLow.valid).toBe(false);
      expect(sweetLow.reason).toBe('min_order');
      expect(sweetLow.message).toContain('₹600');
    });

    it('enforces max discount cap correctly', () => {
      const duringNewYear = new Date('2026-12-30T10:00:00.000Z');
      const duringPongal = new Date('2027-01-12T10:00:00.000Z');

      // NEWYEAR10: 10% of 1500 = 150, capped at 100
      const nyCapped = validatePromoCode('NEWYEAR10', 1500, confirmedTestOffers, duringNewYear);
      expect(nyCapped.valid).toBe(true);
      expect(nyCapped.discount).toBe(100);

      // PONGAL15: 15% of 2000 = 300, capped at 150
      const pongalCapped = validatePromoCode('PONGAL15', 2000, confirmedTestOffers, duringPongal);
      expect(pongalCapped.valid).toBe(true);
      expect(pongalCapped.discount).toBe(150);

      // SWEET20: 20% of 1500 = 300, capped at 200
      const sweetCapped = validatePromoCode('SWEET20', 1500);
      expect(sweetCapped.valid).toBe(true);
      expect(sweetCapped.discount).toBe(200);
    });

    it('filters active & currently valid offers for cart and banner display', () => {
      // Inactive festive offers are excluded even inside their date window
      const inactiveDuringNY = getActiveValidOffers(
        new Date('2026-12-30T10:00:00.000Z'),
        inactiveTestOffers
      );
      expect(inactiveDuringNY.map((o) => o.code)).not.toContain('NEWYEAR10');
      expect(inactiveDuringNY.map((o) => o.code)).not.toContain('PONGAL15');

      // Confirmed active NEWYEAR10 appears within 29 Dec..3 Jan IST while PONGAL15 waits for 10 Jan
      const activeDuringNY = getActiveValidOffers(new Date('2026-12-30T10:00:00.000Z'));
      expect(activeDuringNY.map((o) => o.code)).toContain('NEWYEAR10');
      expect(activeDuringNY.map((o) => o.code)).not.toContain('PONGAL15');

      // Confirmed active PONGAL15 appears within 10 Jan..17 Jan IST after NEWYEAR10 expires
      const activeDuringPongal = getActiveValidOffers(new Date('2027-01-12T10:00:00.000Z'));
      expect(activeDuringPongal.map((o) => o.code)).toContain('PONGAL15');
      expect(activeDuringPongal.map((o) => o.code)).not.toContain('NEWYEAR10');

      const activeAfterNY = getActiveValidOffers(new Date('2027-01-05T10:00:00.000Z'));
      expect(activeAfterNY.map((o) => o.code)).not.toContain('NEWYEAR10');
    });

    it('enforces only one promo code per order', async () => {
      const multi = await validateCouponInFirestore('YOYO10, FIRST50', 600);
      expect(multi.valid).toBe(false);
      expect(multi.reason).toBe('multiple_codes');
    });
  });

  describe('3. Cart Store Revalidation & Cart / Checkout / Saved Order Totals Matching', () => {
    it('keeps identical subtotal, discount, and total across cart, checkout recheck, and saved order', async () => {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockRejectedValue(new Error('offline unit test mode'));

      try {
        const matilda = getProductById('cake-002')!; // ₹200
        useCartStore.getState().addItem(matilda, 3); // ₹600

        const applied = await useCartStore.getState().applyCoupon('SWEET20');
        expect(applied.valid).toBe(true);
        expect(applied.discount).toBe(120);

        // Cart totals
        expect(useCartStore.getState().getSubtotal()).toBe(600);
        expect(useCartStore.getState().getDiscount()).toBe(120);
        expect(useCartStore.getState().getTotal()).toBe(480);

        // Checkout pre-payment / pre-confirmation recheck produces identical numbers
        const checkoutCalc = await recalculateOrderBeforeConfirmation({
          items: useCartStore.getState().items,
          couponCode: useCartStore.getState().appliedCouponCode,
        });
        expect(checkoutCalc.subtotal).toBe(useCartStore.getState().getSubtotal());
        expect(checkoutCalc.discount).toBe(useCartStore.getState().getDiscount());
        expect(checkoutCalc.total).toBe(useCartStore.getState().getTotal());
        expect(checkoutCalc.couponCode).toBe('SWEET20');

        // Saved order matches Cart and Checkout
        const order: Order = {
          id: 'YOYO-SYNC-001',
          createdAt: new Date().toISOString(),
          customer: { name: 'Tester', email: 'test@example.com', phone: '9876543210' },
          items: useCartStore.getState().items.map((i) => ({
            id: i.product.id,
            name: i.product.name,
            price: i.product.price,
            quantity: i.quantity,
            category: i.product.category,
          })),
          subtotal: checkoutCalc.subtotal,
          deliveryFee: 0,
          discount: checkoutCalc.discount,
          couponCode: checkoutCalc.couponCode || undefined,
          total: checkoutCalc.total,
          fulfillment: 'pickup',
          orderStatus: 'confirmed',
          paymentStatus: 'paid',
          paymentMethod: 'Razorpay',
        };
        await saveOrder(order);

        const saved = await getOrderById('YOYO-SYNC-001');
        expect(saved?.subtotal).toBe(600);
        expect(saved?.discount).toBe(120);
        expect(saved?.couponCode).toBe('SWEET20');
        expect(saved?.total).toBe(480);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('revalidates promo discount when cart changes and removes invalid promo automatically', async () => {
      const matilda = getProductById('cake-002')!; // ₹200
      useCartStore.getState().addItem(matilda, 3); // ₹600

      await useCartStore.getState().applyCoupon('SWEET20'); // 20% = ₹120
      expect(useCartStore.getState().getDiscount()).toBe(120);

      // Increasing cart updates discount immediately
      useCartStore.getState().updateQuantity('cake-002', 4); // ₹800
      expect(useCartStore.getState().getSubtotal()).toBe(800);
      expect(useCartStore.getState().getDiscount()).toBe(160);
      expect(useCartStore.getState().getTotal()).toBe(640);

      // Reducing cart below ₹600 minimum removes SWEET20 and sets clear notice
      useCartStore.getState().updateQuantity('cake-002', 2); // ₹400
      expect(useCartStore.getState().getSubtotal()).toBe(400);
      expect(useCartStore.getState().appliedCouponCode).toBeNull();
      expect(useCartStore.getState().getDiscount()).toBe(0);
      expect(useCartStore.getState().getTotal()).toBe(400);
      expect(useCartStore.getState().couponNotice).toContain('Minimum order amount of ₹600');
    });

    it('revalidates coupon before payment and rejects if code became invalid', async () => {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockRejectedValue(new Error('offline unit test mode'));

      try {
        const brownie = getProductById('brownie-001')!; // ₹50
        useCartStore.getState().addItem(brownie, 6); // ₹300

        const res = await useCartStore.getState().applyCoupon('FIRST50');
        expect(res.valid).toBe(true);
        expect(useCartStore.getState().getDiscount()).toBe(50);

        // Trying to apply a code whose minimum requirement isn't met (₹300 < ₹600 for SWEET20) is rejected
        await expect(
          recalculateOrderBeforeConfirmation({
            items: useCartStore.getState().items,
            couponCode: 'SWEET20',
          })
        ).rejects.toThrow(/₹600/);
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  describe('4. Server Razorpay Signature Verification Integrity', () => {
    it('verifies valid HMAC-SHA256 signatures and rejects tampered signatures', () => {
      const secret = 'test_secret_key_for_hmac_verification';
      const rzpOrderId = 'order_test_abc123';
      const rzpPaymentId = 'pay_test_xyz789';

      const validSignature = computeRazorpaySignature(rzpOrderId, rzpPaymentId, secret);
      expect(
        verifyRazorpaySignature(rzpOrderId, rzpPaymentId, validSignature, secret)
      ).toBe(true);

      // Tampered payment ID, order ID, or signature must fail
      expect(
        verifyRazorpaySignature(rzpOrderId, 'pay_tampered', validSignature, secret)
      ).toBe(false);
      expect(
        verifyRazorpaySignature('order_tampered', rzpPaymentId, validSignature, secret)
      ).toBe(false);
      expect(
        verifyRazorpaySignature(rzpOrderId, rzpPaymentId, '0'.repeat(validSignature.length), secret)
      ).toBe(false);
      expect(
        verifyRazorpaySignature(rzpOrderId, rzpPaymentId, 'short', secret)
      ).toBe(false);
    });
  });

  describe('5. Storefront Banner, Cart & Checkout UI Sync', () => {
    it('shows only currently valid offers in HomePage banner before vs during festive windows', () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        // Before 29 Dec 2026 IST: only evergreen offers appear
        vi.setSystemTime(new Date('2026-12-28T10:00:00.000Z'));
        render(React.createElement(MemoryRouter, null, React.createElement(HomePage)));
        expect(screen.getByText('YOYO10')).toBeInTheDocument();
        expect(screen.getByText('FIRST50')).toBeInTheDocument();
        expect(screen.getByText('SWEET20')).toBeInTheDocument();
        expect(screen.queryByText('NEWYEAR10')).not.toBeInTheDocument();
        expect(screen.queryByText('PONGAL15')).not.toBeInTheDocument();
        cleanup();

        // Inside New Year window (30 Dec 2026 IST): NEWYEAR10 appears, PONGAL15 stays hidden
        vi.setSystemTime(new Date('2026-12-30T10:00:00.000Z'));
        render(React.createElement(MemoryRouter, null, React.createElement(HomePage)));
        expect(screen.getByText('NEWYEAR10')).toBeInTheDocument();
        expect(screen.queryByText('PONGAL15')).not.toBeInTheDocument();
      } finally {
        cleanup();
        vi.useRealTimers();
      }
    });

    it('renders matching subtotal, promo discount, and total on both CartPage and CheckoutPage', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-28T10:00:00.000Z'));
      const matilda = getProductById('cake-002')!; // ₹200
      useCartStore.getState().addItem(matilda, 3); // ₹600
      await useCartStore.getState().applyCoupon('SWEET20'); // -₹120 => total ₹480

      useAuthStore.setState({
        user: {
          uid: 'test-cust-1',
          email: 'customer@example.com',
          displayName: 'Test Customer',
        } as any,
        initialized: true,
        loading: false,
      });

      try {
        render(React.createElement(MemoryRouter, null, React.createElement(CartPage)));
        expect(screen.getByText(/Promo discount \(SWEET20\)/i)).toBeInTheDocument();
        expect(screen.getAllByText('-₹120').length).toBeGreaterThan(0);
        expect(screen.getAllByText('₹480').length).toBeGreaterThan(0);
        expect(screen.queryByText(/NEWYEAR10/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/PONGAL15/i)).not.toBeInTheDocument();
      } finally {
        cleanup();
      }

      try {
        render(React.createElement(MemoryRouter, null, React.createElement(CheckoutPage)));
        expect(screen.getByText(/Promo Discount \(SWEET20\)/i)).toBeInTheDocument();
        expect(screen.getByText('-₹120')).toBeInTheDocument();
        expect(screen.getByText('₹480')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Pay ₹480 & Confirm/i })).toBeInTheDocument();
      } finally {
        cleanup();
        vi.useRealTimers();
        useAuthStore.setState({ user: null });
      }
    });
  });
});
