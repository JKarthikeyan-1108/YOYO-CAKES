import { describe, it, expect, beforeEach } from 'vitest';
import { PRODUCTS, CATEGORIES, getProductById, searchProducts, getProductsByCategory } from '../data/products';
import { useCartStore } from '../stores/cartStore';
import { useLocationStore } from '../stores/locationStore';
import { calculateLocalServiceability } from '../services/deliveryService';

describe('Stage 2 — Mobile Shopping Experience & Product Browsing', () => {
  beforeEach(() => {
    useCartStore.getState().clearCart();
  });

  describe('1. Category Structure & Product Discovery', () => {
    it('defines the 5 required bakery category filters', () => {
      const categorySlugs = CATEGORIES.map((c) => c.slug);
      expect(categorySlugs).toContain('cakes');
      expect(categorySlugs).toContain('tiramisu-desserts');
      expect(categorySlugs).toContain('brownies');
      expect(categorySlugs).toContain('tea-cakes-pies');
      expect(categorySlugs).toContain('mini-jar-cakes');
      expect(CATEGORIES).toHaveLength(5);
    });

    it('distributes all 27 products across the 5 categories without missing items', () => {
      let totalCategorized = 0;
      for (const cat of CATEGORIES) {
        const inCategory = getProductsByCategory(cat.slug);
        expect(inCategory.length).toBeGreaterThan(0);
        totalCategorized += inCategory.length;
      }
      expect(totalCategorized).toBe(27);
    });
  });

  describe('2. Product Browsing & Search', () => {
    it('searches products by name accurately', () => {
      const dreamResults = searchProducts('Dream');
      expect(dreamResults.length).toBeGreaterThanOrEqual(1);
      expect(dreamResults[0].name).toBe('Dream Cake');

      const tiramisuResults = searchProducts('tiramisu');
      expect(tiramisuResults.length).toBeGreaterThanOrEqual(2);

      const emptyResults = searchProducts('NonExistentBakeryItemXYZ');
      expect(emptyResults).toHaveLength(0);
    });

    it('correctly sorts products by price ascending, price descending, and alphabetical', () => {
      const all = [...PRODUCTS];

      // Price: Low to High
      const asc = [...all].sort((a, b) => a.price - b.price);
      expect(asc[0].price).toBe(50);
      expect(asc[asc.length - 1].price).toBe(300);

      // Price: High to Low
      const desc = [...all].sort((a, b) => b.price - a.price);
      expect(desc[0].price).toBe(300);
      expect(desc[desc.length - 1].price).toBe(50);

      // Name: A to Z
      const alpha = [...all].sort((a, b) => a.name.localeCompare(b.name));
      expect(alpha[0].name.localeCompare(alpha[1].name)).toBeLessThanOrEqual(0);
    });
  });

  describe('3. Functional Cart Operations & Real-Time Sync', () => {
    it('allows adding an item and exposes updated quantity controls', () => {
      const dreamCake = getProductById('cake-001')!;
      useCartStore.getState().addItem(dreamCake, 1);

      const state = useCartStore.getState();
      const item = state.items.find((i) => i.product.id === 'cake-001');
      expect(item).toBeDefined();
      expect(item?.quantity).toBe(1);
      expect(state.getItemCount()).toBe(1);
      expect(state.getSubtotal()).toBe(150);
    });

    it('supports increasing, decreasing, and removing items', () => {
      const matilda = getProductById('cake-002')!;
      useCartStore.getState().addItem(matilda, 1);

      // Increase to 3
      useCartStore.getState().updateQuantity('cake-002', 3);
      expect(useCartStore.getState().getItemCount()).toBe(3);
      expect(useCartStore.getState().getSubtotal()).toBe(600); // 200 * 3

      // Decrease to 2
      useCartStore.getState().updateQuantity('cake-002', 2);
      expect(useCartStore.getState().getItemCount()).toBe(2);
      expect(useCartStore.getState().getSubtotal()).toBe(400);

      // Remove item
      useCartStore.getState().removeItem('cake-002');
      expect(useCartStore.getState().items).toHaveLength(0);
      expect(useCartStore.getState().getItemCount()).toBe(0);
      expect(useCartStore.getState().getSubtotal()).toBe(0);
    });

    it('synchronizes multiple distinct products and calculates subtotal correctly', () => {
      const cake = getProductById('cake-001')!; // ₹150
      const brownie = getProductById('brownie-001')!; // ₹50
      const tiramisu = getProductById('tiramisu-001')!; // ₹250

      useCartStore.getState().addItem(cake, 2);     // 300
      useCartStore.getState().addItem(brownie, 4);  // 200
      useCartStore.getState().addItem(tiramisu, 1); // 250

      const state = useCartStore.getState();
      expect(state.getItemCount()).toBe(7);
      expect(state.getSubtotal()).toBe(750);
    });
  });

  describe('4. Location Store & Single-Shop Geospatial Support', () => {
    it('provides default single-shop location matching SHOP_LOCATION', () => {
      const loc = useLocationStore.getState().currentLocation;
      expect(loc.area).toBeTruthy();
      expect(loc.city).toBeTruthy();
      expect(loc.pincode).toBeTruthy();
      expect(loc.latitude).toBe(11.1016361);
      expect(loc.longitude).toBe(77.0783276);
    });

    it('updates location with customer coordinates preserved', () => {
      useLocationStore.getState().setLocation({
        area: 'Customer Pin',
        city: 'Customer Area',
        pincode: '641402',
        latitude: 11.12,
        longitude: 77.09,
      });

      const updated = useLocationStore.getState().currentLocation;
      expect(updated.area).toBe('Customer Pin');
      expect(updated.pincode).toBe('641402');
      expect(updated.latitude).toBe(11.12);
      expect(updated.longitude).toBe(77.09);
    });

    it('returns the single shop storeLocation and Haversine straight-line distance without Coimbatore special-casing', () => {
      const resA = calculateLocalServiceability(11.008, 76.945, 300, 'pickup');
      expect(resA.serviceable).toBe(true);
      expect(resA.storeLocation.latitude).toBe(11.1016361);
      expect(resA.storeLocation.longitude).toBe(77.0783276);
      expect(resA.distanceLabel).toBe('straight-line distance');
      expect(resA.distanceKm).toBeGreaterThan(17);
      expect(resA.distanceKm).toBeLessThan(19);

      const resB = calculateLocalServiceability(13.085, 80.21, 300, 'pickup');
      expect(resB.serviceable).toBe(true);
      expect(resB.storeLocation.latitude).toBe(11.1016361);
      expect(resB.storeLocation.longitude).toBe(77.0783276);
      expect(resB.distanceLabel).toBe('straight-line distance');
    });
  });
});

