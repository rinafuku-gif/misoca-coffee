import { clearExperienceCartPurpose, readExperienceCartPurpose } from "./experience-cart-purpose";
import { quantityAfterAdd } from "./bean-cart";
import { z } from "zod";
import { beanGramsSchema, isBatchedBean } from "./roast-batch";
import { PURCHASE_STORAGE_KEY, RECEIVING_METHODS, type BuyerStatus, type PurchaseCancellationResult } from "./purchaser-status";
import { checkoutFormWireSchema } from "./checkout-form";

export const PURCHASE_SESSION_KEY = "misoca-ec-purchase-session-v1";
export const cartLinesSchema = z.array(z.object({ skuId: z.string().min(1).max(128), quantity: z.number().int().min(1).max(20), grams: beanGramsSchema.optional() }).strict().refine(line => line.grams === undefined || (line.quantity === 1 && isBatchedBean(line.skuId)))).max(20).refine(lines => new Set(lines.map(l => l.skuId)).size === lines.length);
/** Chosen receiving method. Saved only when it is not shipping, so a shipping
 * cart and a shipping attempt are stored exactly as before. The attempt keeps
 * its own copy: returning to the same payment must send the same method. */
const receivingMethodSchema = z.enum(RECEIVING_METHODS).optional();
// form: the purchase form exactly as first sent, so 「お支払いに戻る」 resends the same
// request. Present only once the form is on the wire (CHECKOUT_FORM_ON_WIRE).
export const purchaseAttemptSchema = z.object({ purchaseKey: z.string().regex(/^[a-f0-9]{64}$/), lines: cartLinesSchema, acceptedQuote: z.string().regex(/^[a-f0-9]{64}$/), settledOrderId: z.string().optional(), cancelRequested: z.literal(true).optional(), deliveryMethod: receivingMethodSchema, form: checkoutFormWireSchema.optional() }).strict();
const sessionSchema = z.object({ version: z.literal(1), cart: cartLinesSchema, attempt: purchaseAttemptSchema.nullable(), history: z.array(z.object({ purchaseKey: z.string().regex(/^[a-f0-9]{64}$/), orderReference: z.string() }).strict()).max(1000), viewKey: z.string().regex(/^[a-f0-9]{64}$/).nullable(), deliveryMethod: receivingMethodSchema }).strict();
export type PurchaseSession = z.infer<typeof sessionSchema>;
export type PurchaseAttempt = z.infer<typeof purchaseAttemptSchema>;
type StoragePort = Pick<Storage, "getItem" | "setItem">;
export function readPurchaseSession(storage: StoragePort): PurchaseSession {
  const raw = storage.getItem(PURCHASE_SESSION_KEY);
  return raw === null ? { version: 1, cart: [], attempt: null, history: [], viewKey: null } : sessionSchema.parse(JSON.parse(raw));
}
export function writePurchaseSession(storage: StoragePort, session: PurchaseSession) {
  // A single browser-storage write makes cart adjustment and its receipt atomic.
  const serialized = JSON.stringify(sessionSchema.parse(session)); storage.setItem(PURCHASE_SESSION_KEY, serialized);
  if (storage.getItem(PURCHASE_SESSION_KEY) !== serialized) throw new Error("PURCHASE_STORAGE_UNAVAILABLE");
}
export function addCatalogItemToCart(storage: StoragePort, product: { skuId: string; maxQuantity: number; maxGrams?: number }) {
  const saved = readPurchaseSession(storage);
  if (saved.attempt || (!saved.history.length && purchaseKeyForStatus(storage))) return "pending";
  const current = saved.cart.find(line => line.skuId === product.skuId);
  const grams = current?.grams === undefined ? undefined : current.grams + 300;
  const quantity = grams === undefined ? quantityAfterAdd(product, current?.quantity ?? 0) : 1;
  if (quantity === null || (grams !== undefined && (!beanGramsSchema.safeParse(grams).success || grams > (product.maxGrams ?? 0)))) return "limit";
  if (!current && saved.cart.length >= 20) return "full";
  const line = { skuId: product.skuId, quantity, ...(grams === undefined ? {} : { grams }) };
  const cart = current ? saved.cart.map(item => item.skuId === product.skuId ? line : item) : [...saved.cart, line];
  writePurchaseSession(storage, { ...saved, cart });
  return "added";
}

