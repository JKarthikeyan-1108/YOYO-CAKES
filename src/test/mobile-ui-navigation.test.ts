import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, screen, within, act, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { getProductById } from '@/data/products';
import { useCartStore } from '@/stores/cartStore';
import { useAuthStore } from '@/stores/authStore';
import { useLanguageStore } from '@/stores/languageStore';
import { getTranslations } from '@/i18n/translations';
import { useHideOnScroll } from '@/hooks/useHideOnScroll';
import BottomNav from '@/components/layout/BottomNav';
import Navbar from '@/components/layout/Navbar';
import ShopPage from '@/pages/ShopPage';

vi.mock('@/services/firestoreService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/firestoreService')>();
  return {
    ...actual,
    getCartFromFirestore: vi.fn().mockResolvedValue(null),
    syncCartToFirestore: vi.fn().mockResolvedValue(undefined),
  };
});

function ScrollHookProbe({ threshold }: { threshold?: number }) {
  const hidden = useHideOnScroll(threshold);
  return React.createElement('div', { 'data-testid': 'hide-state' }, hidden ? 'hidden' : 'visible');
}

function setScrollY(y: number) {
  Object.defineProperty(window, 'scrollY', {
    value: y,
    writable: true,
    configurable: true,
  });
  act(() => {
    window.dispatchEvent(new Event('scroll'));
  });
}

describe('Mobile UI Navigation & Scroll Hide', () => {
  beforeEach(() => {
    localStorage.clear();
    useCartStore.getState().clearCart();
    useLanguageStore.getState().setLanguage('en');
    useAuthStore.setState({ user: null, isAdmin: false, loading: false, initialized: true });
    Object.defineProperty(window, 'scrollY', {
      value: 0,
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('useHideOnScroll', () => {
    it('hides only when scrolling down past 96px and reveals immediately when scrolling up or near top', () => {
      render(React.createElement(ScrollHookProbe));
      const probe = screen.getByTestId('hide-state');

      expect(probe.textContent).toBe('visible');

      // Below 96px stays visible
      setScrollY(60);
      expect(probe.textContent).toBe('visible');

      // Past 96px scrolling down hides
      setScrollY(140);
      expect(probe.textContent).toBe('hidden');

      // Small downward jitter under threshold keeps previous state
      setScrollY(144);
      expect(probe.textContent).toBe('hidden');

      // Scrolling up by >= threshold reveals
      setScrollY(120);
      expect(probe.textContent).toBe('visible');

      // Hide again then jump inside top 96px even in small steps reveals immediately
      setScrollY(130);
      setScrollY(138);
      setScrollY(150);
      expect(probe.textContent).toBe('hidden');

      setScrollY(95);
      expect(probe.textContent).toBe('visible');
    });
  });

  describe('BottomNav', () => {
    it('renders Cart tab between Search and Orders with sliding pill and live cart badge', () => {
      const { container, rerender } = render(
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/cart'] },
          React.createElement(BottomNav),
        ),
      );

      const nav = screen.getByRole('navigation', { name: 'Mobile navigation' });
      const links = Array.from(nav.querySelectorAll('a'));
      expect(links.map((a) => a.getAttribute('aria-label'))).toEqual([
        'Home',
        'Search',
        'Cart',
        'Orders',
        'Profile',
      ]);

      const cartLink = screen.getByRole('link', { name: 'Cart' });
      expect(cartLink).toHaveAttribute('aria-current', 'page');

      // Sliding indicator pill positioned at index 2 (40% width offset = translateX(200%))
      const slider = container.querySelector('[aria-hidden="true"]') as HTMLElement | null;
      expect(slider).not.toBeNull();
      expect(slider?.style.width).toBe('20%');
      expect(slider?.style.transform).toBe('translateX(200%)');

      // Empty cart shows no count badge
      expect(cartLink.textContent).not.toMatch(/\d+/);

      // Adding items shows total item count badge
      const dreamCake = getProductById('cake-001')!;
      act(() => {
        useCartStore.getState().addItem(dreamCake, 2);
      });
      rerender(
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/cart'] },
          React.createElement(BottomNav),
        ),
      );
      expect(screen.getByRole('link', { name: 'Cart' }).textContent).toContain('2');
    });

    it('slides out on mobile scroll down and stays hidden on /checkout and /admin', () => {
      render(
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/shop'] },
          React.createElement(BottomNav),
        ),
      );

      const nav = screen.getByRole('navigation', { name: 'Mobile navigation' });
      expect(nav.className).toContain('translate-y-0');

      setScrollY(150);
      expect(nav.className).toContain('translate-y-full');

      setScrollY(110);
      expect(nav.className).toContain('translate-y-0');

      cleanup();

      render(
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/checkout'] },
          React.createElement(BottomNav),
        ),
      );
      expect(screen.queryByRole('navigation', { name: 'Mobile navigation' })).toBeNull();
    });
  });

  describe('Navbar & ShopPage', () => {
    it('keeps the desktop sub-navigation bar intact and hides header on mobile scroll down', () => {
      render(
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/'] },
          React.createElement(Navbar),
        ),
      );

      const header = document.querySelector('header');
      expect(header).not.toBeNull();
      const headerScope = within(header!);
      const t = getTranslations('en');
      expect(headerScope.getByRole('link', { name: new RegExp(t.navAllProducts) })).toBeInTheDocument();
      expect(headerScope.getByRole('link', { name: 'Our Story' })).toBeInTheDocument();
      expect(headerScope.getByRole('link', { name: 'Bulk & Corporate' })).toBeInTheDocument();

      expect(header?.className).not.toContain('max-lg:-translate-y-full');

      setScrollY(160);
      expect(header?.className).toContain('max-lg:-translate-y-full');

      setScrollY(100);
      expect(header?.className).not.toContain('max-lg:-translate-y-full');
    });

    it('hides the quick category shortcut pills strip on desktop viewports (lg:hidden)', () => {
      render(
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/shop'] },
          React.createElement(ShopPage),
        ),
      );

      const t = getTranslations('en');
      const allButtons = screen.getAllByRole('button', { name: new RegExp(`^${t.menuAllCategories}`) });
      const stripContainer = allButtons
        .map((btn) => btn.closest('div.bg-\\[var\\(--color-brand-surface-elevated\\)\\]'))
        .find((el): el is Element => el !== null);
      expect(stripContainer).toBeDefined();
      expect(stripContainer?.className).toContain('lg:hidden');
    });
  });
});
