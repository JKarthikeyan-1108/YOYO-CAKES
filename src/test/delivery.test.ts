import { describe, it, expect } from 'vitest';
import {
  calculateHaversineDistanceKm,
  FALLBACK_DELIVERY_SETTINGS,
  calculateLocalServiceability,
} from '../services/deliveryService';
import { SHOP_LOCATION } from '../config/addresses';

describe('GPS Delivery Address & Serviceability Engine', () => {
  it('uses centralized SHOP_LOCATION and calculates Haversine straight-line distance', () => {
    expect(FALLBACK_DELIVERY_SETTINGS.latitude).toBe(SHOP_LOCATION.lat);
    expect(FALLBACK_DELIVERY_SETTINGS.longitude).toBe(SHOP_LOCATION.lng);

    // ~0.1 degrees north (~11.1 km straight-line distance)
    const distanceKm = calculateHaversineDistanceKm(
      SHOP_LOCATION.lat,
      SHOP_LOCATION.lng,
      SHOP_LOCATION.lat + 0.1,
      SHOP_LOCATION.lng
    );

    expect(distanceKm).toBeGreaterThan(10.5);
    expect(distanceKm).toBeLessThan(11.5);
  });

  it('marks location as serviceable within configured radius using straight-line distance', () => {
    // ~2.2 km away from SHOP_LOCATION
    const res = calculateLocalServiceability(
      SHOP_LOCATION.lat + 0.02,
      SHOP_LOCATION.lng,
      600,
      'delivery',
      FALLBACK_DELIVERY_SETTINGS
    );

    expect(res.serviceable).toBe(true);
    expect(res.distanceKm).toBeCloseTo(2.22, 1);
    expect(res.distanceLabel).toBe('straight-line distance');
    expect(res.deliveryFee).toBe(0); // Subtotal >= 500 triggers delivery fee waiver
  });

  it('charges base delivery fee when subtotal is below delivery fee waiver threshold', () => {
    const res = calculateLocalServiceability(
      SHOP_LOCATION.lat + 0.02,
      SHOP_LOCATION.lng,
      350,
      'delivery',
      FALLBACK_DELIVERY_SETTINGS
    );

    expect(res.serviceable).toBe(true);
    expect(res.deliveryFee).toBe(FALLBACK_DELIVERY_SETTINGS.baseDeliveryFee);
  });

  it('declines delivery when address exceeds maximum delivery radius', () => {
    // Far coordinates (~180+ km straight-line distance)
    const res = calculateLocalServiceability(
      12.9716,
      77.5946,
      1000,
      'delivery',
      FALLBACK_DELIVERY_SETTINGS
    );

    expect(res.serviceable).toBe(false);
    expect(res.reason).toContain('exceeds our');
    expect(res.reason).toContain('straight-line distance');
  });

  it('enforces minimum order value if configured', () => {
    const strictSettings = {
      ...FALLBACK_DELIVERY_SETTINGS,
      minOrderValue: 400,
    };

    const res = calculateLocalServiceability(
      SHOP_LOCATION.lat + 0.02,
      SHOP_LOCATION.lng,
      250,
      'delivery',
      strictSettings
    );

    expect(res.serviceable).toBe(false);
    expect(res.reason).toContain('Minimum cart value');
  });

  it('always marks store pickup as serviceable with zero delivery fee and straight-line distance', () => {
    const res = calculateLocalServiceability(
      0,
      0,
      200,
      'pickup',
      FALLBACK_DELIVERY_SETTINGS
    );

    expect(res.serviceable).toBe(true);
    expect(res.deliveryFee).toBe(0);
    expect(res.distanceKm).toBe(0);
    expect(res.distanceLabel).toBe('straight-line distance');
  });
});
