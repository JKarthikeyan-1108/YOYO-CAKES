import { db } from '../firebaseAdmin';
import { SHOP_LOCATION, SHOP_NAME, SHOP_ADDRESS, SHOP_PINCODE } from '../config/addresses';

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
  updatedAt: string;
}

export interface ServiceabilityResult {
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

// Canonical Default Settings - stored in Firestore and administrator-editable
export const DEFAULT_DELIVERY_SETTINGS: DeliverySettings = {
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
  updatedAt: new Date().toISOString(),
};

const SETTINGS_DOC_REF = 'businessSettings/delivery';

export function isAcceptedPincode(pincode?: string): boolean {
  if (!pincode) return false;
  return pincode.trim().replace(/\D/g, '') === SHOP_PINCODE;
}

/**
 * Loads current delivery settings from Firestore, initializing defaults if absent
 */
export async function getDeliverySettings(): Promise<DeliverySettings> {
  try {
    const docSnap = await db.doc(SETTINGS_DOC_REF).get();
    if (docSnap.exists) {
      const merged = {
        ...DEFAULT_DELIVERY_SETTINGS,
        ...(docSnap.data() as Partial<DeliverySettings>),
      };
      const isLegacyHubCoord =
        (merged.latitude === 13.085 && merged.longitude === 80.2101) ||
        (merged.latitude === 11.0168 && merged.longitude === 76.9675);
      const isLegacyAddress = /anna\s*nagar|t\.?\s*nagar|usman\s*road|rs\s*puram|chennai|600040|600017|641002/i.test(
        `${merged.storeAddress || ''} ${merged.pickupAddress || ''}`
      );
      return {
        ...merged,
        ...(isLegacyHubCoord ? { latitude: SHOP_LOCATION.lat, longitude: SHOP_LOCATION.lng } : {}),
        ...(isLegacyAddress
          ? { storeName: SHOP_NAME, storeAddress: SHOP_ADDRESS, pickupAddress: SHOP_ADDRESS }
          : {}),
      };
    }

    // Initialize document in Firestore if not yet saved
    await db.doc(SETTINGS_DOC_REF).set(DEFAULT_DELIVERY_SETTINGS);
    return DEFAULT_DELIVERY_SETTINGS;
  } catch (err) {
    console.warn('[Serviceability] Failed reading Firestore delivery settings, using defaults:', err);
    return DEFAULT_DELIVERY_SETTINGS;
  }
}

/**
 * Updates delivery settings in Firestore (restricted to authorized administrators)
 */
export async function updateDeliverySettings(
  updates: Partial<DeliverySettings>,
  updatedByUid?: string
): Promise<DeliverySettings> {
  const current = await getDeliverySettings();
  const updated: DeliverySettings = {
    ...current,
    ...updates,
    updatedAt: new Date().toISOString(),
  };

  await db.doc(SETTINGS_DOC_REF).set(updated, { merge: true });

  // Audit log of admin changes
  if (updatedByUid) {
    await db.collection('auditLogs').add({
      action: 'UPDATE_DELIVERY_SETTINGS',
      updatedBy: updatedByUid,
      settings: updated,
      timestamp: new Date().toISOString(),
    });
  }

  return updated;
}

/**
 * Haversine straight-line distance calculation between two GPS coordinates
 */
export function calculateHaversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth radius in kilometers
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

/**
 * Authoritative Server-Side Serviceability Validation
 * Uses Haversine straight-line distance from the single configured shop location.
 */
export async function checkDeliveryServiceability(
  destLat: number,
  destLon: number,
  subtotal: number = 0,
  fulfillment: 'delivery' | 'pickup' = 'delivery',
  settingsOverride?: DeliverySettings,
  pincode?: string
): Promise<ServiceabilityResult> {
  const settings = settingsOverride || (await getDeliverySettings());
  const acceptedShopPin = isAcceptedPincode(pincode);

  // If pincode 641048 is provided without GPS coordinates, anchor at the shop area
  const resolvedLat =
    acceptedShopPin && (!destLat || !destLon) ? settings.latitude : destLat;
  const resolvedLon =
    acceptedShopPin && (!destLat || !destLon) ? settings.longitude : destLon;

  // Validate GPS coordinates boundaries
  if (
    typeof resolvedLat !== 'number' ||
    typeof resolvedLon !== 'number' ||
    isNaN(resolvedLat) ||
    isNaN(resolvedLon) ||
    resolvedLat < -90 ||
    resolvedLat > 90 ||
    resolvedLon < -180 ||
    resolvedLon > 180
  ) {
    return {
      serviceable: false,
      reason: 'Invalid GPS coordinates provided. Please select a valid delivery location on the map.',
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

  const hasCustomerCoords = resolvedLat !== 0 || resolvedLon !== 0;
  const distanceKm = hasCustomerCoords
    ? Number(calculateHaversineDistanceKm(settings.latitude, settings.longitude, resolvedLat, resolvedLon).toFixed(2))
    : 0;
  const durationMinutes = Math.round(25 + distanceKm * 2.5);

  // Store Pickup fulfillment is always serviceable if pickup is enabled
  if (fulfillment === 'pickup') {
    return {
      serviceable: settings.pickupEnabled,
      reason: settings.pickupEnabled ? undefined : 'Store pickup is currently unavailable.',
      pickupAvailable: settings.pickupEnabled,
      distanceKm,
      distanceLabel: 'straight-line distance',
      estimatedMinutes: 30, // Ready in 30 mins
      deliveryFee: 0,
      deliveryFeePaise: 0,
      freeDeliveryThreshold: settings.freeDeliveryThreshold,
      isFreeDelivery: true,
      storeLocation: {
        name: settings.storeName,
        address: settings.storeAddress,
        latitude: settings.latitude,
        longitude: settings.longitude,
      },
    };
  }

  // Check if store delivery is currently enabled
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

  // Check minimum order value if applicable
  if (settings.minOrderValue > 0 && subtotal > 0 && subtotal < settings.minOrderValue) {
    return {
      serviceable: false,
      reason: `Minimum cart value of ₹${settings.minOrderValue} required for doorstep delivery. Your cart is ₹${subtotal}.`,
      pickupAvailable: settings.pickupEnabled,
      distanceKm,
      distanceLabel: 'straight-line distance',
      estimatedMinutes: durationMinutes,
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

  // Check maximum delivery radius (pincode 641048 is the shop area and is always accepted)
  if (!acceptedShopPin && distanceKm > settings.maxRadiusKm) {
    return {
      serviceable: false,
      reason: `Your selected location is ${distanceKm} km (straight-line distance) away, which exceeds our ${settings.maxRadiusKm} km fresh cake delivery radius. You can opt for Store Pickup at our flagship kitchen!`,
      pickupAvailable: settings.pickupEnabled,
      distanceKm,
      distanceLabel: 'straight-line distance',
      estimatedMinutes: durationMinutes,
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

  // Recalculate authoritative delivery fee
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
    estimatedMinutes: durationMinutes,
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
