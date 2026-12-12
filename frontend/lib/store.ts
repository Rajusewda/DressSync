import { api } from "@/lib/api";
import { AUTH_EVENT, getSession } from "@/lib/auth";
import { fetchProductsByIds, type Product } from "@/lib/products";

/**
 * Cart + wishlist.
 *  - Guests: localStorage only (key scope "guest").
 *  - Signed-in customers: localStorage is a fast cache, the server is the source of
 *    truth (PUT /api/cart, /api/wishlist). On sign-in the guest cart is merged in.
 * Storage is scoped per account so users sharing a device never see each other's cart.
 */
export type CartItem = Product & {
  quantity: number;
  selectedSize: string;
  selectedColor: string;
};

export const STORE_EVENT = "dresssync-storage";
export const MAX_QTY = 20;

function scope(): string {
  const session = getSession();
  if (session?.role === "customer") return String(session.id ?? session.email ?? "customer");
  return "guest";
}

const cartKey = (s = scope()) => `dresssync_cart:${s}`;
const wishKey = (s = scope()) => `dresssync_wishlist:${s}`;

function notify() {
  window.dispatchEvent(new Event(STORE_EVENT));
}

export function subscribeToStore(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(STORE_EVENT, listener);
  window.addEventListener(AUTH_EVENT, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(STORE_EVENT, listener);
    window.removeEventListener(AUTH_EVENT, listener);
  };
}

function readRaw(key: string): string {
  try {
    return localStorage.getItem(key) || "[]";
  } catch {
    return "[]";
  }
}

export const getCartSnapshot = () => (typeof window === "undefined" ? "[]" : readRaw(cartKey()));
export const getWishlistSnapshot = () =>
  typeof window === "undefined" ? "[]" : JSON.stringify((JSON.parse(readRaw(wishKey())) as Product[]).map((p) => p.product_id));

function normalizeCart(items: Partial<CartItem>[]): CartItem[] {
  return items
    .filter((item) => item && item.product_id)
    .map((item) => ({
      ...(item as CartItem),
      quantity: Math.min(MAX_QTY, Math.max(1, Number(item.quantity) || 1)),
      selectedSize: item.selectedSize || "",
      selectedColor: item.selectedColor || "",
    }));
}

export function readCart(): CartItem[] {
  if (typeof window === "undefined") return [];
  try {
    return normalizeCart(JSON.parse(readRaw(cartKey())));
  } catch {
    return [];
  }
}

export function readWishlist(): Product[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(readRaw(wishKey())) as Product[];
  } catch {
    return [];
  }
}

// ---- server sync (signed-in customers only) -------------------------------------------------

let pushTimer: ReturnType<typeof setTimeout> | undefined;
const pending = { cart: false, wishlist: false };

function schedulePush(kind: "cart" | "wishlist") {
  if (scope() === "guest") return;
  pending[kind] = true;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(async () => {
    const doCart = pending.cart;
    const doWish = pending.wishlist;
    pending.cart = pending.wishlist = false;
    try {
      if (doCart) {
        await api("/api/cart", {
          method: "PUT",
          body: {
            items: readCart().map((i) => ({
              product_id: i.product_id,
              quantity: i.quantity,
              selected_size: i.selectedSize || null,
              selected_color: i.selectedColor || null,
            })),
          },
        });
      }
      if (doWish) {
        await api("/api/wishlist", { method: "PUT", body: { product_ids: readWishlist().map((p) => p.product_id) } });
      }
    } catch {
      /* local copy stays valid; the next change pushes again */
    }
  }, 500);
}

export function writeCart(items: CartItem[]) {
  localStorage.setItem(cartKey(), JSON.stringify(items));
  notify();
  schedulePush("cart");
}

export function writeWishlist(items: Product[]) {
  localStorage.setItem(wishKey(), JSON.stringify(items));
  notify();
  schedulePush("wishlist");
}

/** After sign-in / app start: merge guest data into the account and load the server copy. */
export async function syncStoreWithAccount() {
  const session = getSession();
  if (session?.role !== "customer") return;

  const guestCart = normalizeCart(JSON.parse(readRaw(cartKey("guest"))));
  const guestWishlist = JSON.parse(readRaw(wishKey("guest"))) as Product[];
  const mine = scope();

  try {
    const cart = await api<{ items: CartItem[] }>("/api/cart/merge", {
      method: "POST",
      body: {
        items: guestCart.map((i) => ({
          product_id: i.product_id,
          quantity: i.quantity,
          selected_size: i.selectedSize || null,
          selected_color: i.selectedColor || null,
        })),
      },
    });
    localStorage.setItem(cartKey(mine), JSON.stringify(normalizeCart(cart.items)));
    localStorage.removeItem(cartKey("guest"));

    const wishlist = await api<{ items: Product[] }>("/api/wishlist/merge", {
      method: "POST",
      body: { product_ids: guestWishlist.map((p) => p.product_id) },
    });
    localStorage.setItem(wishKey(mine), JSON.stringify(wishlist.items));
    localStorage.removeItem(wishKey("guest"));
  } catch {
    /* offline: keep whatever is cached locally */
  }
  notify();
}

/** Replace cached prices/stock with live catalogue data and drop delisted products. */
export async function refreshCartFromCatalog(): Promise<void> {
  const items = readCart();
  if (!items.length) return;
  try {
    const { items: fresh } = await fetchProductsByIds([...new Set(items.map((i) => i.product_id))]);
    const byId = new Map(fresh.map((p) => [p.product_id, p]));
    const next = items
      .filter((i) => byId.has(i.product_id))
      .map((i) => ({ ...i, ...byId.get(i.product_id)!, quantity: i.quantity, selectedSize: i.selectedSize, selectedColor: i.selectedColor }));
    if (JSON.stringify(next) !== JSON.stringify(items)) writeCart(next);
  } catch {
    /* keep cached values if the catalogue is unreachable */
  }
}

// ---- mutations ----------------------------------------------------------------------------

export function addToCart(product: Product, selectedSize = "", selectedColor = "", quantity = 1) {
  const items = readCart();
  const existing = items.find(
    (i) => i.product_id === product.product_id && i.selectedSize === selectedSize && i.selectedColor === selectedColor,
  );
  if (existing) existing.quantity = Math.min(MAX_QTY, existing.quantity + quantity);
  else items.push({ ...product, quantity: Math.min(MAX_QTY, Math.max(1, quantity)), selectedSize, selectedColor });
  writeCart(items);
}

export function toggleWishlist(product: Product): boolean {
  const items = readWishlist();
  const exists = items.some((i) => i.product_id === product.product_id);
  writeWishlist(exists ? items.filter((i) => i.product_id !== product.product_id) : [...items, product]);
  return !exists;
}

const sameLine = (a: CartItem, b: Pick<CartItem, "product_id" | "selectedSize" | "selectedColor">) =>
  a.product_id === b.product_id && a.selectedSize === b.selectedSize && a.selectedColor === b.selectedColor;

export function setCartQuantity(line: CartItem, quantity: number) {
  const q = Math.min(MAX_QTY, Math.max(1, Math.floor(quantity)));
  writeCart(readCart().map((i) => (sameLine(i, line) ? { ...i, quantity: q } : i)));
}

export function removeCartItem(line: CartItem) {
  writeCart(readCart().filter((i) => !sameLine(i, line)));
}

export function clearCart() {
  writeCart([]);
}
