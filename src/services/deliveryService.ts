import { auth } from '@/firebase';
import { SHOP_LOCATION, SHOP_NAME, SHOP_ADDRESS, SHOP_PINCODE } from '@/config/addresses';

const configuredApiBase = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  ''
)
  .trim()
  .replace(/\/$/, '');

const isNativeCapacitorRuntime =
  typeof window !== 'undefined' &&
  (window.location.protocol === 'capacitor:' || window.location.protocol === 'file:');

// On web/Vercel/Vite dev, default to same-origin `/api/*` so `vercel.json` & Vite proxy handle routing cleanly.
export const API_BASE_URL =
  configuredApiBase || (isNativeCapacitorRuntime ? 'https://yoyo-cakes-api.onrender.com' : '');

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = 5000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export interface DeliverySettings {
  storeName: string;
  storeAddress: string;
  latitude: number;
  longitude: number;
  maxRadiusKm: number;
  minOrderValue: number;
  freeDeliveryThreshold: number;
  baseDeliveryFee: number;
  baseRadiusKm: number;
  ratePerKmBeyondBase: number;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  pickupAddress: string;
  pickupInstructions: string;
  updatedAt?: string;
}

export interface ServiceabilityResponse {
  serviceable: boolean;
  reason?: string;
  pickupAvailable: boolean;
  distanceKm: number;
  distanceLabel?: 'straight-line distance';
  estimatedMinutes: number;
  deliveryFee: number;
  deliveryFeePaise: number;
  freeDeliveryThreshold: number;
  isFreeDelivery: boolean;
  storeLocation: {
    name: string;
    address: string;
    latitude: number;
    longitude: number;
  };
}

export const FALLBACK_DELIVERY_SETTINGS: DeliverySettings = {
  storeName: SHOP_NAME,
  storeAddress: SHOP_ADDRESS,
  latitude: SHOP_LOCATION.lat,
  longitude: SHOP_LOCATION.lng,
  maxRadiusKm: 25,
  minOrderValue: 150,
  freeDeliveryThreshold: 500,
  baseDeliveryFee: 40,
  baseRadiusKm: 5,
  ratePerKmBeyondBase: 5,
  deliveryEnabled: true,
  pickupEnabled: true,
  pickupAddress: SHOP_ADDRESS,
  pickupInstructions: 'Show your order confirmation screen or order number at the YOYO CAKES pickup counter.',
};

/**
 * Calculates straight-line distance in kilometers using the Haversine formula
 */
export function calculateHaversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function isAcceptedPincode(pincode?: string): boolean {
  if (!pincode) return false;
  return pincode.trim().replace(/\D/g, '') === SHOP_PINCODE;
}

/**
 * Client-side fallback serviceability calculation if backend is temporarily unreachable.
 * Uses Haversine straight-line distance from the single configured shop location.
 */
export function calculateLocalServiceability(
  lat: number,
  lng: number,
  subtotal: number = 0,
  fulfillment: 'delivery' | 'pickup' = 'delivery',
  settings: DeliverySettings = FALLBACK_DELIVERY_SETTINGS,
  pincode?: string
): ServiceabilityResponse {
  const acceptedShopPin = isAcceptedPincode(pincode);
  const effectiveLat = acceptedShopPin && (!lat || !lng) ? settings.latitude : lat;
  const effectiveLng = acceptedShopPin && (!lat || !lng) ? settings.longitude : lng;
  const hasCustomerCoords =
    Number.isFinite(effectiveLat) && Number.isFinite(effectiveLng) && (effectiveLat !== 0 || effectiveLng !== 0);
  const distanceKm = hasCustomerCoords
    ? Number(calculateHaversineDistanceKm(settings.latitude, settings.longitude, effectiveLat, effectiveLng).toFixed(2))
    : 0;

  if (fulfillment === 'pickup') {
    return {
      serviceable: settings.pickupEnabled,
      reason: settings.pickupEnabled ? undefined : 'Store pickup is temporarily unavailable.',
      pickupAvailable: settings.pickupEnabled,
      distanceKm,
      distanceLabel: 'straight-line distance',
      estimatedMinutes: 30,
      deliveryFee: 0,
      deliveryFeePaise: 0,
      freeDeliveryThreshold: settings.freeDeliveryThreshold,
      isFreeDelivery: true,
      storeLocation: {
        name: settings.storeName,
        address: settings.pickupAddress,
        latitude: settings.latitude,
        longitude: settings.longitude,
      },
    };
  }

  if (!settings.deliveryEnabled) {
    return {
      serviceable: false,
      reason: 'Home delivery is temporarily paused for kitchen maintenance. Store pickup is available!',
      pickupAvailable: settings.pickupEnabled,
      distanceKm: 0,
      distanceLabel: 'straight-line distance',
      estimatedMinutes: 0,
      deliveryFee: 0,
      deliveryFeePaise: 0,
      freeDeliveryThreshold: settings.freeDeliveryThreshold,
      isFreeDelivery: false,
      storeLocation: {
        name: settings.storeName,
        address: settings.storeAddress,
        latitude: settings.latitude,
        longitude: settings.longitude,
      },
    };
  }

  const estimatedMinutes = Math.round(25 + distanceKm * 2.5);

  if (settings.minOrderValue > 0 && subtotal > 0 && subtotal < settings.minOrderValue) {
    return {
      serviceable: false,
      reason: `Minimum cart value of ₹${settings.minOrderValue} required for delivery. Your cart is ₹${subtotal}.`,
      pickupAvailable: settings.pickupEnabled,
      distanceKm,
      distanceLabel: 'straight-line distance',
      estimatedMinutes,
      deliveryFee: settings.baseDeliveryFee,
      deliveryFeePaise: settings.baseDeliveryFee * 100,
      freeDeliveryThreshold: settings.freeDeliveryThreshold,
      isFreeDelivery: false,
      storeLocation: {
        name: settings.storeName,
        address: settings.storeAddress,
        latitude: settings.latitude,
        longitude: settings.longitude,
      },
    };
  }

  if (!acceptedShopPin && distanceKm > settings.maxRadiusKm) {
    return {
      serviceable: false,
      reason: `Your selected location is ${distanceKm} km (straight-line distance) away, which exceeds our ${settings.maxRadiusKm} km fresh cake delivery radius. You can opt for Store Pickup at our flagship kitchen!`,
      pickupAvailable: settings.pickupEnabled,
      distanceKm,
      distanceLabel: 'straight-line distance',
      estimatedMinutes,
      deliveryFee: 0,
      deliveryFeePaise: 0,
      freeDeliveryThreshold: settings.freeDeliveryThreshold,
      isFreeDelivery: false,
      storeLocation: {
        name: settings.storeName,
        address: settings.storeAddress,
        latitude: settings.latitude,
        longitude: settings.longitude,
      },
    };
  }

  let fee = settings.baseDeliveryFee;
  const isFree = subtotal >= settings.freeDeliveryThreshold;

  if (isFree) {
    fee = 0;
  } else if (distanceKm > settings.baseRadiusKm && settings.ratePerKmBeyondBase > 0) {
    const extraKm = distanceKm - settings.baseRadiusKm;
    fee = Math.round(settings.baseDeliveryFee + extraKm * settings.ratePerKmBeyondBase);
  }

  return {
    serviceable: true,
    pickupAvailable: settings.pickupEnabled,
    distanceKm,
    distanceLabel: 'straight-line distance',
    estimatedMinutes,
    deliveryFee: fee,
    deliveryFeePaise: fee * 100,
    freeDeliveryThreshold: settings.freeDeliveryThreshold,
    isFreeDelivery: isFree,
    storeLocation: {
      name: settings.storeName,
      address: settings.storeAddress,
      latitude: settings.latitude,
      longitude: settings.longitude,
    },
  };
}

