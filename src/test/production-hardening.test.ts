import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import {
  createVerifiedRazorpayOrderOnServer,
  recalculateOrderBeforeConfirmation,
} from '@/services/orderPricingService';
import { getProductById } from '@/data/products';

describe('Production Hardening, Secret Hygiene & Offline Resilience', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('contains zero hardcoded Razorpay secrets or leaked keys across app, server, functions, and .env.example', () => {
    const repoRoot = path.resolve(import.meta.dirname, '../..');
    const filesToCheck = [
      path.join(repoRoot, '.env.example'),
      path.join(repoRoot, 'src/firebase.ts'),
      path.join(repoRoot, 'src/lib/razorpay.ts'),
      path.join(repoRoot, 'functions/src/index.ts'),
      path.join(repoRoot, 'functions/src/seed.ts'),
      path.join(repoRoot, 'server/src/firebaseAdmin.ts'),
      path.join(repoRoot, 'server/src/services/razorpayService.ts'),
    ];

    const leakedPatterns = [
      'C4UeCUB' + '2rlwuLftJ3cbvZtwt',
      'rzp_test_' + 'TqdFLu86McgUpk',
      'AIzaSy' + 'DgRMJkxuxWw10EHaINvVXyR8ltRLM5wCs',
    ];
    const secretRegexes = [
      /\brzp_(live|test)_(?!your_)[A-Za-z0-9]{10,}\b/,
      /\bAIza[0-9A-Za-z_-]{25,}\b/,
    ];

    for (const filePath of filesToCheck) {
      const content = fs.readFileSync(filePath, 'utf8');
      for (const secret of leakedPatterns) {
        expect(content, `${path.basename(filePath)} must not contain leaked token`).not.toContain(secret);
      }
      for (const rx of secretRegexes) {
        expect(content, `${path.basename(filePath)} must not match ${rx}`).not.toMatch(rx);
      }
    }

    const envExample = fs.readFileSync(path.join(repoRoot, '.env.example'), 'utf8');
    expect(envExample).toContain('firebase functions:config:set');
    expect(envExample).toContain('your_razorpay_key_secret');
  });

  it('configures vercel.json /api proxy consistently and never defaults API_BASE_URL to broken yoyo-cakes.onrender.com', async () => {
    const repoRoot = path.resolve(import.meta.dirname, '../..');
    const vercelConfig = JSON.parse(fs.readFileSync(path.join(repoRoot, 'vercel.json'), 'utf8'));
    const renderYaml = fs.readFileSync(path.join(repoRoot, 'render.yaml'), 'utf8');

    expect(vercelConfig.rewrites[0]).toEqual({
      source: '/api/(.*)',
      destination: 'https://yoyo-cakes-api.onrender.com/api/$1',
    });
    expect(vercelConfig.rewrites[1]).toEqual({
      source: '/(.*)',
      destination: '/index.html',
    });
    expect(renderYaml).toContain('name: yoyo-cakes-api');
    expect(renderYaml).toContain('healthCheckPath: /api/health');
    expect(renderYaml).toContain('--include=dev');

    vi.resetModules();
    vi.stubEnv('VITE_API_BASE_URL', '');
    vi.stubEnv('VITE_API_URL', '');
    const { API_BASE_URL } = await import('@/services/deliveryService');
    expect(API_BASE_URL).toBe('');
  });

  it('initializes Firebase module safely without throwing even when VITE_FIREBASE_* env vars are absent', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_FIREBASE_API_KEY', '');
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', '');
    vi.stubEnv('VITE_FIREBASE_APP_ID', '');
    vi.stubEnv('VITE_FIREBASE_DATABASE_URL', '');
    vi.stubEnv('VITE_FIREBASE_STORAGE_BUCKET', '');

    const fb = await import('@/firebase');
    expect(fb.isFirebaseConfigured).toBe(false);
    expect(fb.app).toBeNull();
    expect(fb.auth).toBeNull();
    expect(fb.db).toBeNull();
    expect(fb.rtdb).toBeNull();
    expect(fb.storage).toBeNull();
  });

  it('recalculates counter pickup orders offline cleanly even when Render returns 404 HTML', async () => {
    const cake = getProductById('cake-001')!; // ₹150
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response('<!DOCTYPE html><html><body>404 Not Found</body></html>', {
        status: 404,
        headers: { 'Content-Type': 'text/html' },
      })
    ) as typeof fetch;

    const result = await recalculateOrderBeforeConfirmation({
      items: [{ product: cake, quantity: 3 }],
      couponCode: 'YOYO10',
    });

    expect(result.verified).toBe(false);
    expect(result.subtotal).toBe(450);
    expect(result.discount).toBe(45);
    expect(result.total).toBe(405);
    expect(result.amountPaise).toBe(40500);
  });

  it('returns clear user-facing errors when Razorpay backend is offline or missing credentials', async () => {
    const cake = getProductById('cake-001')!;

    // 1. Server returns 503 RazorpayNotConfigured
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: 'RazorpayNotConfigured',
          message: 'Razorpay server credentials are missing.',
        }),
        { status: 503, headers: { 'Content-Type': 'application/json' } }
      )
    ) as typeof fetch;

    const { SHOP_NAME, SHOP_ADDRESS } = await import('@/config/addresses');
    await expect(
      createVerifiedRazorpayOrderOnServer({
        items: [{ product: cake, quantity: 1 }],
        customer: { name: 'Asha', email: '', phone: '9876543210' },
        pickupLocation: { name: SHOP_NAME, address: SHOP_ADDRESS },
      })
    ).rejects.toThrow(/Pay at Kitchen Counter/i);

    // 2. Request times out (AbortError) while backend hibernates
    const abortErr = new Error('The operation was aborted.');
    abortErr.name = 'AbortError';
    globalThis.fetch = vi.fn().mockRejectedValue(abortErr) as typeof fetch;

    await expect(
      createVerifiedRazorpayOrderOnServer({
        items: [{ product: cake, quantity: 1 }],
        customer: { name: 'Asha', email: '', phone: '9876543210' },
        pickupLocation: { name: SHOP_NAME, address: SHOP_ADDRESS },
      })
    ).rejects.toThrow(/offline|waking up/i);
  });

  it('reports clear error in openRazorpayCheckout when no public key is configured', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_RAZORPAY_KEY_ID', '');
    const { openRazorpayCheckout: openCheckoutWithoutEnv } = await import('@/lib/razorpay');

    const onError = vi.fn();
    await openCheckoutWithoutEnv({
      amountPaise: 15000,
      razorpayOrderId: 'order_demo_123',
      keyId: '',
      orderId: 'YOYO-123',
      customerName: 'Asha',
      customerEmail: '',
      customerPhone: '9876543210',
      onSuccess: vi.fn(),
      onError,
    });

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toMatch(/not configured/i);
  });

  it('completes local Checkout end-to-end in Demo Mode without real Firebase or Razorpay credentials', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_FIREBASE_API_KEY', '');
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', '');
    vi.stubEnv('VITE_FIREBASE_APP_ID', '');
    vi.stubEnv('VITE_RAZORPAY_KEY_ID', '');
    vi.stubEnv('VITE_API_BASE_URL', '');

    const { useCartStore } = await import('@/stores/cartStore');
    const { useAuthStore } = await import('@/stores/authStore');
    const { getProductById: loadProd } = await import('@/data/products');
    const { default: CheckoutPageDemo } = await import('@/pages/CheckoutPage');

    localStorage.clear();
    useAuthStore.setState({ user: null, isAdmin: false, loading: false, initialized: true });
    useCartStore.getState().clearCart();
    useCartStore.getState().addItem(loadProd('cake-001')!, 2);

    // Simulate offline Render backend returning 404
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response('Not Found', { status: 404 })
    ) as typeof fetch;

    render(React.createElement(MemoryRouter, null, React.createElement(CheckoutPageDemo)));

    fireEvent.change(screen.getByLabelText(/Your Full Name/i), { target: { value: 'Meena' } });
    fireEvent.change(screen.getByLabelText(/Mobile Number/i), { target: { value: '9876543210' } });

    const demoBtn = await screen.findByTestId('demo-otp-bypass-button');
    fireEvent.click(demoBtn);

    fireEvent.click(screen.getByRole('button', { name: /Confirm Pickup Order/i }));

    await waitFor(() => {
      expect(screen.getByText(/Fresh Bakes Reserved!/i)).toBeInTheDocument();
    });
  });
});
