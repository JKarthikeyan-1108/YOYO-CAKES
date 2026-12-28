import { db, isFirebaseConfigured } from './firebase';
import { doc, writeBatch } from 'firebase/firestore';
import { PRODUCTS, CATEGORIES } from '@/data/products';
import { getSeedCouponDocuments } from '@/config/offers';
import {
  SHOP_NAME,
  SHOP_ADDRESS,
  SHOP_LOCATION,
  SHOP_PINCODE,
  MAP_LINK,
} from '@/config/addresses';

/**
 * Idempotently seeds or refreshes the 27 catalog products, categories, promo offers,
 * and single-shop pickup settings into Firestore.
 * Using stable document IDs ensures re-running never creates duplicate documents.
 */
export async function seedCatalogToFirestore(): Promise<{ success: boolean; count: number; error?: string }> {
  if (!isFirebaseConfigured || !db) {
    console.warn('Firebase is not configured. Skipping Firestore remote seed.');
    return {
      success: false,
      count: 0,
      error: 'Firebase credentials missing. Seed can only run when VITE_FIREBASE_PROJECT_ID is provided.',
    };
  }

  try {
    const batch = writeBatch(db);

    // 1. Seed Categories
    for (const cat of CATEGORIES) {
      const catRef = doc(db, 'categories', cat.id);
      batch.set(catRef, { ...cat, updatedAt: new Date().toISOString() }, { merge: true });
    }

    // 2. Seed all 27 Products with integer paise
    for (const prod of PRODUCTS) {
      const prodRef = doc(db, 'products', prod.id);
      batch.set(
        prodRef,
        {
          ...prod,
          pricePaise: prod.price * 100,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    }

    // 3. Seed Promo & Festive Offers from single config
    const coupons = getSeedCouponDocuments();
    for (const coupon of coupons) {
      const couponRef = doc(db, 'coupons', coupon.id);
      batch.set(
        couponRef,
        {
          ...coupon,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    }

    // 4. Seed Single-Shop Address & Geospatial Settings
    batch.set(
      doc(db, 'businessSettings', 'delivery'),
      {
        storeName: SHOP_NAME,
        storeAddress: SHOP_ADDRESS,
        pickupAddress: SHOP_ADDRESS,
        pincode: SHOP_PINCODE,
        latitude: SHOP_LOCATION.lat,
        longitude: SHOP_LOCATION.lng,
        mapLink: MAP_LINK,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    await batch.commit();
    console.log(`Successfully seeded ${PRODUCTS.length} products, categories, shop settings, and ${coupons.length} promo offers to Firestore.`);
    return { success: true, count: PRODUCTS.length };
  } catch (err: any) {
    console.error('Firestore catalog seeding error:', err);
    return { success: false, count: 0, error: err?.message || 'Seeding failed' };
  }
}
