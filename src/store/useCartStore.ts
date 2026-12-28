import Storage from 'expo-sqlite/kv-store';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { ProductWithRate } from '@/db/catalogRepo';
import { assertCents } from '@/utils/money';
import type { TaxableLine } from '@/utils/tax';

/** Hält Name, Preis und Steuersatz so fest, wie sie beim Antippen galten. */
export interface CartLine extends TaxableLine {
  key: string;
  productId: string;
  name: string;
  sku: string | null;
}

export interface Cart {
  lines: CartLine[];
  donationCents: number;
}

/** Gemeinsame Konstante, damit Selektoren für leere Körbe eine stabile Referenz liefern. */
export const EMPTY_CART: Cart = { lines: [], donationCents: 0 };

interface CartState {
  activeScreenId: string | null;
  /** Ein eigener Warenkorb je Screen-ID. Der Wechsel des Screens fasst die Körbe nicht an. */
  carts: Record<string, Cart>;
  setActiveScreen: (screenId: string) => void;
  addProduct: (screenId: string, product: ProductWithRate) => void;
  changeQuantity: (screenId: string, lineKey: string, delta: number) => void;
  removeLine: (screenId: string, lineKey: string) => void;
  setDonation: (screenId: string, donationCents: number) => void;
  clearCart: (screenId: string) => void;
}

export const selectCart = (screenId: string | null) => (state: Pick<CartState, 'carts'>): Cart =>
  (screenId && state.carts[screenId]) || EMPTY_CART;

export const isCartEmpty = (cart: Cart) => cart.lines.length === 0 && cart.donationCents === 0;

export const countItems = (cart: Cart) => cart.lines.reduce((sum, line) => sum + line.quantity, 0);

export const useCartStore = create<CartState>()(
  persist(
    (set) => {
      const update = (screenId: string, change: (cart: Cart) => Cart) =>
        set((state) => ({ carts: { ...state.carts, [screenId]: change(selectCart(screenId)(state)) } }));

      return {
        activeScreenId: null,
        carts: {},

        setActiveScreen: (screenId) => set({ activeScreenId: screenId }),

        addProduct: (screenId, product) =>
          update(screenId, (cart) => {
            // Ändert sich der Preis bei offenem Korb, entsteht bewusst eine neue Position.
            const key = [product.id, product.priceCents, product.priceType, product.rateBps].join(':');
            if (cart.lines.some((line) => line.key === key)) {
              return {
                ...cart,
                lines: cart.lines.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l)),
              };
            }
            const line: CartLine = {
              key,
              productId: product.id,
              name: product.name,
              sku: product.sku,
              quantity: 1,
              unitPriceCents: product.priceCents,
              priceType: product.priceType,
              rateBps: product.rateBps,
            };
            return { ...cart, lines: [...cart.lines, line] };
          }),

        changeQuantity: (screenId, lineKey, delta) =>
          update(screenId, (cart) => ({
            ...cart,
            lines: cart.lines
              .map((l) => (l.key === lineKey ? { ...l, quantity: l.quantity + delta } : l))
              .filter((l) => l.quantity > 0),
          })),

        removeLine: (screenId, lineKey) =>
          update(screenId, (cart) => ({ ...cart, lines: cart.lines.filter((l) => l.key !== lineKey) })),

        setDonation: (screenId, donationCents) => {
          assertCents(donationCents, 'Spende');
          if (donationCents < 0) throw new RangeError('Spende darf nicht negativ sein');
          update(screenId, (cart) => ({ ...cart, donationCents }));
        },

        clearCart: (screenId) =>
          set((state) => {
            const { [screenId]: _removed, ...carts } = state.carts;
            return { carts };
          }),
      };
    },
    {
      name: 'pos-carts',
      version: 1,
      // Synchron gespeichert: Offene Körbe überleben auch einen Neustart der App.
      storage: createJSONStorage(() => ({
        getItem: (key) => Storage.getItemSync(key),
        setItem: (key, value) => Storage.setItemSync(key, value),
        removeItem: (key) => void Storage.removeItemSync(key),
      })),
      partialize: ({ activeScreenId, carts }) => ({ activeScreenId, carts }),
    },
  ),
);