/**
 * Validates delivery serviceability via the Render Node.js backend API
 */
export async function checkDeliveryServiceabilityApi(params: {
  latitude: number;
  longitude: number;
  pincode?: string;
  subtotal?: number;
  fulfillment?: 'delivery' | 'pickup';
}): Promise<ServiceabilityResponse> {
  try {
    let authHeader = '';
    const currentUser = auth?.currentUser;
    if (currentUser && typeof currentUser.getIdToken === 'function') {
      const token = await currentUser.getIdToken();
      authHeader = `Bearer ${token}`;
    }

    const response = await fetchWithTimeout(`${API_BASE_URL}/api/delivery/check-serviceability`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authHeader ? { Authorization: authHeader } : {}),
      },
      body: JSON.stringify({
        latitude: params.latitude,
        longitude: params.longitude,
        ...(params.pincode ? { pincode: params.pincode } : {}),
        subtotal: params.subtotal || 0,
        fulfillment: params.fulfillment || 'delivery',
      }),
    });

    if (response.ok) {
      return await response.json();
    }
  } catch (err) {
    console.warn('[DeliveryService] Backend check failed, using client calculation:', err);
  }

  // Graceful client fallback
  return calculateLocalServiceability(
    params.latitude,
    params.longitude,
    params.subtotal || 0,
    params.fulfillment || 'delivery',
    FALLBACK_DELIVERY_SETTINGS,
    params.pincode
  );
}

/**
 * Fetches delivery settings from the backend or Firestore
 */
export async function fetchDeliverySettings(): Promise<DeliverySettings> {
  try {
    const response = await fetchWithTimeout(`${API_BASE_URL}/api/delivery/settings`);
    if (response.ok) {
      const data = (await response.json()) as DeliverySettings;
      const isLegacyHubCoord =
        (data.latitude === 13.085 && data.longitude === 80.2101) ||
        (data.latitude === 11.0168 && data.longitude === 76.9675);
      const isLegacyAddress = /anna\s*nagar|t\.?\s*nagar|usman\s*road|rs\s*puram|chennai|600040|600017|641002/i.test(
        `${data.storeAddress || ''} ${data.pickupAddress || ''}`
      );
      return {
        ...data,
        ...(isLegacyHubCoord ? { latitude: SHOP_LOCATION.lat, longitude: SHOP_LOCATION.lng } : {}),
        ...(isLegacyAddress
          ? { storeName: SHOP_NAME, storeAddress: SHOP_ADDRESS, pickupAddress: SHOP_ADDRESS }
          : {}),
      };
    }
  } catch (err) {
    console.warn('[DeliveryService] Failed fetching settings from backend, using fallback:', err);
  }
  return FALLBACK_DELIVERY_SETTINGS;
}

/**
 * Updates delivery settings via the Render backend (Admin only)
 */
export async function updateDeliverySettingsApi(
  settings: Partial<DeliverySettings>
): Promise<{ success: boolean; settings?: DeliverySettings; message?: string }> {
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new Error('Firebase Administrator authentication is required to sync settings to the backend.');
  }

  const token = await currentUser.getIdToken();

  const response = await fetchWithTimeout(`${API_BASE_URL}/api/delivery/settings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(settings),
  }, 8000);

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.message || 'Backend API is unavailable. Please retry when Render service is online.');
  }

  return await response.json();
}
