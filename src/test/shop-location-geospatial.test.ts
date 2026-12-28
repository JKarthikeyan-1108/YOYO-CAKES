import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  HOME_ADDRESS,
  SHOP_NAME,
  SHOP_ADDRESS,
  SHOP_LOCATION,
  MAP_LINK,
  SHOP_DIRECTIONS_URL,
  ADDRESS_CONFIG,
} from '@/config/addresses';
import {
  SHOP_NAME as SERVER_SHOP_NAME,
  SHOP_ADDRESS as SERVER_SHOP_ADDRESS,
  SHOP_LOCATION as SERVER_SHOP_LOCATION,
  MAP_LINK as SERVER_MAP_LINK,
  SHOP_DIRECTIONS_URL as SERVER_SHOP_DIRECTIONS_URL,
} from '../../server/src/config/addresses';
import {
  SHOP_NAME as FN_SHOP_NAME,
  SHOP_ADDRESS as FN_SHOP_ADDRESS,
  SHOP_LOCATION as FN_SHOP_LOCATION,
  MAP_LINK as FN_MAP_LINK,
} from '../../functions/src/config/addresses';
import CheckoutPage from '@/pages/CheckoutPage';
import {
  POPULAR_DELIVERY_HUBS,
  SHOP_HUB,
  useLocationStore,
} from '@/stores/locationStore';
import {
  FALLBACK_DELIVERY_SETTINGS,
  calculateHaversineDistanceKm,
  calculateLocalServiceability,
} from '@/services/deliveryService';
import ShopLocationCard from '@/components/common/ShopLocationCard';
import InteractiveGoogleMap from '@/components/delivery/InteractiveGoogleMap';
import DeliveryLocationModal from '@/components/common/DeliveryLocationModal';
import HomePage from '@/pages/HomePage';

