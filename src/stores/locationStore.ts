import { create } from 'zustand';
import {
  SHOP_LOCATION,
  SHOP_ADDRESS,
  SHOP_NAME,
  SHOP_PINCODE,
  SHOP_CITY,
} from '@/config/addresses';
import { calculateHaversineDistanceKm } from '@/services/deliveryService';

export interface DeliveryLocation {
  city: string;
  area: string;
  pincode: string;
  address?: string;
  landmark?: string;
  estimatedTime: string;
  isExpressAvailable: boolean;
  deliveryFee: number;
  latitude?: number;
  longitude?: number;
  distanceFromShopKm?: number;
}

export const SHOP_HUB: DeliveryLocation = {
  city: SHOP_CITY,
  area: `Vellanaipatti (${SHOP_NAME})`,
  pincode: SHOP_PINCODE,
  address: SHOP_ADDRESS,
  latitude: SHOP_LOCATION.lat,
  longitude: SHOP_LOCATION.lng,
  estimatedTime: '30 mins pickup',
  isExpressAvailable: true,
  deliveryFee: 0,
  distanceFromShopKm: 0,
};

export const POPULAR_DELIVERY_HUBS: DeliveryLocation[] = [SHOP_HUB];

const LOCAL_STORAGE_KEY = 'yoyo_delivery_location_v2';

function isLegacyCachedLocation(loc: Partial<DeliveryLocation>): boolean {
  const text = `${loc.address || ''} ${loc.area || ''} ${loc.city || ''}`;
  if (/anna\s*nagar|t\.?\s*nagar|chennai|rs\s*puram|600040|600017|641002/i.test(text)) {
    return true;
  }
  if (loc.pincode === 'SHOP') return true;
  if (
    (loc.latitude === 13.085 && loc.longitude === 80.2101) ||
    (loc.latitude === 11.0168 && loc.longitude === 76.9675)
  ) {
    return true;
  }
  return false;
}

function getInitialLocation(): DeliveryLocation {
  if (typeof window === 'undefined') return SHOP_HUB;
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DeliveryLocation>;
      if (parsed && parsed.pincode && !isLegacyCachedLocation(parsed)) {
        return parsed as DeliveryLocation;
      }
    }
  } catch (err) {
    console.warn('Failed to parse delivery location from storage:', err);
  }
  return SHOP_HUB;
}

interface LocationStore {
  currentLocation: DeliveryLocation;
  isModalOpen: boolean;
  detecting: boolean;
  openModal: () => void;
  closeModal: () => void;
  setLocation: (loc: Partial<DeliveryLocation> & { pincode: string }) => void;
  setPincode: (pincode: string) => { valid: boolean; area?: string; message: string };
  detectCurrentGpsLocation: () => Promise<DeliveryLocation>;
}

export const useLocationStore = create<LocationStore>()((set, get) => ({
  currentLocation: getInitialLocation(),
  isModalOpen: false,
  detecting: false,

  openModal: () => set({ isModalOpen: true }),
  closeModal: () => set({ isModalOpen: false }),

  setLocation: (loc) => {
    const updated: DeliveryLocation = {
      ...get().currentLocation,
      ...loc,
      city: loc.city || get().currentLocation.city,
      area: loc.area || get().currentLocation.area,
      pincode: loc.pincode,
      latitude: loc.latitude !== undefined ? loc.latitude : get().currentLocation.latitude,
      longitude: loc.longitude !== undefined ? loc.longitude : get().currentLocation.longitude,
      estimatedTime: loc.estimatedTime || '45–60 mins',
      isExpressAvailable: true,
      deliveryFee: 0,
    };
    set({ currentLocation: updated, isModalOpen: false });
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));
      } catch {}
    }
  },

  setPincode: (pincodeInput: string) => {
    const cleanPin = pincodeInput.trim().replace(/\D/g, '');
    if (cleanPin.length !== 6) {
      return { valid: false, message: 'Please enter a valid 6-digit Indian PIN code.' };
    }

    // Explicitly match shop pincode (641048) and configured shop area
    if (cleanPin === SHOP_PINCODE) {
      get().setLocation(SHOP_HUB);
      return {
        valid: true,
        area: SHOP_HUB.area,
        message: `Service available at ${SHOP_HUB.area}, ${SHOP_CITY} – ${SHOP_PINCODE}!`,
      };
    }

    // Anchor fallback PIN location to single configured shop coordinates
    const customArea = `PIN ${cleanPin}`;
    const updated: DeliveryLocation = {
      city: SHOP_CITY,
      area: customArea,
      pincode: cleanPin,
      address: SHOP_ADDRESS,
      latitude: SHOP_LOCATION.lat,
      longitude: SHOP_LOCATION.lng,
      estimatedTime: '45–70 mins',
      isExpressAvailable: true,
      deliveryFee: 0,
      distanceFromShopKm: 0,
    };

    get().setLocation(updated);
    return { valid: true, area: customArea, message: `Shop pickup & availability checked for PIN ${cleanPin}!` };
  },

  detectCurrentGpsLocation: async () => {
    set({ detecting: true });

    return new Promise<DeliveryLocation>((resolve, reject) => {
      if (typeof window === 'undefined' || !navigator.geolocation) {
        set({ detecting: false });
        reject(new Error('Geolocation is not supported by your browser.'));
        return;
      }

      navigator.geolocation.getCurrentPosition(
        async (position) => {
          try {
            const { latitude, longitude } = position.coords;
            const straightLineKm = Number(
              calculateHaversineDistanceKm(SHOP_LOCATION.lat, SHOP_LOCATION.lng, latitude, longitude).toFixed(2)
            );

            const detectedLoc: DeliveryLocation = {
              ...SHOP_HUB,
              latitude,
              longitude,
              address: `GPS: ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`,
              distanceFromShopKm: straightLineKm,
            };

            get().setLocation(detectedLoc);
            set({ detecting: false });
            resolve(detectedLoc);
          } catch (err: any) {
            set({ detecting: false });
            reject(err);
          }
        },
        (error) => {
          set({ detecting: false });
          reject(new Error(error.message || 'Unable to retrieve your current location.'));
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    });
  },
}));
