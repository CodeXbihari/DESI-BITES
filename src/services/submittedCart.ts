import type { CartItem, CartProduct } from '../types';
import type { CartSubmission } from './customerOrderSession';
export function canClearSubmittedCart(current: CartSubmission, submitted: CartSubmission): boolean {
  return current.uid === submitted.uid && current.version === submitted.version && current.instance === submitted.instance;
}
export function removeSubmittedCartItems(cart: CartItem[], submittedItems: NonNullable<CartSubmission['items']>): CartItem[] {
  const submitted = new Map(submittedItems.map(({ productId, quantity }) => [productId, quantity]));
  return cart.flatMap(item => {
    const orderedQuantity = submitted.get(item.product.id) ?? 0;
    if (orderedQuantity <= 0) return [item];
    const remaining = item.quantity - orderedQuantity;
    if (remaining <= 0) return [];
    return [{ ...item, quantity: remaining }];
  });
}
export function checkoutDraftKey(cart: CartItem[], version: number, fulfillment: string, address: unknown, coupon: string | null, paymentMethod?: string): string {
  return JSON.stringify({ items: cart.map(item => [item.product.id, item.quantity]), version, fulfillment, address, coupon, ...(paymentMethod ? { paymentMethod } : {}) });
}
export function mergeReorderItems(cart: CartItem[], additions: { product: CartProduct; quantity: number }[]): CartItem[] {
  let next = [...cart];
  for (const { product, quantity } of additions) {
    if (!Number.isSafeInteger(quantity) || quantity < 1) throw new Error('Invalid reorder quantity.');
    const existing = next.find(item => item.product.id === product.id);
    next = existing ? next.map(item => item.product.id === product.id ? { product, quantity: item.quantity + quantity } : item) : [...next, { product, quantity }];
  }
  return next;
}