describe('Shop Location Geospatial Config, Haversine Distance & Permission UX', () => {
  let originalGeoDescriptor: PropertyDescriptor | undefined;
  let originalPermissionsDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    localStorage.clear();
    originalGeoDescriptor = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
    originalPermissionsDescriptor = Object.getOwnPropertyDescriptor(navigator, 'permissions');
  });

  afterEach(() => {
    cleanup();
    if (originalGeoDescriptor) {
      Object.defineProperty(navigator, 'geolocation', originalGeoDescriptor);
    } else {
      delete (navigator as any).geolocation;
    }
    if (originalPermissionsDescriptor) {
      Object.defineProperty(navigator, 'permissions', originalPermissionsDescriptor);
    } else {
      delete (navigator as any).permissions;
    }
    vi.restoreAllMocks();
  });

  function mockGeolocation(impl: Partial<Geolocation>) {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: impl.getCurrentPosition || vi.fn(),
        watchPosition: impl.watchPosition || vi.fn(),
        clearWatch: impl.clearWatch || vi.fn(),
      },
    });
  }

  describe('1. Single Shop Geospatial Config & Old Hub Removal', () => {
    it('defines SHOP_NAME, SHOP_ADDRESS, SHOP_LOCATION, and MAP_LINK in one config synced with server and functions', () => {
      expect(SHOP_NAME).toBe('YOYO CAKES');
      expect(SHOP_ADDRESS).toBe(
        '13, Barathi AVENUE, Seryampalayam Main Road, Vellanaipatti, Sarkarsamakulam block, Coimbatore, Tamil Nadu – 641048'
      );
      expect(SHOP_LOCATION).toEqual({ lat: 11.1016361, lng: 77.0783276 });
      expect(MAP_LINK).toBe('https://maps.app.goo.gl/gAakYiJ22cYd9QMZA');
      expect(SHOP_DIRECTIONS_URL).toBe(MAP_LINK);
      expect(ADDRESS_CONFIG.SHOP_LOCATION).toEqual(SHOP_LOCATION);
      expect(ADDRESS_CONFIG.MAP_LINK).toBe(MAP_LINK);
      expect(HOME_ADDRESS).toBe('TODO');

      expect(SERVER_SHOP_NAME).toBe(SHOP_NAME);
      expect(SERVER_SHOP_ADDRESS).toBe(SHOP_ADDRESS);
      expect(SERVER_SHOP_LOCATION).toEqual(SHOP_LOCATION);
      expect(SERVER_MAP_LINK).toBe(MAP_LINK);
      expect(SERVER_SHOP_DIRECTIONS_URL).toBe(MAP_LINK);

      expect(FN_SHOP_NAME).toBe(SHOP_NAME);
      expect(FN_SHOP_ADDRESS).toBe(SHOP_ADDRESS);
      expect(FN_SHOP_LOCATION).toEqual(SHOP_LOCATION);
      expect(FN_MAP_LINK).toBe(MAP_LINK);
    });

    it('accepts pincode 641048 in locationStore and serviceability without old Chennai/Coimbatore hub coordinates', () => {
      expect(POPULAR_DELIVERY_HUBS).toHaveLength(1);
      expect(SHOP_HUB.pincode).toBe('641048');
      expect(SHOP_HUB.latitude).toBe(11.1016361);
      expect(SHOP_HUB.longitude).toBe(77.0783276);
      expect(FALLBACK_DELIVERY_SETTINGS.storeName).toBe(SHOP_NAME);
      expect(FALLBACK_DELIVERY_SETTINGS.storeAddress).toBe(SHOP_ADDRESS);
      expect(FALLBACK_DELIVERY_SETTINGS.latitude).toBe(11.1016361);
      expect(FALLBACK_DELIVERY_SETTINGS.longitude).toBe(77.0783276);

      for (const hub of POPULAR_DELIVERY_HUBS) {
        expect(hub.latitude).not.toBe(13.085);
        expect(hub.longitude).not.toBe(80.2101);
        expect(hub.latitude).not.toBe(11.0168);
        expect(hub.longitude).not.toBe(76.9675);
        expect(hub.latitude).not.toBe(11.0088);
        expect(hub.longitude).not.toBe(76.9458);
      }

      // Entering shop pincode 641048 is accepted and sets shop coordinates & address
      const pinShop = useLocationStore.getState().setPincode('641048');
      expect(pinShop.valid).toBe(true);
      expect(useLocationStore.getState().currentLocation.pincode).toBe('641048');
      expect(useLocationStore.getState().currentLocation.city).toBe('Coimbatore');
      expect(useLocationStore.getState().currentLocation.address).toBe(SHOP_ADDRESS);
      expect(useLocationStore.getState().currentLocation.latitude).toBe(11.1016361);
      expect(useLocationStore.getState().currentLocation.longitude).toBe(77.0783276);

      // Serviceability check accepts pincode 641048 directly
      const svc641048 = calculateLocalServiceability(
        0,
        0,
        400,
        'delivery',
        FALLBACK_DELIVERY_SETTINGS,
        '641048'
      );
      expect(svc641048.serviceable).toBe(true);
      expect(svc641048.storeLocation.name).toBe(SHOP_NAME);
      expect(svc641048.storeLocation.address).toBe(SHOP_ADDRESS);

      // Other valid PINs also resolve against SHOP_LOCATION without hub overrides
      const pinCbe = useLocationStore.getState().setPincode('641002');
      expect(pinCbe.valid).toBe(true);
      expect(useLocationStore.getState().currentLocation.latitude).toBe(11.1016361);
      expect(useLocationStore.getState().currentLocation.longitude).toBe(77.0783276);
    });

    it('uses pure Haversine straight-line distance without 1.35x curvature or Coimbatore kitchen override', () => {
      const custLat = 11.15;
      const custLng = 77.12;
      const expectedKm = Number(
        calculateHaversineDistanceKm(SHOP_LOCATION.lat, SHOP_LOCATION.lng, custLat, custLng).toFixed(2)
      );

      // Verify Haversine magnitude (~7.05 km straight-line, NOT ~9.52 km with 1.35x factor)
      expect(expectedKm).toBeGreaterThan(6.5);
      expect(expectedKm).toBeLessThan(7.5);

      const deliveryRes = calculateLocalServiceability(custLat, custLng, 400, 'delivery');
      expect(deliveryRes.distanceKm).toBe(expectedKm);
      expect(deliveryRes.distanceLabel).toBe('straight-line distance');
      expect(deliveryRes.storeLocation.latitude).toBe(11.1016361);
      expect(deliveryRes.storeLocation.longitude).toBe(77.0783276);

      // Old Coimbatore coordinates also resolve to the single SHOP_LOCATION
      const cbePickup = calculateLocalServiceability(11.0168, 76.9675, 400, 'pickup');
      expect(cbePickup.storeLocation.latitude).toBe(11.1016361);
      expect(cbePickup.storeLocation.longitude).toBe(77.0783276);
      expect(cbePickup.distanceLabel).toBe('straight-line distance');
    });
  });

  describe('2. ShopLocationCard Permission-on-Tap, Map Marker, Directions & Straight-Line Distance', () => {
    it('renders map marker and Get directions without requesting geolocation on mount', () => {
      const getCurrentPosition = vi.fn();
      const permissionsQuery = vi.fn();
      mockGeolocation({ getCurrentPosition });
      Object.defineProperty(navigator, 'permissions', {
        configurable: true,
        value: { query: permissionsQuery },
      });

      render(React.createElement(ShopLocationCard));

      expect(getCurrentPosition).not.toHaveBeenCalled();
      expect(permissionsQuery).not.toHaveBeenCalled();

      const marker = screen.getByTestId('shop-map-marker');
      expect(marker).toHaveAttribute('data-lat', String(SHOP_LOCATION.lat));
      expect(marker).toHaveAttribute('data-lng', String(SHOP_LOCATION.lng));

      const directionsLink = screen.getByRole('link', { name: /get directions/i });
      expect(directionsLink).toHaveAttribute('href', SHOP_DIRECTIONS_URL);
    });

    it('requests geolocation only on button tap and labels Haversine output as straight-line distance', async () => {
      const custLat = 11.15;
      const custLng = 77.12;
      const expectedKm = Number(
        calculateHaversineDistanceKm(SHOP_LOCATION.lat, SHOP_LOCATION.lng, custLat, custLng).toFixed(2)
      );

      const getCurrentPosition = vi.fn((success: PositionCallback) => {
        success({
          coords: {
            latitude: custLat,
            longitude: custLng,
            accuracy: 10,
            altitude: null,
            altitudeAccuracy: null,
            heading: null,
            speed: null,
            toJSON: () => ({}),
          },
          timestamp: Date.now(),
          toJSON: () => ({}),
        } as GeolocationPosition);
      });
      mockGeolocation({ getCurrentPosition });

      render(React.createElement(ShopLocationCard));
      expect(getCurrentPosition).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: /check my distance/i }));
      expect(getCurrentPosition).toHaveBeenCalledTimes(1);

      await waitFor(() => {
        expect(screen.getByText(new RegExp(`${expectedKm} km`))).toBeInTheDocument();
        expect(
          screen.getByText(/straight-line distance from YOYO CAKES Shop/i)
        ).toBeInTheDocument();
      });

      const iframe = screen.getByTestId('shop-map-marker');
      expect(iframe.tagName.toLowerCase()).toBe('iframe');
      expect(iframe.getAttribute('src')).toBe(
        `https://www.google.com/maps?q=${SHOP_LOCATION.lat},${SHOP_LOCATION.lng}&z=16&output=embed`
      );
      expect(screen.getByTestId('shop-location-map')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /get directions/i })).toHaveAttribute(
        'href',
        SHOP_DIRECTIONS_URL
      );
    });

    it('still displays map, shop marker, and Get directions link if customer refuses location permission', async () => {
      const getCurrentPosition = vi.fn((_success: PositionCallback, error?: PositionErrorCallback) => {
        if (error) {
          error({
            code: 1,
            message: 'User denied Geolocation',
            PERMISSION_DENIED: 1,
            POSITION_UNAVAILABLE: 2,
            TIMEOUT: 3,
          } as GeolocationPositionError);
        }
      });
      mockGeolocation({ getCurrentPosition });

      render(React.createElement(ShopLocationCard));
      fireEvent.click(screen.getByRole('button', { name: /check my distance/i }));

      await waitFor(() => {
        expect(screen.getByText(/permission was refused/i)).toBeInTheDocument();
      });

      expect(screen.getByTestId('shop-location-map')).toBeInTheDocument();
      expect(screen.getByTestId('shop-map-marker')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /get directions/i })).toHaveAttribute(
        'href',
        SHOP_DIRECTIONS_URL
      );
    });
  });

  describe('3. InteractiveGoogleMap, DeliveryLocationModal & HomePage Integration', () => {
    it('InteractiveGoogleMap labels straight-line distance, keeps map + Get directions on refusal, and defaults to SHOP_LOCATION', async () => {
      const getCurrentPosition = vi.fn((_success: PositionCallback, error?: PositionErrorCallback) => {
        if (error) {
          error({
            code: 1,
            message: 'Permission denied',
            PERMISSION_DENIED: 1,
            POSITION_UNAVAILABLE: 2,
            TIMEOUT: 3,
          } as GeolocationPositionError);
        }
      });
      mockGeolocation({ getCurrentPosition });

      render(React.createElement(InteractiveGoogleMap, { onLocationSelected: vi.fn() }));
      expect(getCurrentPosition).not.toHaveBeenCalled();

      expect(screen.getByText(/11\.10164/)).toBeInTheDocument();
      expect(screen.getByText(/77\.07833/)).toBeInTheDocument();
      expect(screen.getAllByText(/straight-line distance/i).length).toBeGreaterThanOrEqual(1);

      fireEvent.click(screen.getByRole('button', { name: /use my current location/i }));
      expect(getCurrentPosition).toHaveBeenCalledTimes(1);

      await waitFor(() => {
        expect(screen.getByText(/Location Permission Denied:/i)).toBeInTheDocument();
      });

      expect(screen.getByRole('link', { name: /get directions/i })).toHaveAttribute(
        'href',
        SHOP_DIRECTIONS_URL
      );
      expect(screen.getByText(/YOYO CAKES Shop \(11\.1016, 77\.0783\)/)).toBeInTheDocument();
    });

    it('DeliveryLocationModal only prompts GPS on tap and still shows shop pin and Get directions when refused', async () => {
      const getCurrentPosition = vi.fn((_success: PositionCallback, error?: PositionErrorCallback) => {
        if (error) {
          error({
            code: 1,
            message: 'User denied Geolocation',
            PERMISSION_DENIED: 1,
            POSITION_UNAVAILABLE: 2,
            TIMEOUT: 3,
          } as GeolocationPositionError);
        }
      });
      mockGeolocation({ getCurrentPosition });

      useLocationStore.getState().openModal();
      render(React.createElement(DeliveryLocationModal));
      expect(getCurrentPosition).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: /use my current location/i }));
      expect(getCurrentPosition).toHaveBeenCalledTimes(1);

      await waitFor(() => {
        expect(screen.getByText(/Location access was declined/i)).toBeInTheDocument();
      });

      expect(screen.getByRole('link', { name: /get directions/i })).toHaveAttribute(
        'href',
        SHOP_DIRECTIONS_URL
      );
    });

    it('HomePage renders single shop pickup, shop map, and MAP_LINK for every Get directions link without triggering geolocation on load', () => {
      const getCurrentPosition = vi.fn();
      mockGeolocation({ getCurrentPosition });

      render(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(HomePage)
        )
      );

      expect(getCurrentPosition).not.toHaveBeenCalled();
      expect(screen.getByTestId('shop-location-map')).toBeInTheDocument();
      expect(screen.getByTestId('shop-map-marker')).toHaveAttribute(
        'data-lat',
        String(SHOP_LOCATION.lat)
      );
      expect(screen.queryByText(/Anna Nagar Central Kitchen/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/T\. Nagar Patisserie Hub/i)).not.toBeInTheDocument();

      const directionLinks = screen.getAllByRole('link', { name: /get directions/i });
      expect(directionLinks.length).toBeGreaterThanOrEqual(2);
      for (const link of directionLinks) {
        expect(link).toHaveAttribute('href', MAP_LINK);
      }
    });

    it('CheckoutPage displays only the single shop pickup card without hub selection', async () => {
      const { useCartStore } = await import('@/stores/cartStore');
      const { getProductById } = await import('@/data/products');
      useCartStore.getState().clearCart();
      useCartStore.getState().addItem(getProductById('cake-001')!, 1);

      render(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(CheckoutPage)
        )
      );

      const pickupCard = screen.getByTestId('single-pickup-shop-card');
      expect(pickupCard).toHaveTextContent(SHOP_NAME);
      expect(pickupCard).toHaveTextContent(SHOP_ADDRESS);
      expect(screen.queryByText(/Anna Nagar Central Kitchen/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/T\. Nagar Patisserie Hub/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Coimbatore Kitchen Counter/i)).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: /get directions/i })).toHaveAttribute(
        'href',
        MAP_LINK
      );
    });
  });
});