export function addBrowserCatalogItem(product: Parameters<typeof addCatalogItemToCart>[1]) {
  return addCatalogItemToCart(sessionStorage, product);
}

export const cartAddNotice = {
  failed: "カートに保存できませんでした。もう一度お試しください。",
  pending: "お手続き中のご注文があります。カートでご確認ください。",
  limit: "この商品は購入できる上限までカートに入っています。",
  full: "一度に選べる商品は20種類までです。カートで内容をご確認ください。",
};

/** The cart's chosen method; `undefined` (shipping) removes the key entirely. */
export function withDeliveryMethod(session: PurchaseSession, method: PurchaseSession["deliveryMethod"]): PurchaseSession {
  const next = { ...session }; delete next.deliveryMethod;
  return method === undefined ? next : { ...next, deliveryMethod: method };
}
export function purchaseKeyForStatus(storage: StoragePort) {
  const session = readPurchaseSession(storage);
  return session.viewKey ?? session.attempt?.purchaseKey ?? storage.getItem(PURCHASE_STORAGE_KEY) ?? "";
}
export function reconcilePurchasedCart(storage: StoragePort, key: string, status: BuyerStatus) {
  const session = readPurchaseSession(storage); const attempt = session.attempt;
  if (status.payment !== "confirmed" || !attempt || key !== attempt.purchaseKey || attempt.settledOrderId) return session;
  const sorted = (lines: { skuId: string; quantity: number }[]) => JSON.stringify(lines.map(l => ({ skuId: l.skuId, quantity: l.quantity })).sort((a, b) => a.skuId < b.skuId ? -1 : a.skuId > b.skuId ? 1 : 0));
  if (sorted(attempt.lines) !== sorted(status.items)) throw new Error("PURCHASE_RECEIPT_MISMATCH");
  if (attempt.lines.some(line => line.grams !== undefined && !status.items.some(item => item.skuId === line.skuId && item.unit === `${line.grams}g・豆`))) throw new Error("PURCHASE_RECEIPT_MISMATCH");
  const bought = new Map(attempt.lines.map(l => [l.skuId, l.quantity]));
  const cart = session.cart.map(l => ({ ...l, quantity: Math.max(0, l.quantity - (bought.get(l.skuId) ?? 0)) })).filter(l => l.quantity > 0);
  const next = { ...session, cart, attempt: { ...attempt, settledOrderId: status.orderReference } };
  writePurchaseSession(storage, next);
  if (attempt.lines.some(line => readExperienceCartPurpose(storage, line.skuId))) clearExperienceCartPurpose(storage);
  return next;
}
export function allowedCheckoutLocation(value: string, origin: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "checkout.stripe.com" && url.port === "" && !url.username && !url.password
      || origin === "http://127.0.0.1:3133" && url.origin === origin && url.pathname === "/fixture/payment" && !url.username && !url.password;
  } catch { return false; }
}

export function markCheckoutCancellation(storage: StoragePort, purchaseKey: string) {
  const session = readPurchaseSession(storage);
  if (session.attempt?.purchaseKey !== purchaseKey) return session;
  const next = { ...session, attempt: { ...session.attempt, cancelRequested: true as const }, viewKey: purchaseKey };
  writePurchaseSession(storage, next); return next;
}
export function applyCheckoutCancellation(storage: StoragePort, purchaseKey: string, result: PurchaseCancellationResult) {
  const session = readPurchaseSession(storage);
  if (session.attempt?.purchaseKey !== purchaseKey) return session;
  const noOrder = result.cancellation === "not_created" && result.orderMayExist === false;
  const closed = "status" in result && result.status.cancellation === "closed" && result.status.payment === "closed";
  if (!noOrder && !closed) return session;
  const history = closed && "status" in result && !session.history.some(h => h.orderReference === result.status.orderReference)
    ? [...session.history, { purchaseKey, orderReference: result.status.orderReference }] : session.history;
  const next = { ...session, attempt: null, history, viewKey: noOrder ? null : purchaseKey };
  // Cancellation is not a purchase: preserve every cart item.
  writePurchaseSession(storage, next); return next;
}
