import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { PRODUCTS, getCategoryFallbackImage } from '@/data/products';
import { getWhatsAppDispatchLink, type Order } from '@/lib/orders';
import { confirmCheckoutPhoneOtp } from '@/services/phoneOtpService';
import { useAuthStore } from '@/stores/authStore';
import { useCartStore } from '@/stores/cartStore';
import ProductDetailPage from '@/pages/ProductDetailPage';
import AccountPage from '@/pages/AccountPage';
import WishlistPage from '@/pages/WishlistPage';
import OrderConfirmationPage from '@/pages/OrderConfirmationPage';
import AboutPage from '@/pages/AboutPage';
import ContactPage from '@/pages/ContactPage';
import FAQPage from '@/pages/FAQPage';
import PolicyPage from '@/pages/PolicyPage';
import LiveTrackingPage from '@/pages/LiveTrackingPage';
import NotFoundPage from '@/pages/NotFoundPage';
import ErrorBoundary from '@/components/common/ErrorBoundary';

describe('Full-Site Multi-Perspective Verification', () => {
  beforeEach(() => {
    localStorage.clear();
    useCartStore.setState({
      items: [],
      savedItems: [],
      appliedCouponCode: null,
      appliedDiscount: 0,
      appliedOfferSnapshot: null,
      couponNotice: null,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('ensures every catalog image and resolved fallback category image exists in public/', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    for (const product of PRODUCTS) {
      const rel = product.image.replace(/^\//, '');
      expect(fs.existsSync(path.join(publicDir, rel)), `Missing image: ${product.image}`).toBe(true);
      const catImg = getCategoryFallbackImage(product.categorySlug).replace(/^\//, '');
      expect(fs.existsSync(path.join(publicDir, catImg)), `Missing category fallback: ${catImg}`).toBe(true);
    }

    // Check ambiguous/punctuated category strings map to real files
    const labels = [
      'Cakes',
      'Signature Cakes',
      'Tiramisu & Desserts',
      'Mini Jar Cakes',
      'Tea Cakes & Pies',
      'Brownies',
      'Accessories',
      undefined,
    ];
    for (const label of labels) {
      const resolved = getCategoryFallbackImage(label).replace(/^\//, '');
      expect(fs.existsSync(path.join(publicDir, resolved)), `Broken category fallback for ${label}: ${resolved}`).toBe(
        true
      );
    }
  });

  it('ProductDetailPage combo add-on uses an existing image asset without referencing missing candles.jpg', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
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

    fireEvent.click(screen.getByRole('button', { name: /Add both to Cart/i }));
    const candleItem = useCartStore.getState().items.find((i) => i.product.id === 'addon-candles');
    expect(candleItem).toBeDefined();
    expect(candleItem!.product.image).not.toContain('candles.jpg');
    const rel = candleItem!.product.image.replace(/^\//, '');
    expect(fs.existsSync(path.join(publicDir, rel))).toBe(true);
  });

  it('refreshes the Firebase ID token after confirmCheckoutPhoneOtp so Firestore rules see phone_number claim immediately', async () => {
    const getIdToken = vi.fn().mockResolvedValue('fresh-jwt-token');
    const mockUser = { uid: 'otp-user-1', phoneNumber: '+919876543210', getIdToken };
    const confirmationResult = {
      verificationId: 'vid-1',
      confirm: vi.fn().mockResolvedValue({ user: mockUser }),
    } as any;

    const returnedUser = await confirmCheckoutPhoneOtp(confirmationResult, '123456');
    expect(returnedUser.uid).toBe('otp-user-1');
    expect(getIdToken).toHaveBeenCalledWith(true);
    expect(useAuthStore.getState().user?.uid).toBe('otp-user-1');
  });

  it('getWhatsAppDispatchLink uses current shop hotline instead of legacy Chennai number', () => {
    const sampleOrder: Order = {
      id: 'YOYO-TEST1',
      createdAt: new Date().toISOString(),
      customer: { name: 'Asha', email: '', phone: '9876543210' },
      items: [{ id: 'cake-001', name: 'Dream Cake', price: 150, quantity: 1, category: 'Cakes' }],
      subtotal: 150,
      deliveryFee: 0,
      discount: 0,
      total: 150,
      fulfillment: 'pickup',
      orderStatus: 'ready',
      paymentStatus: 'paid',
      paymentMethod: 'Razorpay',
    };

    const url = getWhatsAppDispatchLink(sampleOrder);
    expect(decodeURIComponent(url)).toContain('+91 84288 55444');
    expect(decodeURIComponent(url)).not.toContain('98401 23456');
  });

  it('AccountPage prompts unauthenticated visitors to sign in and uses Pickup Customer copy when signed in', async () => {
    useAuthStore.setState({ user: null, isAdmin: false, loading: false, initialized: true, error: null });
    render(React.createElement(MemoryRouter, null, React.createElement(AccountPage)));
    expect(screen.getByRole('heading', { name: /Sign in to View Orders/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Track Order ID/i })).toBeInTheDocument();

    cleanup();

    localStorage.setItem(
      'yoyo_cakes_orders',
      JSON.stringify([
        {
          id: 'YOYO-ACC-1',
          userId: 'cust-1',
          verifiedPhone: '+919876543210',
          createdAt: new Date().toISOString(),
          customer: { name: 'Divya', email: 'divya@example.com', phone: '+91 98765 43210' },
          items: [{ id: 'tiramisu-001', name: 'Classic Tiramisu', price: 250, quantity: 1, category: 'Tiramisu & Desserts' }],
          subtotal: 250,
          deliveryFee: 0,
          discount: 0,
          total: 250,
          fulfillment: 'pickup',
          orderStatus: 'confirmed',
          paymentStatus: 'pending',
          paymentMethod: 'Pay on Pickup Counter',
        },
      ])
    );

    useAuthStore.setState({
      user: { uid: 'cust-1', displayName: 'Divya', email: 'divya@example.com', phoneNumber: '+919876543210' } as any,
      isAdmin: false,
      loading: false,
      initialized: true,
      error: null,
    });

    render(React.createElement(MemoryRouter, { initialEntries: ['/account'] }, React.createElement(AccountPage)));
    await waitFor(() => {
      expect(screen.getByText('YOYO-ACC-1')).toBeInTheDocument();
    });
    expect(screen.getByText('Pickup Customer')).toBeInTheDocument();
    expect(screen.queryByText('Ship To')).toBeNull();
  });

  it('renders static informational pages, WishlistPage, OrderConfirmationPage fallback, and ErrorBoundary cleanly', async () => {
    const pages = [
      { route: '/wishlist', el: React.createElement(WishlistPage) },
      { route: '/about', el: React.createElement(AboutPage) },
      { route: '/contact', el: React.createElement(ContactPage) },
      { route: '/faq', el: React.createElement(FAQPage) },
      { route: '/privacy-policy', el: React.createElement(PolicyPage) },
      { route: '/terms', el: React.createElement(PolicyPage) },
      { route: '/pickup-policy', el: React.createElement(PolicyPage) },
      { route: '/track', el: React.createElement(LiveTrackingPage) },
      { route: '/missing-route', el: React.createElement(NotFoundPage) },
    ];

    for (const p of pages) {
      const { container } = render(
        React.createElement(MemoryRouter, { initialEntries: [p.route] }, p.el)
      );
      expect(container.firstChild).not.toBeNull();
      cleanup();
    }

    // OrderConfirmationPage missing ID fallback (waits for async getOrderById resolution)
    render(
      React.createElement(
        MemoryRouter,
        { initialEntries: ['/order/NONEXISTENT'] },
        React.createElement(
          Routes,
          null,
          React.createElement(Route, { path: '/order/:id', element: React.createElement(OrderConfirmationPage) })
        )
      )
    );
    expect(await screen.findByRole('heading', { name: /Order Not Found/i })).toBeInTheDocument();
    cleanup();

    // ErrorBoundary fallback on child throw
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    function Boom(): React.ReactElement {
      throw new Error('Test boom');
    }
    try {
      render(
        React.createElement(
          ErrorBoundary,
          null,
          React.createElement(Boom)
        )
      );
      expect(screen.getByText(/Something Needs a Fresh Bake/i)).toBeInTheDocument();
    } finally {
      consoleSpy.mockRestore();
    }
  });
});
