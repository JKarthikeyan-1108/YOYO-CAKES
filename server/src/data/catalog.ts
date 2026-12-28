export interface CanonicalProduct {
  id: string;
  name: string;
  price: number;
  category: string;
}

/**
 * Canonical server-side product catalog matching src/data/products.ts.
 * Used as fallback authority when Firestore is unseeded; never trust browser-sent prices.
 */
export const CANONICAL_PRODUCTS: CanonicalProduct[] = [
  // Cakes
  { id: 'cake-001', name: 'Dream Cake', price: 150, category: 'Cakes' },
  { id: 'cake-002', name: 'Matilda Cake', price: 200, category: 'Cakes' },
  { id: 'cake-003', name: 'Oreo Cake', price: 200, category: 'Cakes' },
  { id: 'cake-004', name: 'Crunch Cake', price: 250, category: 'Cakes' },
  { id: 'cake-005', name: 'Puddle Cake', price: 199, category: 'Cakes' },
  { id: 'cake-006', name: 'Japanese Cotton Cheese Cake with Triple Chocolate', price: 160, category: 'Cakes' },

  // Tiramisu & Desserts
  { id: 'tiramisu-001', name: 'Classic Tiramisu', price: 250, category: 'Tiramisu & Desserts' },
  { id: 'tiramisu-002', name: 'Chocolate Tiramisu', price: 300, category: 'Tiramisu & Desserts' },
  { id: 'tiramisu-003', name: 'Triple Chocolate Mousse', price: 99, category: 'Tiramisu & Desserts' },

  // Brownies
  { id: 'brownie-001', name: 'Brownie', price: 50, category: 'Brownies' },
  { id: 'brownie-002', name: 'Nuts Brownie', price: 90, category: 'Brownies' },
  { id: 'brownie-003', name: 'Brownie Bites with Dark Chocolate Dip', price: 100, category: 'Brownies' },
  { id: 'brownie-004', name: 'Lava Brownie', price: 100, category: 'Brownies' },
  { id: 'brownie-005', name: 'Triple Chocolate Brownie', price: 150, category: 'Brownies' },
  { id: 'brownie-006', name: 'Nutella Brownie', price: 180, category: 'Brownies' },
  { id: 'brownie-007', name: 'Pista Brownie', price: 180, category: 'Brownies' },
  { id: 'brownie-008', name: 'Biscoff Brownie', price: 80, category: 'Brownies' },
  { id: 'brownie-009', name: 'Gunaffa Brownie', price: 100, category: 'Brownies' },
  { id: 'brownie-010', name: 'Assorted Brownie', price: 199, category: 'Brownies' },

  // Tea Cakes & Pies
  { id: 'teacake-001', name: 'Plain Tea Cake', price: 100, category: 'Tea Cakes & Pies' },
  { id: 'teacake-002', name: 'Marble Tea Cake', price: 120, category: 'Tea Cakes & Pies' },
  { id: 'teacake-003', name: 'Cookie Pie', price: 150, category: 'Tea Cakes & Pies' },

  // Mini Jar Cakes
  { id: 'jar-001', name: 'Black Forest', price: 50, category: 'Mini Jar Cakes' },
  { id: 'jar-002', name: 'Black Current', price: 50, category: 'Mini Jar Cakes' },
  { id: 'jar-003', name: 'Butterscotch', price: 50, category: 'Mini Jar Cakes' },
  { id: 'jar-004', name: 'Strawberry', price: 50, category: 'Mini Jar Cakes' },
  { id: 'jar-005', name: 'Mango', price: 50, category: 'Mini Jar Cakes' },
];

export function findCanonicalProduct(id: string): CanonicalProduct | undefined {
  return CANONICAL_PRODUCTS.find((p) => p.id === id);
}
