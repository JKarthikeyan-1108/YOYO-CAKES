import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Product } from '@/data/products';
import { PRODUCTS } from '@/data/products';
import { auth } from '@/firebase';
import {
  PROMO_OFFERS,
  evaluatePromoOffer,
  type PromoOffer,
  type PromoValidationResult,
} from '@/config/offers';
import {
  getCartFromFirestore,
  syncCartToFirestore,
  validateCouponInFirestore,
  type CartDocument,
} from '@/services/firestoreService';

export const MAX_CAKE_MESSAGE_LENGTH = 30;

export function sanitizeCakeMessage(msg?: string): string {
  return (msg || '').slice(0, MAX_CAKE_MESSAGE_LENGTH);
}

export function normalizeCakeMessagesForQuantity(
  quantity: number,
  existingMessages?: string[],
  fallbackSingle?: string
): string[] {
  const count = Math.max(0, quantity);
  const seed =
    existingMessages && existingMessages.length > 0
      ? existingMessages
      : fallbackSingle
      ? [fallbackSingle]
      : [];
  return Array.from({ length: count }, (_, idx) => sanitizeCakeMessage(seed[idx]));
}

export function getItemCakeMessages(
  item: Pick<CartItem, 'quantity' | 'cakeMessages' | 'customMessage'>
): string[] {
  return normalizeCakeMessagesForQuantity(item.quantity, item.cakeMessages, item.customMessage);
}

function summarizeCakeMessages(cakeMessages: string[]): string | undefined {
  const nonEmpty = cakeMessages.map((m) => sanitizeCakeMessage(m).trim()).filter(Boolean);
  return nonEmpty.length > 0 ? nonEmpty.join(' | ') : undefined;
}

export interface CartItem {
  product: Product;
  quantity: number;
  customMessage?: string;
  cakeMessages?: string[];
  includeCandles?: boolean;
}

interface CartState {
  items: CartItem[];
  savedItems: CartItem[];
  appliedCouponCode: string | null;
  appliedDiscount: number;
  appliedOfferSnapshot: PromoOffer | null;
  couponNotice: string | null;
  addItem: (product: Product, quantity?: number, options?: { customMessage?: string; cakeMessages?: string[]; includeCandles?: boolean }) => void;
  removeItem: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  updateCustomization: (productId: string, options: { customMessage?: string; includeCandles?: boolean }) => void;
  updateCakeMessage: (productId: string, cakeIndex: number, message: string) => void;
  clearCart: () => void;
  saveForLater: (productId: string) => void;
  moveToCartFromSaved: (productId: string) => void;
  removeSavedItem: (productId: string) => void;
  buyAgainItems: (orderItems: { id?: string; productId?: string; name: string; price: number; quantity: number }[]) => void;
  applyCoupon: (code: string, now?: Date) => Promise<PromoValidationResult>;
  removeCoupon: () => void;
  clearCouponNotice: () => void;
  revalidateAppliedCoupon: (now?: Date) => Promise<PromoValidationResult | null>;
  getSubtotal: () => number;
  getDiscount: () => number;
  getTotal: () => number;
  getItemCount: () => number;
  syncWithFirestore: (userId: string) => Promise<void>;
}

function calculateItemsSubtotal(items: CartItem[]): number {
  return items.reduce((total, item) => total + item.product.price * item.quantity, 0);
}

/**
 * Revalidates any currently applied promo code immediately whenever cart items change.
 */
function recomputePromoState(
  items: CartItem[],
  appliedCouponCode: string | null,
  appliedOfferSnapshot: PromoOffer | null,
  now: Date = new Date()
) {
  if (!appliedCouponCode) {
    return {
      appliedCouponCode: null,
      appliedDiscount: 0,
      appliedOfferSnapshot: null,
      couponNotice: null,
    };
  }

  const subtotal = calculateItemsSubtotal(items);
  if (items.length === 0 || subtotal <= 0) {
    return {
      appliedCouponCode: null,
      appliedDiscount: 0,
      appliedOfferSnapshot: null,
      couponNotice: null,
    };
  }

  const matchedOffer =
    PROMO_OFFERS.find((o) => o.code.toUpperCase() === appliedCouponCode.toUpperCase()) ||
    appliedOfferSnapshot ||
    undefined;

  const check = evaluatePromoOffer(matchedOffer, subtotal, now, appliedCouponCode);
  if (!check.valid) {
    return {
      appliedCouponCode: null,
      appliedDiscount: 0,
      appliedOfferSnapshot: null,
      couponNotice: `${check.message} Promo code removed.`,
    };
  }

  return {
    appliedCouponCode: check.code,
    appliedDiscount: check.discount,
    appliedOfferSnapshot: matchedOffer || null,
    couponNotice: null,
  };
}

