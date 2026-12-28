import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, cleanup, act, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  SegmentedOtpInput,
  HoldToConfirmButton,
  ProgressMorphButton,
  LiquidHeart,
  VerifiedScallopedBadge,
} from '@/components/common/MicroInteractions';
import ShopPage from '@/pages/ShopPage';
import LoginPage from '@/pages/LoginPage';
import MobileAppInstallBanner from '@/components/common/MobileAppInstallBanner';
import { useLanguageStore } from '@/stores/languageStore';
import { useAuthStore } from '@/stores/authStore';

describe('Video UI Micro-Interactions & Auth/Map Enhancements', () => {
  beforeEach(() => {
    localStorage.clear();
    useLanguageStore.getState().setLanguage('en');
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it('SegmentedOtpInput displays 6 digit boxes, shakes on error, and shows resend timer', () => {
    const onChange = vi.fn();
    const { container } = render(
      React.createElement(SegmentedOtpInput, {
        value: '123',
        onChange,
        placeholder: 'Enter 6-digit OTP',
        hasError: true,
        resendSeconds: 24,
        testId: 'otp-test-input',
      })
    );

    const input = screen.getByTestId('otp-test-input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '12ab3456' } });
    expect(onChange).toHaveBeenCalledWith('123456');

    expect(container.querySelector('.animate-shake')).not.toBeNull();
    expect(screen.getByText(/Resend code in/i)).toHaveTextContent('24s');
  });

  it('HoldToConfirmButton drains back on early release and confirms only after holdDurationMs', () => {
    vi.useFakeTimers();
    let nowMs = 1000;
    const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
    const rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) =>
        window.setTimeout(() => cb(nowMs), 16) as unknown as number
      );
    const cancelSpy = vi
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation((id: number) => window.clearTimeout(id));

    const onConfirm = vi.fn();
    try {
      render(
        React.createElement(HoldToConfirmButton, {
          onConfirm,
          holdDurationMs: 600,
          label: 'Clear all items',
          holdingLabel: 'Hold to clear...',
        })
      );

      const btn = screen.getByRole('button', { name: /Clear all items/i });

      // Early release after 200ms should not trigger confirmation
      fireEvent.pointerDown(btn);
      act(() => {
        nowMs = 1200;
        vi.advanceTimersByTime(16);
      });
      fireEvent.pointerUp(btn);
      expect(onConfirm).not.toHaveBeenCalled();

      // Holding full 600ms triggers confirmation
      fireEvent.pointerDown(btn);
      act(() => {
        nowMs = 1900;
        vi.advanceTimersByTime(32);
      });
      expect(onConfirm).toHaveBeenCalledTimes(1);
    } finally {
      perfSpy.mockRestore();
      rafSpy.mockRestore();
      cancelSpy.mockRestore();
    }
  });

  it('ProgressMorphButton morphs to pill spinner and VerifiedScallopedBadge pops', () => {
    const { rerender } = render(
      React.createElement(
        ProgressMorphButton,
        { loading: false, loadingLabel: 'Processing...' },
        'Confirm Pickup Order'
      )
    );
    const idleBtn = screen.getByRole('button', { name: 'Confirm Pickup Order' });
    expect(idleBtn).not.toBeDisabled();

    rerender(
      React.createElement(
        ProgressMorphButton,
        { loading: true, loadingLabel: 'Processing...' },
        'Confirm Pickup Order'
      )
    );
    const loadingBtn = screen.getByRole('button', { name: /Processing/i });
    expect(loadingBtn).toBeDisabled();
    expect(loadingBtn.className).toContain('rounded-full');

    const { container } = render(React.createElement(VerifiedScallopedBadge, { size: 48 }));
    expect(container.querySelector('.animate-verified-pop')).not.toBeNull();
  });

  it('LiquidHeart activates liquid slosh wave only when filled', () => {
    const { container, rerender } = render(React.createElement(LiquidHeart, { filled: false }));
    expect(container.querySelector('.animate-liquid-slosh')).toBeNull();

    rerender(React.createElement(LiquidHeart, { filled: true }));
    expect(container.querySelector('.animate-liquid-slosh')).not.toBeNull();
  });

  it('ShopPage filters products with Max Price Cap slider and Bestsellers Toggle Squash switch', () => {
    render(
      React.createElement(MemoryRouter, { initialEntries: ['/shop'] }, React.createElement(ShopPage))
    );

    const slider = screen.getByLabelText('Maximum price cap slider') as HTMLInputElement;
    expect(slider.value).toBe('300');

    fireEvent.change(slider, { target: { value: '100' } });
    expect(screen.getByText('Up to ₹100')).toBeInTheDocument();

    // Tiramisu ₹300 should be filtered out under ₹100 cap, whereas Brownie ₹50 stays
    expect(screen.queryByText('Chocolate Tiramisu')).not.toBeInTheDocument();
    expect(screen.getByText('Brownie')).toBeInTheDocument();
  });

  it('MobileAppInstallBanner anchors cleanly at bottom without overlapping Navbar header', () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation(() => ({
      matches: false,
      media: '',
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      render(React.createElement(MobileAppInstallBanner));
      act(() => {
        const evt = new Event('beforeinstallprompt');
        Object.assign(evt, { prompt: vi.fn(), userChoice: Promise.resolve({ outcome: 'dismissed' }) });
        window.dispatchEvent(evt);
      });

      const banner = screen.getByLabelText('Install mobile application');
      expect(banner.className).toContain('bottom-20');
      expect(banner.className).toContain('sm:bottom-5');
      expect(banner.className).toContain('z-[60]');
      expect(banner.className).not.toContain('top-4');
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('LoginPage morphs in-place with Motion ribbons, Bezier wave path, brand headlines, preserved inputs, and theme-color sync', async () => {
    const metaTag = document.createElement('meta');
    metaTag.setAttribute('name', 'theme-color');
    metaTag.setAttribute('content', '#FFF8F0');
    document.head.appendChild(metaTag);

    useAuthStore.setState({ user: null, isAdmin: false, loading: false, initialized: true, error: null });
    const view = render(
      React.createElement(MemoryRouter, { initialEntries: ['/login'] }, React.createElement(LoginPage))
    );

    try {
      // Initial Login state
      expect(screen.getByRole('heading', { name: 'Welcome Back' })).toBeInTheDocument();
      expect(screen.getByText('Pick up right where your cravings left off.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument();
      expect(screen.queryByTestId('liquid-wave-ribbons')).toBeNull();
      expect(metaTag.getAttribute('content')).toBe('#6A4636');

      // Enter email/password before morphing so we can assert they remain mounted and preserved
      const emailInput = screen.getByLabelText('Email') as HTMLInputElement;
      const passwordInput = screen.getByLabelText('Password') as HTMLInputElement;
      fireEvent.change(emailInput, { target: { value: 'sweet@yoyocakes.in' } });
      fireEvent.change(passwordInput, { target: { value: 'cocoa123' } });

      // Morph in-place to Sign Up
      fireEvent.click(screen.getByRole('button', { name: 'Sign up' }));
      await waitFor(() => {
        expect(screen.getByRole('heading', { name: /Create Your Sweet Account/i })).toBeInTheDocument();
      });
      expect(screen.getByTestId('liquid-wave-ribbons')).toBeInTheDocument();
      expect(screen.getByLabelText('Full name')).toBeInTheDocument();
      expect(screen.getByLabelText('Confirm password')).toBeInTheDocument();
      expect(emailInput.value).toBe('sweet@yoyocakes.in');
      expect(passwordInput.value).toBe('cocoa123');
      expect(screen.getByRole('button', { name: 'Create account' })).toBeInTheDocument();
      expect(metaTag.getAttribute('content')).toBe('#B08463');

      // Reverse morph back via Back chevron
      fireEvent.click(screen.getByRole('button', { name: 'Back to Log in' }));
      await waitFor(() => {
        expect(screen.getByRole('heading', { name: 'Welcome Back' })).toBeInTheDocument();
      });
      expect(emailInput.value).toBe('sweet@yoyocakes.in');
      expect(metaTag.getAttribute('content')).toBe('#6A4636');

      // In-place Forgot password mode (replaces dead /forgot-password route)
      fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
      await waitFor(() => {
        expect(screen.getByRole('heading', { name: 'Reset Password' })).toBeInTheDocument();
      });
      expect(screen.getByRole('button', { name: 'Send reset code link' })).toBeInTheDocument();

      view.unmount();
      expect(metaTag.getAttribute('content')).toBe('#FFF8F0');
    } finally {
      metaTag.remove();
    }
  });

  it('LoginPage skips sweeping ribbon layers when prefers-reduced-motion is enabled', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    useAuthStore.setState({ user: null, isAdmin: false, loading: false, initialized: true, error: null });
    render(React.createElement(MemoryRouter, { initialEntries: ['/login'] }, React.createElement(LoginPage)));

    try {
      fireEvent.click(screen.getByRole('button', { name: 'Sign up' }));
      await waitFor(() => {
        expect(screen.getByRole('heading', { name: /Create Your Sweet Account/i })).toBeInTheDocument();
      });
      expect(screen.queryByTestId('liquid-wave-ribbons')).toBeNull();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});
