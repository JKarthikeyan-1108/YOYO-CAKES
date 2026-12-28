import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PRODUCTS, getProductById, getProductDietaryDetails } from '@/data/products';
import { useCartStore } from '@/stores/cartStore';
import { useAuthStore } from '@/stores/authStore';
import { useLanguageStore } from '@/stores/languageStore';
import {
  buildShopWhatsAppOrderUrl,
  SHOP_WHATSAPP_NUMBER,
  saveOrder,
  type Order,
} from '@/lib/orders';
import { SHOP_DIRECTIONS_URL } from '@/config/addresses';
import * as phoneOtpService from '@/services/phoneOtpService';
import * as orderPricingService from '@/services/orderPricingService';
import ShopPage from '@/pages/ShopPage';
import ProductDetailPage from '@/pages/ProductDetailPage';
import CartPage from '@/pages/CartPage';
import CheckoutPage from '@/pages/CheckoutPage';
import OrderConfirmationPage from '@/pages/OrderConfirmationPage';
import LanguageToggle from '@/components/common/LanguageToggle';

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

describe('Customer Experience Features A–F', () => {
  beforeEach(() => {
    localStorage.clear();
    useCartStore.getState().clearCart();
    useCartStore.getState().removeCoupon();
    useLanguageStore.getState().setLanguage('en');
    useAuthStore.setState({ user: null, isAdmin: false, loading: false, initialized: true });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('A. Guest Checkout & Firebase Phone OTP Enforcement', () => {
    it('allows guests into checkout without email/Google sign-in and requires Firebase OTP before placing order', async () => {
      const dreamCake = getProductById('cake-001')!;
      useCartStore.getState().addItem(dreamCake, 1);

      render(React.createElement(MemoryRouter, null, React.createElement(CheckoutPage)));

      // Guest checkout renders directly without login blocker
      expect(screen.getByText(/Guest Checkout Enabled/i)).toBeInTheDocument();
      const nameInput = screen.getByLabelText(/Your Full Name/i) as HTMLInputElement;
      const phoneInput = screen.getByLabelText(/Mobile Number/i) as HTMLInputElement;

      fireEvent.change(nameInput, { target: { value: 'Kavin Kumar' } });
      fireEvent.change(phoneInput, { target: { value: '9876543210' } });

      // Choose Pay at Counter so Razorpay gateway does not need opening
      fireEvent.click(screen.getByLabelText(/Pay at Kitchen Counter on Collection/i));

      // Attempt to submit before OTP verification -> blocked
      fireEvent.click(screen.getByRole('button', { name: /Confirm Pickup Order/i }));
      await waitFor(() => {
        expect(screen.getAllByText(/Verify your phone number with Firebase OTP/i).length).toBeGreaterThanOrEqual(2);
      });
    });

    it('completes guest order after Firebase Phone OTP verification without requiring email', async () => {
      const dreamCake = getProductById('cake-001')!;
      useCartStore.getState().addItem(dreamCake, 2);

      const mockFirebaseUser = {
        uid: 'firebase-phone-guest-123',
        phoneNumber: '+919876543210',
        displayName: 'Kavin Kumar',
        email: null,
        getIdToken: vi.fn().mockResolvedValue('mock-firebase-token'),
        getIdTokenResult: vi.fn().mockResolvedValue({ claims: {} }),
      } as any;

      const sendOtpSpy = vi
        .spyOn(phoneOtpService, 'sendCheckoutPhoneOtp')
        .mockResolvedValue({
          e164Phone: '+919876543210',
          confirmationResult: { confirm: vi.fn() } as any,
        });

      const confirmOtpSpy = vi
        .spyOn(phoneOtpService, 'confirmCheckoutPhoneOtp')
        .mockImplementation(async () => {
          useAuthStore.getState().setUser(mockFirebaseUser);
          return mockFirebaseUser;
        });

      const recalcSpy = vi
        .spyOn(orderPricingService, 'recalculateOrderBeforeConfirmation')
        .mockResolvedValue({
          verified: true,
          subtotal: 300,
          subtotalPaise: 30000,
          deliveryFee: 0,
          discount: 0,
          total: 300,
          amountPaise: 30000,
          couponCode: null,
        });

      render(React.createElement(MemoryRouter, null, React.createElement(CheckoutPage)));

      fireEvent.change(screen.getByLabelText(/Your Full Name/i), { target: { value: 'Kavin Kumar' } });
      fireEvent.change(screen.getByLabelText(/Mobile Number/i), { target: { value: '9876543210' } });

      fireEvent.click(screen.getByTestId('send-otp-button'));
      await waitFor(() => {
        expect(sendOtpSpy).toHaveBeenCalledWith('9876543210', 'checkout-recaptcha-container');
      });

      const otpInput = await screen.findByTestId('checkout-otp-input');
      fireEvent.change(otpInput, { target: { value: '123456' } });
      fireEvent.click(screen.getByTestId('verify-otp-button'));

      await waitFor(() => {
        expect(confirmOtpSpy).toHaveBeenCalled();
        expect(screen.getByText(/Phone Verified via Firebase OTP/i)).toBeInTheDocument();
      });

      fireEvent.click(screen.getByLabelText(/Pay at Kitchen Counter on Collection/i));
      fireEvent.click(screen.getByRole('button', { name: /Confirm Pickup Order/i }));

      await waitFor(() => {
        expect(recalcSpy).toHaveBeenCalled();
        expect(screen.getByText(/Fresh Bakes Reserved!/i)).toBeInTheDocument();
      });

      // B. Send order on WhatsApp button with wa.me link, order number, slot, total, directions, no auto-send claim
      const waLink = screen.getByRole('link', { name: /Send order on WhatsApp/i });
      const href = waLink.getAttribute('href') || '';
      expect(href.startsWith(`https://wa.me/${SHOP_WHATSAPP_NUMBER}?text=`)).toBe(true);
      const decoded = decodeURIComponent(href.split('?text=')[1]);
      expect(decoded).toContain('Order Number: YOYO-');
      expect(decoded).toContain('Pickup Date:');
      expect(decoded).toContain('Pickup Slot:');
      expect(decoded).toContain('Total: ₹300');
      expect(decoded).toContain(SHOP_DIRECTIONS_URL);
      expect(screen.getByText(/No message is sent automatically/i)).toBeInTheDocument();
    });

    it('prevents Customer B from viewing Customer A order on OrderConfirmationPage', async () => {
      const custAOrder: Order = {
        id: 'YOYO-PRIVATE-101',
        userId: 'cust-a-uid',
        verifiedPhone: '+919876543210',
        createdAt: new Date().toISOString(),
        customer: { name: 'Customer A', email: '', phone: '9876543210' },
        items: [{ id: 'cake-001', name: 'Dream Cake', price: 150, quantity: 1, category: 'Cakes' }],
        subtotal: 150,
        deliveryFee: 0,
        discount: 0,
        total: 150,
        fulfillment: 'pickup',
        orderStatus: 'confirmed',
        paymentStatus: 'paid',
        paymentMethod: 'Razorpay',
        scheduledDate: '2026-12-30',
        deliverySlot: 'Evening Celebration (5:00 PM – 9:00 PM)',
      };
      await saveOrder(custAOrder);

      // Sign in as Customer B
      useAuthStore.setState({
        user: { uid: 'cust-b-uid', phoneNumber: '+919000011111' } as any,
        isAdmin: false,
        loading: false,
        initialized: true,
      });

      render(
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/order/YOYO-PRIVATE-101'] },
          React.createElement(
            Routes,
            null,
            React.createElement(Route, { path: '/order/:id', element: React.createElement(OrderConfirmationPage) })
          )
        )
      );

      await waitFor(() => {
        expect(screen.getByText(/Order Not Found/i)).toBeInTheDocument();
      });
      expect(screen.queryByText(/Customer A/)).not.toBeInTheDocument();
    });
  });

  describe('B. WhatsApp Order Confirmation URL & OrderConfirmationPage', () => {
    it('builds shop wa.me URL with order number, pickup date, slot, total, and SHOP_DIRECTIONS_URL', async () => {
      const sampleOrder: Order = {
        id: 'YOYO-WA-202',
        userId: 'cust-wa-uid',
        verifiedPhone: '+919876543210',
        createdAt: new Date().toISOString(),
        customer: { name: 'Divya', email: '', phone: '9876543210' },
        items: [
          {
            id: 'cake-001',
            name: 'Dream Cake',
            price: 150,
            quantity: 2,
            category: 'Cakes',
            cakeMessages: ['Happy Bday A', 'Congrats B'],
          },
        ],
        subtotal: 300,
        deliveryFee: 0,
        discount: 30,
        total: 270,
        fulfillment: 'pickup',
        orderStatus: 'confirmed',
        paymentStatus: 'paid',
        paymentMethod: 'Razorpay',
        scheduledDate: '2026-12-31',
        deliverySlot: 'Evening Celebration (5:00 PM – 9:00 PM)',
      };

      const url = buildShopWhatsAppOrderUrl(sampleOrder);
      expect(url).toContain(`https://wa.me/${SHOP_WHATSAPP_NUMBER}?text=`);
      const text = decodeURIComponent(url.split('?text=')[1]);
      expect(text).toContain('YOYO-WA-202');
      expect(text).toContain('2026-12-31');
      expect(text).toContain('Evening Celebration (5:00 PM – 9:00 PM)');
      expect(text).toContain('Total: ₹270');
      expect(text).toContain('Happy Bday A');
      expect(text).toContain('Congrats B');
      expect(text).toContain(SHOP_DIRECTIONS_URL);

      await saveOrder(sampleOrder);
      useAuthStore.setState({
        user: { uid: 'cust-wa-uid', phoneNumber: '+919876543210' } as any,
        isAdmin: false,
        loading: false,
        initialized: true,
      });

      render(
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/order/YOYO-WA-202'] },
          React.createElement(
            Routes,
            null,
            React.createElement(Route, { path: '/order/:id', element: React.createElement(OrderConfirmationPage) })
          )
        )
      );

      await waitFor(() => {
        const waBtn = screen.getByRole('link', { name: /Send order on WhatsApp/i });
        expect(waBtn).toHaveAttribute('href', url);
      });
      expect(screen.getByText(/No message is sent automatically/i)).toBeInTheDocument();
    });
  });

  describe('C. Cake Details Above Add to Cart (No Guessing)', () => {
    it('shows weight, servings, egg status from existing data, and allergens directly above Add to Cart without inventing missing fields', () => {
      const dreamCake = PRODUCTS.find((p) => p.id === 'cake-001')!;
      const details = getProductDietaryDetails(dreamCake);
      expect(details.weight).toBeNull();
      expect(details.servings).toBeNull();
      expect(details.eggStatus).toBe('contains_egg_in_allergens');
      expect(details.allergens).toBe(dreamCake.allergens);

      render(
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/product/cake-001'] },
          React.createElement(
            Routes,
            null,
            React.createElement(Route, { path: '/product/:id', element: React.createElement(ProductDetailPage) })
          )
        )
      );

      const cakeDetailsBox = screen.getByTestId('cake-details-box');
      const addToCartBtn = screen.getByRole('button', { name: /^Add to Cart —/i });

      // Cake Details box precedes Add to Cart in DOM order
      expect(
        cakeDetailsBox.compareDocumentPosition(addToCartBtn) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();

      expect(cakeDetailsBox).toHaveTextContent('Weight');
      expect(cakeDetailsBox).toHaveTextContent('Servings');
      expect(cakeDetailsBox).toHaveTextContent('Not specified');
      expect(cakeDetailsBox).toHaveTextContent(/Contains Eggs \(per allergen data/i);
      expect(cakeDetailsBox).toHaveTextContent(dreamCake.allergens);
    });
  });

  describe('D & E. One-Tap Valid Offers, Shortfall Prompt & Per-Cake 30-Char Messages', () => {
    it('shows Add ₹X more to use CODE below minimum, only active valid codes as buttons, and edits separate 30-char cake messages with preview across Cart and Checkout', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-28T10:00:00.000Z'));
      try {
        const dreamCake = getProductById('cake-001')!; // ₹150
        useCartStore.getState().addItem(dreamCake, 1);

        const cartView = render(React.createElement(MemoryRouter, null, React.createElement(CartPage)));

        // At ₹150 on 28 Dec: all 3 active-window offers are below minimum (200, 300, 600); future festive codes hidden
        expect(screen.getByText('Add ₹50 more to use YOYO10')).toBeInTheDocument();
        expect(screen.getByText('Add ₹150 more to use FIRST50')).toBeInTheDocument();
        expect(screen.getByText('Add ₹450 more to use SWEET20')).toBeInTheDocument();
        expect(screen.queryByText(/NEWYEAR10/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/PONGAL15/i)).not.toBeInTheDocument();

        // Increase qty to 2 (₹300): YOYO10 and FIRST50 become clickable buttons, SWEET20 shows Add ₹300 more
        cartView.unmount();
        useCartStore.getState().updateQuantity('cake-001', 2);

        render(React.createElement(MemoryRouter, null, React.createElement(CartPage)));
        expect(screen.getByRole('button', { name: 'FIRST50 (₹50 OFF)' })).toBeInTheDocument();
        expect(screen.getByText('Add ₹300 more to use SWEET20')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'FIRST50 (₹50 OFF)' }));
        await waitFor(() => {
          expect(screen.getByText(/Promo "FIRST50" applied \(-₹50\)/i)).toBeInTheDocument();
        });

        // E. Two Dream Cakes get two separate cake message inputs capped at 30 chars + live previews
        const msg1Input = screen.getByTestId('cart-cake-message-cake-001-0') as HTMLInputElement;
        const msg2Input = screen.getByTestId('cart-cake-message-cake-001-1') as HTMLInputElement;

        fireEvent.change(msg1Input, { target: { value: 'Happy Birthday to My Dearest Friend!' } }); // 36 chars -> 30
        fireEvent.change(msg2Input, { target: { value: 'Congrats Rahul!' } });

        expect(msg1Input.value.length).toBe(30);
        expect(msg1Input.value).toBe('Happy Birthday to My Dearest F');
        expect(msg2Input.value).toBe('Congrats Rahul!');
        expect(screen.getByTestId('cart-cake-message-cake-001-0-preview')).toHaveTextContent(
          'Happy Birthday to My Dearest F'
        );
        expect(screen.getByTestId('cart-cake-message-cake-001-1-preview')).toHaveTextContent(
          'Congrats Rahul!'
        );

        cleanup();

        // Verify both independent messages remain editable in CheckoutPage and update store
        render(React.createElement(MemoryRouter, null, React.createElement(CheckoutPage)));
        const chkMsg1 = screen.getByTestId('checkout-cake-message-cake-001-0') as HTMLInputElement;
        const chkMsg2 = screen.getByTestId('checkout-cake-message-cake-001-1') as HTMLInputElement;
        expect(chkMsg1.value).toBe('Happy Birthday to My Dearest F');
        expect(chkMsg2.value).toBe('Congrats Rahul!');

        fireEvent.change(chkMsg2, { target: { value: 'Edited in Checkout' } });
        expect(useCartStore.getState().items[0].cakeMessages).toEqual([
          'Happy Birthday to My Dearest F',
          'Edited in Checkout',
        ]);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('F. Tamil and English Bilingual Toggle with Persistence', () => {
    it('switches UI text across Menu, Cart, Checkout, and Confirmation and remembers choice in localStorage', async () => {
      render(React.createElement(LanguageToggle));

      fireEvent.click(screen.getByRole('button', { name: 'தமிழ்' }));
      expect(useLanguageStore.getState().language).toBe('ta');
      expect(localStorage.getItem('yoyo-cakes-language')).toContain('"ta"');
      cleanup();

      // Menu renders in Tamil
      render(React.createElement(MemoryRouter, null, React.createElement(ShopPage)));
      expect(screen.getByText('கைவினை கேக்குகள் மற்றும் இனிப்புகள்')).toBeInTheDocument();
      cleanup();

      // Cart renders in Tamil including shortfall text
      const dreamCake = getProductById('cake-001')!;
      useCartStore.getState().addItem(dreamCake, 1);
      render(React.createElement(MemoryRouter, null, React.createElement(CartPage)));
      expect(screen.getByRole('heading', { name: 'பொருட்கள் கூடை' })).toBeInTheDocument();
      expect(screen.getByText('YOYO10 பயன்படுத்த இன்னும் ₹50 சேர்க்கவும்')).toBeInTheDocument();
      cleanup();

      // Checkout renders in Tamil
      render(React.createElement(MemoryRouter, null, React.createElement(CheckoutPage)));
      expect(screen.getByText('நேரில் பெறும் ஆர்டர் செக்அவுட்')).toBeInTheDocument();
      cleanup();

      // Confirmation renders in Tamil including Send order on WhatsApp
      const order: Order = {
        id: 'YOYO-TA-100',
        userId: 'ta-cust',
        createdAt: new Date().toISOString(),
        customer: { name: 'அருண்', email: '', phone: '9876543210' },
        items: [{ id: 'cake-001', name: 'Dream Cake', price: 150, quantity: 1, category: 'Cakes' }],
        subtotal: 150,
        deliveryFee: 0,
        discount: 0,
        total: 150,
        fulfillment: 'pickup',
        orderStatus: 'confirmed',
        paymentStatus: 'paid',
        paymentMethod: 'Razorpay',
      };
      await saveOrder(order);
      useAuthStore.setState({ user: { uid: 'ta-cust' } as any });

      render(
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/order/YOYO-TA-100'] },
          React.createElement(
            Routes,
            null,
            React.createElement(Route, { path: '/order/:id', element: React.createElement(OrderConfirmationPage) })
          )
        )
      );

      await waitFor(() => {
        expect(screen.getByRole('link', { name: 'வாட்ஸ்அப்பில் ஆர்டரை அனுப்பு' })).toBeInTheDocument();
      });
    });
  });
});