// Helper to push cart to Firestore when authenticated
const syncCurrentCartToFirestore = (items: CartItem[]) => {
  const user = auth?.currentUser;
  if (!user) return;
  const cartDoc: CartDocument = {
    userId: user.uid,
    items: items.map((item) => ({
      productId: item.product.id,
      quantity: item.quantity,
      snapshot: {
        name: item.product.name,
        price: item.product.price,
        pricePaise: item.product.price * 100,
        category: item.product.category,
      },
    })),
  };
  syncCartToFirestore(cartDoc).catch((err) => console.warn('Cart sync failed:', err));
};

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      savedItems: [],
      appliedCouponCode: null,
      appliedDiscount: 0,
      appliedOfferSnapshot: null,
      couponNotice: null,

      syncWithFirestore: async (userId: string) => {
        try {
          const remoteCart = await getCartFromFirestore(userId);
          if (remoteCart && remoteCart.items && remoteCart.items.length > 0) {
            const restoredItems: CartItem[] = [];
            for (const item of remoteCart.items) {
              const catalogProduct = PRODUCTS.find((p) => p.id === item.productId);
              if (catalogProduct) {
                restoredItems.push({
                  product: catalogProduct,
                  quantity: item.quantity,
                });
              } else if (item.snapshot) {
                restoredItems.push({
                  product: {
                    id: item.productId,
                    name: item.snapshot.name,
                    price: item.snapshot.price,
                    category: item.snapshot.category,
                    categorySlug: 'cakes',
                    description: '',
                    image: '/images/categories/cakes.jpg',
                    inStock: true,
                    stockQuantity: 10,
                    featured: false,
                    bestseller: false,
                    ingredients: '',
                    allergens: '',
                  },
                  quantity: item.quantity,
                });
              }
            }
            if (restoredItems.length > 0) {
              set((state) => ({
                items: restoredItems,
                ...recomputePromoState(restoredItems, state.appliedCouponCode, state.appliedOfferSnapshot),
              }));
            }
          } else if (get().items.length > 0) {
            syncCurrentCartToFirestore(get().items);
          }
        } catch (err) {
          console.warn('Error synchronizing cart with Firestore:', err);
        }
      },

      addItem: (
        product: Product,
        quantity: number = 1,
        options?: { customMessage?: string; cakeMessages?: string[]; includeCandles?: boolean }
      ) => {
        set((state) => {
          const existing = state.items.find(
            (item) => item.product.id === product.id
          );
          const incomingSingle = options?.customMessage !== undefined ? sanitizeCakeMessage(options.customMessage) : '';
          let newItems: CartItem[];
          if (existing) {
            const newQty = existing.quantity + quantity;
            const prevMessages = normalizeCakeMessagesForQuantity(
              existing.quantity,
              existing.cakeMessages,
              existing.customMessage
            );
            const addedMessages = Array.from({ length: quantity }, (_, idx) =>
              options?.cakeMessages?.[idx] !== undefined
                ? sanitizeCakeMessage(options.cakeMessages[idx])
                : idx === 0
                ? incomingSingle
                : ''
            );
            const combinedMessages = [...prevMessages, ...addedMessages].slice(0, newQty);
            newItems = state.items.map((item) =>
              item.product.id === product.id
                ? {
                    ...item,
                    quantity: newQty,
                    cakeMessages: combinedMessages,
                    customMessage: summarizeCakeMessages(combinedMessages),
                    includeCandles: options?.includeCandles ?? item.includeCandles,
                  }
                : item
            );
          } else {
            const initialMessages = Array.from({ length: quantity }, (_, idx) =>
              options?.cakeMessages?.[idx] !== undefined
                ? sanitizeCakeMessage(options.cakeMessages[idx])
                : idx === 0
                ? incomingSingle
                : ''
            );
            newItems = [
              ...state.items,
              {
                product,
                quantity,
                cakeMessages: initialMessages,
                customMessage: summarizeCakeMessages(initialMessages),
                includeCandles: options?.includeCandles,
              },
            ];
          }
          syncCurrentCartToFirestore(newItems);
          return {
            items: newItems,
            ...recomputePromoState(newItems, state.appliedCouponCode, state.appliedOfferSnapshot),
          };
        });
      },

      updateCustomization: (
        productId: string,
        options: { customMessage?: string; includeCandles?: boolean }
      ) => {
        set((state) => {
          const newItems = state.items.map((item) => {
            if (item.product.id !== productId) return item;
            const msgs = getItemCakeMessages(item);
            if (options.customMessage !== undefined && msgs.length > 0) {
              msgs[0] = sanitizeCakeMessage(options.customMessage);
            }
            return {
              ...item,
              cakeMessages: msgs,
              customMessage:
                options.customMessage !== undefined ? summarizeCakeMessages(msgs) : item.customMessage,
              includeCandles: options.includeCandles ?? item.includeCandles,
            };
          });
          syncCurrentCartToFirestore(newItems);
          return { items: newItems };
        });
      },

      updateCakeMessage: (productId: string, cakeIndex: number, message: string) => {
        set((state) => {
          const newItems = state.items.map((item) => {
            if (item.product.id !== productId) return item;
            const msgs = getItemCakeMessages(item);
            if (cakeIndex >= 0 && cakeIndex < msgs.length) {
              msgs[cakeIndex] = sanitizeCakeMessage(message);
            }
            return {
              ...item,
              cakeMessages: msgs,
              customMessage: summarizeCakeMessages(msgs),
            };
          });
          syncCurrentCartToFirestore(newItems);
          return { items: newItems };
        });
      },

      removeItem: (productId: string) => {
        set((state) => {
          const newItems = state.items.filter((item) => item.product.id !== productId);
          syncCurrentCartToFirestore(newItems);
          return {
            items: newItems,
            ...recomputePromoState(newItems, state.appliedCouponCode, state.appliedOfferSnapshot),
          };
        });
      },

      updateQuantity: (productId: string, quantity: number) => {
        if (quantity <= 0) {
          get().removeItem(productId);
          return;
        }
        set((state) => {
          const newItems = state.items.map((item) => {
            if (item.product.id !== productId) return item;
            const resized = normalizeCakeMessagesForQuantity(
              quantity,
              item.cakeMessages,
              item.customMessage
            );
            return {
              ...item,
              quantity,
              cakeMessages: resized,
              customMessage: summarizeCakeMessages(resized),
            };
          });
          syncCurrentCartToFirestore(newItems);
          return {
            items: newItems,
            ...recomputePromoState(newItems, state.appliedCouponCode, state.appliedOfferSnapshot),
          };
        });
      },

      clearCart: () => {
        set({
          items: [],
          appliedCouponCode: null,
          appliedDiscount: 0,
          appliedOfferSnapshot: null,
          couponNotice: null,
        });
        syncCurrentCartToFirestore([]);
      },

      saveForLater: (productId: string) => {
        set((state) => {
          const target = state.items.find((i) => i.product.id === productId);
          if (!target) return state;
          const newItems = state.items.filter((i) => i.product.id !== productId);
          const alreadySaved = state.savedItems.some((i) => i.product.id === productId);
          const newSaved = alreadySaved ? state.savedItems : [...state.savedItems, target];
          syncCurrentCartToFirestore(newItems);
          return {
            items: newItems,
            savedItems: newSaved,
            ...recomputePromoState(newItems, state.appliedCouponCode, state.appliedOfferSnapshot),
          };
        });
      },

      moveToCartFromSaved: (productId: string) => {
        set((state) => {
          const target = state.savedItems.find((i) => i.product.id === productId);
          if (!target) return state;
          const newSaved = state.savedItems.filter((i) => i.product.id !== productId);
          const existingInCart = state.items.find((i) => i.product.id === productId);
          const newItems = existingInCart
            ? state.items.map((i) =>
                i.product.id === productId ? { ...i, quantity: i.quantity + target.quantity } : i
              )
            : [...state.items, target];
          syncCurrentCartToFirestore(newItems);
          return {
            items: newItems,
            savedItems: newSaved,
            ...recomputePromoState(newItems, state.appliedCouponCode, state.appliedOfferSnapshot),
          };
        });
      },

      removeSavedItem: (productId: string) => {
        set((state) => ({
          savedItems: state.savedItems.filter((i) => i.product.id !== productId),
        }));
      },

      buyAgainItems: (orderItems) => {
        set((state) => {
          const newItems = [...state.items];
          for (const ordItem of orderItems) {
            const pId = ordItem.productId || ordItem.id || '';
            const catalogProduct = PRODUCTS.find((p) => p.id === pId) || {
              id: pId,
              name: ordItem.name,
              price: ordItem.price,
              category: 'Cakes',
              categorySlug: 'cakes',
              description: '',
              image: '/images/categories/cakes.jpg',
              inStock: true,
              stockQuantity: 10,
              featured: false,
              bestseller: false,
              ingredients: '',
              allergens: '',
            };
            const existing = newItems.find((i) => i.product.id === catalogProduct.id);
            if (existing) {
              existing.quantity += ordItem.quantity || 1;
            } else {
              newItems.push({
                product: catalogProduct,
                quantity: ordItem.quantity || 1,
              });
            }
          }
          syncCurrentCartToFirestore(newItems);
          return {
            items: newItems,
            ...recomputePromoState(newItems, state.appliedCouponCode, state.appliedOfferSnapshot),
          };
        });
      },

      applyCoupon: async (code: string, now: Date = new Date()) => {
        const subtotal = get().getSubtotal();
        const result = await validateCouponInFirestore(code, subtotal, now);
        if (result.valid) {
          const matchedOffer = PROMO_OFFERS.find((o) => o.code === result.code) || {
            code: result.code,
            label: result.label || result.code,
            discountPercentage: result.discountPercentage,
            maxDiscount: result.maxDiscount,
            minOrderAmount: result.minOrderAmount,
            startDate: '2025-01-01',
            endDate: '2099-12-31',
            active: true,
          };
          set({
            appliedCouponCode: result.code,
            appliedDiscount: result.discount,
            appliedOfferSnapshot: matchedOffer,
            couponNotice: null,
          });
        } else {
          set({
            appliedCouponCode: null,
            appliedDiscount: 0,
            appliedOfferSnapshot: null,
            couponNotice: result.message,
          });
        }
        return result;
      },

      removeCoupon: () => {
        set({
          appliedCouponCode: null,
          appliedDiscount: 0,
          appliedOfferSnapshot: null,
          couponNotice: null,
        });
      },

      clearCouponNotice: () => {
        set({ couponNotice: null });
      },

      revalidateAppliedCoupon: async (now: Date = new Date()) => {
        const { appliedCouponCode, items } = get();
        if (!appliedCouponCode) return null;

        const subtotal = calculateItemsSubtotal(items);
        if (subtotal <= 0) {
          set({
            appliedCouponCode: null,
            appliedDiscount: 0,
            appliedOfferSnapshot: null,
            couponNotice: null,
          });
          return null;
        }

        const result = await validateCouponInFirestore(appliedCouponCode, subtotal, now);
        if (result.valid) {
          set({
            appliedCouponCode: result.code,
            appliedDiscount: result.discount,
            couponNotice: null,
          });
        } else {
          set({
            appliedCouponCode: null,
            appliedDiscount: 0,
            appliedOfferSnapshot: null,
            couponNotice: `${result.message} Promo code removed.`,
          });
        }
        return result;
      },

      getSubtotal: () => {
        return calculateItemsSubtotal(get().items);
      },

      getDiscount: () => {
        const { appliedCouponCode, appliedDiscount, items } = get();
        if (!appliedCouponCode || items.length === 0) return 0;
        const subtotal = calculateItemsSubtotal(items);
        return Math.max(0, Math.min(appliedDiscount, subtotal));
      },

      getTotal: () => {
        const subtotal = get().getSubtotal();
        const discount = get().getDiscount();
        return Math.max(0, subtotal - discount);
      },

      getItemCount: () => {
        return get().items.reduce((count, item) => count + item.quantity, 0);
      },
    }),
    {
      name: 'yoyo-cakes-cart',
    }
  )
);
