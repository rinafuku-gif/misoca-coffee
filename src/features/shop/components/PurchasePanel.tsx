"use client";

import { experienceCancellationPolicy } from "@/features/reservation/cancellation-policy";


import { PurchaseBrandBar, purchaseUi } from "./PurchaseBrand";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import Link from "next/link";
import { z } from "zod";
import { PageHero } from "@/shared/ui/PageHero";
import { ScrollReveal } from "@/shared/ui/ScrollReveal";
import { CoffeeSelection } from "@/features/roast-diagnosis/CoffeeSelection";
import type { Country, Flavor } from "@/features/roast-diagnosis/coffee-selection";
import { isRoastBean, preferencesForCart, type RoastLevel, type RoastPreferences } from "../roast-preferences";
import { readRoastAttempt, readRoastDraft, saveRoastAttempt, saveRoastDraft } from "../roast-preference-session";
import { RoastPreferenceFields } from "./RoastPreferenceFields";
import { roastChoice, roastChoices, type RoastChoice } from "../product-merchandising";
import { beanPageId, groupCatalogItems, joinCatalogWithDisplay, readBeanDisplays, type BeanDisplay } from "../bean-display";
import { catalogProductSchema, catalogSchema, postPurchase as post, roastingGiftProduct, type Catalog } from "../purchase-catalog";
import { lineShopSource } from "../line-shop-source";
import { addCatalogItemToCart, cartAddNotice } from "../purchase-session";
import { readMoreCatalogPages } from "../purchase-catalog";
import { isGroupTicketLine } from "../roasting-group-ticket";
import { isRoastingTicketGuests, isRoastingTicketLine, roastingTicketParty, roastingTicketSku } from "../roasting-ticket-tier";
import { cartSubtotal, drawerLines, quantityAfterAdd } from "../bean-cart";
import { reportPublicCheckout, reportPublicCommerce } from "@/features/discovery/commerce-events";
import { BeanCard, type BeanItem } from "./BeanCard";
import { clearExperienceCartPurpose } from "../experience-cart-purpose";
import { beanPurchaseRecommendations } from "../gift-purchase-recommendations";
import { BeanDetailModal } from "./BeanDetailModal";
import { batchClosesText, batchDateText, batchOrderName, beanGramsSchema, isBatchedBean, roastBatchSchema } from "../roast-batch";
import { groupTshirts, TshirtCard, TshirtDetail } from "./TshirtProducts";
import { isTshirtSku, tshirtShippingBreakdownSchema } from "../tshirt";
import { CartButton, CartDrawer } from "./CartDrawer";
import { CheckoutTerms, MethodPicker, PaymentPendingBanner } from "./CheckoutParts";
import { FreshnessStrip, NewArrivalBanner } from "./shop-catalog-parts";
import { purchaserStatusSchema } from "../purchaser-status";
import { PurchaseLegalLinks } from "./PurchaseTerms";
import { UnlistedCartItems } from "./UnlistedCartItems";
import { recoverRejectedCheckout, unlistedCartLines, shippingFailureNotice } from "../purchase-recovery";
import { allowedCheckoutLocation, applyCheckoutCancellation, markCheckoutCancellation, purchaseKeyForStatus, readPurchaseSession, reconcilePurchasedCart, withDeliveryMethod, writePurchaseSession, type PurchaseAttempt, type PurchaseSession } from "../purchase-session";
import { checkoutRequestBody, quoteRequestBody, receivingCopy, requestedMethod, selectableMethods, shippingFeeLabel, type DeliveryMethod } from "../receiving-method";
import { receptionPauseNotice } from "../reception-notice";
import { checkoutCopy } from "../checkout-copy";
import { checkoutFormWire, emptyCheckoutForm, localDeliveryAllowed, readCheckoutFormDraft, validateCheckoutForm, writeCheckoutFormDraft, type CheckoutFormDraft, type FormField } from "../checkout-form";
import { CheckoutFormFields, fieldId } from "./CheckoutForm";
import { emptyGiftDelivery, giftDeliveryWire } from "../gift-delivery";
import { GiftCardSuggestions, GiftDeliveryFields } from "./GiftDeliveryFields";
import { isAttemptConflict, isCheckoutRefused, isFormRefused, readRestartOutcome } from "../checkout-outcome";
import { usePageStartsAtTop } from "./use-page-top";
import { readShopItemAdd, readShopItemKey, readShopShirtCode, shopItemTarget, withoutShopItemAdd } from "../shop-item-link";

export { catalogSchema };
const quotationSchema = z.object({ items: z.array(catalogProductSchema.omit({ maxQuantity: true }).extend({ quantity: z.number().int().min(1).max(20) })).max(20), total: z.number().int().nonnegative(), shipping: z.number().int().nonnegative(), roastBatch: roastBatchSchema.optional(), shippingBreakdown: tshirtShippingBreakdownSchema.optional(), acceptedQuote: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
type Quotation = z.infer<typeof quotationSchema>;
const money = (value: number) => `¥${value.toLocaleString("ja-JP")}`;
const button = purchaseUi.primary;
function purchaseNotice(error: unknown, fallback: string) {
  return error instanceof Error && error.message === "PURCHASE_BUSY" ? checkoutCopy.busy : fallback;
}
async function suggestGiftCard(details: {relationship:string;occasion:string;thought:string}): Promise<string[]> {
  const response = await fetch("/api/ec/gift-card-draft", {method:"POST",cache:"no-store",credentials:"omit",redirect:"error",
    headers:{"content-type":"application/json"},body:JSON.stringify(details)});
  if (!response.ok) throw Error("GIFT_CARD_DRAFT_UNAVAILABLE");
  return (await response.json()).options;
}

export function PurchasePanel({ shopRoot = false, giftCards = false }: { shopRoot?: boolean; giftCards?: boolean } = {}) {
  const [session, setSession] = useState<PurchaseSession | null>(null);
  const [roastFilter, setRoastFilter] = useState<RoastChoice | "all">("all");
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [batchClock, setBatchClock] = useState(() => Date.now());
  const showRoastSchedule = catalog?.roastBatch !== undefined;
  const batchClosesAt = catalog?.roastBatch?.closesAt;
  const batchClosed = catalog?.roastBatch === null || (batchClosesAt !== undefined && batchClock >= batchClosesAt);
  const cartHasBean = session?.cart.some(line => isBatchedBean(line.skuId)) ?? false;
  useEffect(() => {
    if (batchClosesAt === undefined) return;
    let timer: ReturnType<typeof setTimeout>;
    function update() {
      const now = Date.now();
      setBatchClock(now);
      if (batchClosesAt !== undefined && now < batchClosesAt) timer = setTimeout(update, Math.min(batchClosesAt - now, 2_147_483_647));
    }
    timer = setTimeout(update, 0);
    return () => clearTimeout(timer);
  }, [batchClosesAt]);
  const [coffeeFlavor, setCoffeeFlavor] = useState<Flavor | "">("");
  const [coffeeCountry, setCoffeeCountry] = useState<Country | "">("");
  const [quotation, setQuotation] = useState<Quotation | null>(null);
  const [quotedMethod, setQuotedMethod] = useState<DeliveryMethod>("shipping");
  const [busy, setBusy] = useState(true); const inFlight = useRef(false);
  const alive = useRef(true);
  const cancellationIntents = useRef(new Set<string>());
  const [catalogLabels, setCatalogLabels] = useState(new Map<string, string>());
  const [physicalSkus, setPhysicalSkus] = useState(new Set<string>());
  const [catalogStale, setCatalogStale] = useState(false);
  const [notice, setNotice] = useState(""); const [fatal, setFatal] = useState(false);
  // 「お支払い画面を開けませんでした」: kept apart from `notice` so the total that is
  // asked for right after does not wipe it; cleared on the next press.
  const [refused, setRefused] = useState(false);
  // The purchase form. Errors show under a field once it was left, or for every
  // field after 「お支払いへ進む」 was pressed with something missing.
  const [roastDraft, setRoastDraft] = useState<RoastPreferences>([]);
  const [form, setForm] = useState<CheckoutFormDraft>(emptyCheckoutForm);
  const [giftDraft, setGiftDraft] = useState(emptyGiftDelivery);
  const [touched, setTouched] = useState(new Set<FormField>()); const [submitted, setSubmitted] = useState(false);
  // The server refused the form (400): one short line next to the pay button.
  const [formRefused, setFormRefused] = useState(false);
  // 409 ATTEMPT_CONFLICT is answered once per press (no loops).
  const conflictHandled = useRef(false);
  // Presentation only: Notion display rows, photo failures, the open detail and
  // the cart panel. None of it is sent with a quote or a checkout.
  const [displays, setDisplays] = useState<BeanDisplay[]>([]);
  const [failedImages, setFailedImages] = useState(new Set<string>());
  const [detailRecommendationCatalog, setDetailRecommendationCatalog] = useState<Catalog | null>(null);
  const [detailCartNotice, setDetailCartNotice] = useState("");
  const [detailSku, setDetailSku] = useState<string | null>(null);
  const [tshirtCode, setTshirtCode] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [drawerStep, setDrawerStep] = useState<"cart" | "checkout">("cart");
  const [added, setAdded] = useState<string | null>(null); const addedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The total is asked for once per (cart, method) while the checkout section is
  // open. A failed quote is not repeated by itself (no request loops).
  const lastQuoteKey = useRef("");
  const settledChecked = useRef(false);
  usePageStartsAtTop();
  useEffect(() => {
    if (!showRoastSchedule || window.location.hash !== "#roast-schedule") return;
    const frame = requestAnimationFrame(() => document.getElementById("roast-schedule")?.scrollIntoView({ block: "start", behavior: "instant" }));
    return () => cancelAnimationFrame(frame);
  }, [showRoastSchedule]);
  useEffect(() => {
    // Optional display data. A failure only means cards without photos; it never
    // blocks, hides or changes what the catalog sells.
    let live = true; const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 10000);
    void readBeanDisplays(controller.signal).then(items => { if (live && items.length) setDisplays(items); }).finally(() => clearTimeout(timer));
    return () => { live = false; clearTimeout(timer); controller.abort(); clearTimeout(addedTimer.current); };
  }, []);
  useEffect(() => {
    alive.current = true;
    let live = true;
    void (async () => {
      try {
        const saved = readPurchaseSession(sessionStorage);
        if (!saved.attempt && !saved.history.length && purchaseKeyForStatus(sessionStorage)) throw new Error("OLDER_PURCHASE_PRESENT");
        const result = await post("catalog", {});
        if (!result.ok) throw new Error("CATALOG_UNAVAILABLE");
        let loaded = catalogSchema.parse(result.body);
        const search = window.location.search;
        const linked = shopRoot && !saved.attempt && !readShopItemAdd(search) ? readShopItemKey(search) : null;
        if (!shopRoot && new URLSearchParams(search).get("cart") === "1" && !saved.attempt && saved.cart.length) {
          loaded = await readMoreCatalogPages(loaded).catch(() => loaded);
        } else if (readShopItemKey(search) === "roasting-gift" && loaded.roastingGiftSku && !saved.attempt) {
          loaded = await readMoreCatalogPages(loaded, loaded.roastingGiftSku).catch(() => loaded);
        } else if (linked && beanPageId(linked) && loaded.nextOffset !== null && !loaded.items.some(item => item.skuId === linked)) {
          loaded = await readMoreCatalogPages(loaded, linked).catch(() => loaded);
        }
        if (live) { rememberCatalog(loaded); setSession(saved); setCatalog(loaded); setForm(readCheckoutFormDraft(sessionStorage)); setRoastDraft(preferencesForCart(readRoastDraft(sessionStorage), saved.cart)); }
      } catch (error) {
        if (live) { setFatal(true); setNotice(purchaseNotice(error, checkoutCopy.loadFailed)); }
      } finally { if (live) setBusy(false); }
    })();
    return () => { live = false; alive.current = false; };
  }, [shopRoot]);
  function save(next: PurchaseSession) { writePurchaseSession(sessionStorage, next); setSession(next); }
  function rememberCatalog(next: Catalog) {
    setCatalogLabels(previous => new Map([...previous, ...next.items.map(item => [item.skuId, `${item.name} ${item.unit}`] as const)]));
    setPhysicalSkus(previous => { const skus = new Set(previous); for (const item of next.items) { if (item.kind === "physical") skus.add(item.skuId); else skus.delete(item.skuId); } return skus; });
  }
  // Receiving method: offered by the catalog answer, chosen only while a shipped
  // product is in the cart. `method` is what the next quote asks for; a quote
  // taken for another method is never shown or paid (`currentQuotation`).
  const methodChoices = session && catalog ? selectableMethods(catalog.deliveryMethods, session.cart.some(line => physicalSkus.has(line.skuId))) : [];
  const method = requestedMethod(session?.deliveryMethod, methodChoices);
  const currentQuotation = quotation && quotedMethod === method ? quotation : null;
  const giftInCart = currentQuotation?.items.some(item => item.kind === "gift") ?? false;
  const needsGiftCheckout = shopRoot && giftInCart;
  const giftOnly = giftInCart && currentQuotation?.items.every(item => item.kind === "gift") === true;
  const giftAvailable = !giftInCart || currentQuotation?.items.every(item => item.kind !== "gift" || isGroupTicketLine({...item,price:item.unitPrice}) || Boolean(catalog?.roastingGiftSku && isRoastingTicketLine(catalog.roastingGiftSku,{...item,price:item.unitPrice})));
  const giftSku = catalog?.roastingGiftSku;
  const partyChoices = giftSku && catalog ? catalog.items.filter(item => item.maxQuantity > 0
    && isRoastingTicketLine(giftSku,{...item,price:item.unitPrice}))
    .sort((a,b) => roastingTicketParty(giftSku,a.skuId)! - roastingTicketParty(giftSku,b.skuId)!) : [];
  const gift = giftInCart ? giftDeliveryWire(giftDraft) : undefined;
  async function send(action: string, body: unknown, campaign?: string) {
    const result = campaign ? await post(action, body, campaign) : await post(action, body);
    if (!alive.current) throw new Error("PAGE_LEFT");
    return result;
  }
  async function run(action: () => Promise<void>) {
    if (inFlight.current) return; inFlight.current = true; setBusy(true); setNotice("");
    try { await action(); } catch (error) { if (alive.current) setNotice(purchaseNotice(error, checkoutCopy.network)); }
    finally { inFlight.current = false; if (alive.current) setBusy(false); }
  }
  async function refreshCatalog(message: string) {
    setQuotation(null); setCatalogStale(true); setNotice(message);
    try {
      const result = await send("catalog", {});
      if (!result.ok) throw new Error("CATALOG_UNAVAILABLE");
      const next = catalogSchema.parse(result.body);
      rememberCatalog(next); setCatalog(next); setCatalogStale(false);
    } catch {
      // Preserve a proven no-order outcome even if this read fails. Never turn
      // a failed catalog read into an unknown charge or discard the cart.
      if (alive.current) setNotice(`${message} 商品一覧の更新はできませんでした。「商品一覧を更新」を押してください。`);
    }
  }
  function loadMoreProducts() {
    if (!catalog || catalog.nextOffset === null || busy || catalogStale) return;
    const offset = catalog.nextOffset;
    void run(async () => {
      const result = await send("catalog", { offset });
      if (!result.ok) throw new Error("CATALOG_UNAVAILABLE");
      const next = catalogSchema.parse(result.body);
      rememberCatalog(next);
      setCatalog({ ...next, items: [...catalog.items, ...next.items.filter(item => !catalog.items.some(old => old.skuId === item.skuId))] });
    });
  }
  function quantity(skuId: string, value: number, grams?: number): boolean {
    if (!session || session.attempt || busy) return false;
    if (grams !== undefined) {
      const item = catalog?.items.find(item => item.skuId === skuId);
      if (!beanGramsSchema.safeParse(grams).success || !isBatchedBean(skuId) || grams > (item?.maxGrams ?? 0) || batchClosed) return false;
    }
    if (value > 0 && !session.cart.some(l => l.skuId === skuId) && session.cart.length >= 20) { setNotice("一度に選べる商品は20種類までです。先に選んだ商品の数量を0にすると外せます。"); return false; }
    try {
      const cart = session.cart.filter(l => l.skuId !== skuId); if (value > 0) cart.push({ skuId, quantity: value, ...(grams === undefined ? {} : { grams }) });
      save({ ...session, cart }); setQuotation(null); setNotice("");
      if (value === 0) {
        if (giftSku && roastingTicketParty(giftSku,skuId) !== undefined && !cart.some(line=>roastingTicketParty(giftSku,line.skuId) !== undefined)) { clearExperienceCartPurpose(sessionStorage); setGiftDraft(emptyGiftDelivery); }
        const pruned = roastDraft.filter(item => item.skuId !== skuId);
        setRoastDraft(pruned);
        try { saveRoastDraft(sessionStorage, pruned); } catch { /* Removed lines are also filtered before checkout. */ }
      }
      return true;
    } catch { setNotice("カートを保存できません。内容を保持できるまで決済は始めません。"); return false; }
  }
  function chooseParty(currentSku: string, guests: number) {
    if (!giftSku || !session || busy || session.attempt || !isRoastingTicketGuests(guests)) return;
    const nextSku = roastingTicketSku(giftSku,guests);
    if (currentSku === nextSku) return;
    const item = partyChoices.find(product=>product.skuId===nextSku);
    const current = session.cart.find(line=>line.skuId===currentSku);
    if (!item || !current) return;
    const quantity = current.quantity + (session.cart.find(line=>line.skuId===nextSku)?.quantity ?? 0);
    if (quantity>item.maxQuantity) { setNotice("その人数のチケットを追加できる在庫がありません。"); return; }
    try {
      const cart = session.cart.filter(line=>line.skuId!==currentSku && line.skuId!==nextSku);
      save({...session,cart:[...cart,{skuId:nextSku,quantity}]});
      setQuotation(null);
      setNotice("");
    } catch { setNotice("人数を保存できませんでした。もう一度お選びください。"); }
  }
  function chooseRoast(skuId: string, level?: RoastLevel) {
    if (!session || session.attempt || busy || !isRoastBean(skuId) || !session.cart.some(line => line.skuId === skuId)) return;
    const next = preferencesForCart(roastDraft, session.cart).filter(item => item.skuId !== skuId);
    if (level) next.push({ skuId, level });
    try {
      saveRoastDraft(sessionStorage, next);
      setRoastDraft(next);
      setNotice("");
    } catch { setNotice("焙煎度のご希望を保存できませんでした。もう一度お選びください。"); }
  }
  function chooseMethod(next: DeliveryMethod) {
    if (!session || session.attempt || busy || !methodChoices.includes(next) || next === method) return;
    try {
      save(withDeliveryMethod(session, next === "shipping" ? undefined : next)); setQuotation(null); setNotice("");
    } catch { setNotice(receivingCopy.saveFailed); }
  }
  async function preview() {
    if (!session?.cart.length || catalogStale) return;
    setQuotation(null);
    const result = await send("quote", quoteRequestBody(session.cart, method));
    if (!result.ok) {
      const shippingNotice = shippingFailureNotice(result.body);
      if (shippingNotice) { setNotice(shippingNotice); return; }
      await refreshCatalog(checkoutCopy.quoteFailed); return;
    }
    setQuotation(quotationSchema.parse(result.body)); setQuotedMethod(method); setNotice("");
  }
  // isNewPurchase: true only when called from begin() with a purchaseKey it just
  // generated in this tab (G-4). 「お支払いに戻る」 calls this with its existing
  // attempt and leaves it false; a prior attempt with that key may already have
  // created an order, so SALES_PAUSED is never read as "no order" there.
  async function checkout(attempt: PurchaseAttempt, isNewPurchase = false) {
    const current = readPurchaseSession(sessionStorage);
    save({ ...current, viewKey: attempt.purchaseKey });
    const campaign = isNewPurchase ? lineShopSource(new URLSearchParams(window.location.search).get("from_line")) : undefined;
    const result = await send("checkout", checkoutRequestBody(attempt, readRoastAttempt(sessionStorage, attempt.purchaseKey)), campaign);
    const latest = readPurchaseSession(sessionStorage);
    // 「やり直す」 was pressed meanwhile: never open a new payment page.
    if (latest.attempt?.purchaseKey !== attempt.purchaseKey || latest.attempt.cancelRequested || cancellationIntents.current.has(attempt.purchaseKey)) return;
    // Stripe refused the payment page and the server ended that order (409, or
    // the same key replayed: 200 with no page and payment closed). Clear the
    // attempt; the next 「お支払いへ進む」 starts a new one with a new key.
    if (isCheckoutRefused(result.ok, result.body)) { save({ ...latest, attempt: null, viewKey: null }); setRefused(true); openCheckout(); return; }
    // The form broke a rule: nothing was accepted, so no banner; fix and press again.
    if (isFormRefused(result.ok, result.body)) { save({ ...latest, attempt: null, viewKey: null }); setFormRefused(true); setSubmitted(true); openCheckout(); return; }
    // Same key, different input: end the old checkout and continue with a new key.
    if (isAttemptConflict(result.ok, result.body)) { await replaceAttempt(attempt); return; }
    if (!result.ok) {
      const recovered = recoverRejectedCheckout(latest, attempt.purchaseKey, result.body, { isNewPurchase });
      if (recovered) { save(recovered.session); await refreshCatalog(recovered.notice); return; }
      // Unknown outcome: keep the attempt. The banner offers お支払いに戻る / やり直す.
      showPending(); return;
    }
    purchaserStatusSchema.parse(result.body.status);
    if (result.body.checkoutUrl === null) { window.location.assign("/shop/success"); return; }
    if (typeof result.body.checkoutUrl !== "string" || !allowedCheckoutLocation(result.body.checkoutUrl, location.origin)) throw new Error("CHECKOUT_DESTINATION_INVALID");
    if (shopRoot && isNewPurchase) reportPublicCheckout();
    window.location.assign(result.body.checkoutUrl);
  }
  function newPurchaseKey() {
    const bytes = crypto.getRandomValues(new Uint8Array(32)); return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  }
  /** Shows the form's problems (all fields) and moves to the first one. */
  function formProblems(target: DeliveryMethod) {
    const invalid = Object.keys(validateCheckoutForm(form, target, giftOnly)) as FormField[];
    if (invalid.length) { setSubmitted(true); requestAnimationFrame(() => document.getElementById(fieldId(invalid[0]))?.focus()); }
    else if (gift === null) { setSubmitted(true); requestAnimationFrame(() => document.getElementById("gift-delivery")?.focus()); }
    return invalid.length > 0 || gift === null;
  }
  async function begin() {
    if (!session || session.attempt || !currentQuotation || catalogStale || !catalog?.acceptingOrders) return;
    if ((batchClosed && cartHasBean) || !giftAvailable || needsGiftCheckout) return;
    setRefused(false); setFormRefused(false); conflictHandled.current = false;
    if (formProblems(method) || gift === null) return;
    const purchaseKey = newPurchaseKey();
    const attempt: PurchaseAttempt = { purchaseKey, lines: session.cart, acceptedQuote: currentQuotation.acceptedQuote, ...(method === "shipping" ? {} : { deliveryMethod: method }), form: checkoutFormWire(form, method, gift, giftOnly) };
    saveRoastAttempt(sessionStorage, purchaseKey, preferencesForCart(roastDraft, session.cart));
    // Save the exact attempt atomically BEFORE an external outcome can become unknown.
    save({ ...session, attempt, viewKey: purchaseKey }); await checkout(attempt, true);
  }
  /** 409 ATTEMPT_CONFLICT: end the previous checkout (one cancel request), then
   * the same lines, quote and method with the current form under a NEW key. */
  async function replaceAttempt(previous: PurchaseAttempt) {
    if (conflictHandled.current) { showPending(); return; }
    conflictHandled.current = true;
    const outcome = await endAttempt(previous.purchaseKey);
    if (outcome !== "ended") return;
    if (previous.form?.gift) { openCheckout(); return; }
    const target = previous.deliveryMethod ?? "shipping";
    if (formProblems(target)) { openCheckout(); return; }
    const purchaseKey = newPurchaseKey(), current = readPurchaseSession(sessionStorage);
    const attempt: PurchaseAttempt = { purchaseKey, lines: previous.lines, acceptedQuote: previous.acceptedQuote, ...(previous.deliveryMethod ? { deliveryMethod: previous.deliveryMethod } : {}), form: checkoutFormWire(form, target) };
    saveRoastAttempt(sessionStorage, purchaseKey, readRoastAttempt(sessionStorage, previous.purchaseKey));
    save({ ...current, attempt, viewKey: purchaseKey }); await checkout(attempt, true);
  }
  // 「やり直す」: ONE cancel request for the previous checkout (never resent by
  // itself). Ended → straight back to the checkout section, cart kept.
  async function restart() {
    if (!session?.attempt) return;
    if (await endAttempt(session.attempt.purchaseKey) === "ended") { setQuotation(null); openCheckout(); }
  }
  /** ONE cancel request for a previous checkout. ended → the attempt is cleared
   * (cart kept); toStatus → the status page; retry → one line on the banner. */
  async function endAttempt(key: string): Promise<"ended" | "toStatus" | "retry"> {
    cancellationIntents.current.add(key);
    setSession(markCheckoutCancellation(sessionStorage, key));
    const result = await send("cancel", { purchaseKey: key, confirmed: true });
    const outcome = readRestartOutcome(result.ok, result.body);
    if (outcome.kind === "toStatus") { save({ ...readPurchaseSession(sessionStorage), viewKey: key }); location.assign("/shop/success"); return "toStatus"; }
    if (outcome.kind === "ended") {
      const next = applyCheckoutCancellation(sessionStorage, key, outcome.result);
      if (!next.attempt) { cancellationIntents.current.delete(key); setSession(next); return "ended"; }
    }
    setNotice(checkoutCopy.restartRetry); showPending(); return "retry";
  }
  async function anotherOrder() {
    if (!session?.attempt) return;
    const result = await send("status", { purchaseKey: session.attempt.purchaseKey });
    if (cancellationIntents.current.has(session.attempt.purchaseKey)) return;
    if (!result.ok) throw new Error("STATUS_UNAVAILABLE");
    const status = purchaserStatusSchema.parse(result.body.status);
    if (status.payment !== "confirmed") return;
    const updated = reconcilePurchasedCart(sessionStorage, session.attempt.purchaseKey, status);
    const history = updated.history.some(h => h.orderReference === status.orderReference) ? updated.history : [...updated.history, { purchaseKey: session.attempt.purchaseKey, orderReference: status.orderReference }];
    // A new order starts from shipping again; the finished order keeps its own method on the server.
    save({ ...withDeliveryMethod(updated, undefined), attempt: null, history }); setQuotation(null);
    setRoastDraft(previous => preferencesForCart(previous, updated.cart));
  }
  /** Opens the cart panel on the checkout section; its total is asked for right away. */
  function openCheckout() { lastQuoteKey.current = ""; setDetailSku(null); setDrawerStep("checkout"); setCartOpen(true); }
  /** An unfinished checkout: close the panel and start the page at the banner. */
  function showPending() {
    setCartOpen(false); setDrawerStep("cart");
    requestAnimationFrame(() => { const target = document.getElementById("payment-pending"); target?.scrollIntoView({ block: "start", behavior: "instant" }); target?.focus({ preventScroll: true }); });
  }
  // A paid order kept in this tab (back from the status page): read its status
  // once (a read, not an order) and start a fresh cart. No button to press.
  const finishSettled = useEffectEvent(() => { void run(anotherOrder); });
  const settled = Boolean(session?.attempt?.settledOrderId);
  useEffect(() => {
    if (!settled || busy || settledChecked.current) return;
    settledChecked.current = true; finishSettled();
  }, [settled, busy]);
  const selected = session?.cart.reduce((sum, l) => sum + l.quantity, 0) ?? 0;
  const quoteKey = session && !session.attempt && session.cart.length && !(batchClosed && cartHasBean) ? `${JSON.stringify(session.cart)}|${method}` : "";
  const requestQuote = useEffectEvent(() => { void run(preview); });
  useEffect(() => {
    if (!cartOpen || drawerStep !== "checkout" || !quoteKey || busy || catalogStale || currentQuotation || lastQuoteKey.current === quoteKey) return;
    lastQuoteKey.current = quoteKey; requestQuote();
  }, [cartOpen, drawerStep, quoteKey, busy, catalogStale, currentQuotation]);
  // Presentation of the selection. Every catalog item is shown (with or without
  // display data); adding goes through quantity(), the same path as before.
  const beans: BeanItem[] = catalog ? joinCatalogWithDisplay(catalog.items.filter(item => item.kind === "physical" || !shopRoot && item.skuId === catalog.roastingGiftSku), displays) : [];
  const coffeeRoasts = new Set(beans.filter(item => item.skuId.startsWith("bn_")).map(item => roastChoice(item.display?.roast)));
  const availableRoasts = roastChoices.filter(choice => coffeeRoasts.has(choice.key) || roastFilter === choice.key);
  const detail = beans.find(item => item.skuId === detailSku) ?? null;
  const tshirts = groupTshirts(beans.filter(item => isTshirtSku(item.skuId)));
  const tshirtDetail = tshirts.find(group => group.code === tshirtCode);
  const blocked = busy || Boolean(session?.attempt);
  const qtyOf = (skuId: string) => session?.cart.find(l => l.skuId === skuId)?.quantity ?? 0;
  const failImage = (skuId: string) => setFailedImages(previous => new Set(previous).add(skuId));
  /** 「カートに入れる」: true when one more was saved. */
  function addOne(item: BeanItem): boolean {
    if ((batchClosed && isBatchedBean(item.skuId)) || (item.kind === "gift" && (!catalog || catalogStale || !roastingGiftProduct(catalog)))) return false;
    const weight = session?.cart.find(line => line.skuId === item.skuId)?.grams;
    const next = quantityAfterAdd(item, qtyOf(item.skuId));
    if (next === null || !(weight === undefined ? quantity(item.skuId, next) : quantity(item.skuId, 1, weight + 300))) return false;
    reportPublicCommerce("add_to_cart", item);
    setAdded(item.skuId); clearTimeout(addedTimer.current); addedTimer.current = setTimeout(() => setAdded(null), 1200);
    return true;
  }
  // /shop?item=<key> (from a product page): once the catalog is shown, move once to
  // that product and mark it. Without a known key nothing happens (the page stays at
  // the top). Never while a checkout is unfinished or the cart panel is open.
  // With &add=1 (a product page's 「カートに入れる」): the flag is dropped from the address
  // first, then this screen's own 「カートに入れる」 (addOne) and the cart opens.
  const [linkedSku, setLinkedSku] = useState<string | null>(null);
  const itemLinkHandled = useRef(false);
  const goToLinkedItem = useEffectEvent(() => {
    const key = readShopItemKey(window.location.search);
    const onGiftOrder = !shopRoot && key === "roasting-gift";
    const wantsAdd = (shopRoot && key !== "roasting-gift" || onGiftOrder) && readShopItemAdd(window.location.search);
    if (wantsAdd) window.history.replaceState(window.history.state, "", withoutShopItemAdd(window.location.href));
    if (!shopRoot && new URLSearchParams(window.location.search).get("cart") === "1" && session?.cart.length && !session.attempt) {
      setDrawerStep("cart"); setCartOpen(true); return;
    }
    if ((!shopRoot && !onGiftOrder) || session?.attempt || cartOpen) return;
    const linkedGift = onGiftOrder && catalog ? roastingGiftProduct(catalog) : undefined;
    if (key === "roasting-gift" && !linkedGift) setNotice("焙煎体験ギフトチケットは現在オンラインで購入できません。");
    const target = key === "roasting-gift" ? linkedGift && { sku: linkedGift.skuId } : shopItemTarget(key, beans);
    if (!target) return;
    if ((wantsAdd || onGiftOrder) && "sku" in target) {
      const item = beans.find(candidate => candidate.skuId === target.sku);
      // Added, or already in the cart (e.g. at its limit): show the cart. Otherwise (在庫なし) show the product.
      if (item && ((wantsAdd && addOne(item)) || qtyOf(item.skuId) > 0)) { setDrawerStep("cart"); setCartOpen(true); return; }
    }
    requestAnimationFrame(() => {
      const element = "sku" in target ? document.querySelector(`[data-sku="${CSS.escape(target.sku)}"]`) : document.getElementById(`product-group-${target.group}`);
      if (!element) return;
      if ("sku" in target) setLinkedSku(target.sku);
      element.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    });
  });
  useEffect(() => {
    if (!catalog || !session || itemLinkHandled.current) return;
    itemLinkHandled.current = true; goToLinkedItem();
  }, [catalog, session]);
  const [linkedShirt, setLinkedShirt] = useState<string | null>(null);
  const shirtLinkHandled = useRef(false);
  const goToLinkedShirt = useEffectEvent(() => {
    if (!shopRoot || session?.attempt || cartOpen || readShopItemKey(window.location.search)) return;
    const code = readShopShirtCode(window.location.search);
    if (!code || !tshirts.some(shirt => shirt.code === code)) return;
    const card = document.getElementById("product-shirt-" + code);
    if (!card) return;
    shirtLinkHandled.current = true;
    setLinkedShirt(code);
    card.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  });
  useEffect(() => {
    if (!catalog || !session || shirtLinkHandled.current) return;
    goToLinkedShirt();
  }, [catalog, session, displays]);
  const lines = catalog && session ? drawerLines(session.cart, catalog.items, catalogLabels) : [];
  function changeForm(update: (current: CheckoutFormDraft) => CheckoutFormDraft) {
    setFormRefused(false);
    setForm(previous => { const next = update(previous); writeCheckoutFormDraft(sessionStorage, next); return next; });
  }
  const allErrors = validateCheckoutForm(form, method, giftOnly);
  const shownErrors = Object.fromEntries(Object.entries(allErrors).filter(([field]) => submitted || touched.has(field as FormField)));
  // 上野原市内お届け needs a complete Uenohara postcode; told at once while typing.
  const unavailableMethods = localDeliveryAllowed(form.postalCode) === false ? ["local_delivery" as const] : [];
  const pending = Boolean(session?.attempt && !session.attempt.settledOrderId);
  const shell = "mx-auto max-w-3xl px-6 md:px-8";
  const noticeBlock = notice ? <div role="alert" className={`${purchaseUi.notice} mb-6`}><p>{notice}</p>{notice.includes("配送条件") || notice.includes("発送できる数量") ? <a href="/contact" className={`mt-2 ${purchaseUi.link}`}>配送について相談する</a> : null}</div> : null;
  const banner = pending && session?.attempt ? <div className={`${shell} ${shopRoot ? "pt-12" : "pt-2"} pb-2`}>
    {shopRoot && session.attempt.form?.gift ? <a href="/shop/order" className={button}>ギフト券のお支払い状況を確認する</a>
      : <PaymentPendingBanner canResume={!session.attempt.cancelRequested} resumeDisabled={!catalog?.acceptingOrders} busy={busy} line={notice}
        onResume={() => { void run(() => checkout(session.attempt!)); }} onRestart={() => { void run(restart); }} />}
  </div> : null;
  const checkoutBody = currentQuotation ? currentQuotation.items : null;
  return <main className="min-h-screen bg-kominka-white pb-28 text-sumi">
    {!shopRoot ? <div className="px-5 pt-8 sm:px-8"><div className="mx-auto max-w-6xl"><PurchaseBrandBar /></div></div> : null}
    {!shopRoot ? banner : null}
    <PageHero title="ONLINE SHOP" subtitle="コーヒー豆とドリップバッグ" image="/images/experience/coffee-beans-close.jpg" compact={!shopRoot} />
    {showRoastSchedule && <section id="roast-schedule" aria-label="焙煎豆の受付日程" className="mx-auto max-w-3xl scroll-mt-24 border-b border-usuzumi px-6 py-10 text-center md:px-8">
      <h2 className="mb-3 font-serif text-2xl font-light tracking-wider text-konsumi">{catalog?.roastBatch ? batchOrderName(catalog.roastBatch.roastDate) + "のご注文受付" : "焙煎豆のご注文受付"}</h2>
      <p className="mb-6 text-sm leading-relaxed text-haicha">締切までにいただいたご注文をまとめて焙煎し、お届けします。</p>
      {catalog?.roastBatch && !batchClosed ? <>
        <dl className="grid gap-3 sm:grid-cols-3">
          <div><dt className="text-karekusa-dark">注文受付の締切</dt><dd>{batchClosesText(catalog.roastBatch.closesAt)}</dd></div>
          <div><dt className="text-karekusa-dark">焙煎日</dt><dd>{batchDateText(catalog.roastBatch.roastDate)}</dd></div>
          <div><dt className="text-karekusa-dark">発送予定日</dt><dd>{batchDateText(catalog.roastBatch.shipDate)}</dd></div>
        </dl>
        {catalog.acceptingOrders ? <div className="mt-6">
          <p className="text-sm text-karekusa-dark">締切までにお支払い手続きへお進みください。</p>
          <a className={`${purchaseUi.secondary} mt-3`} href="#product-group-beans">今回の豆を見る</a>
        </div> : <p className="mt-5 text-sm text-karekusa-dark">現在は注文受付をお休みしています。</p>}
      </> : <p>今回の受付は終了しました。次回の日程はここでお知らせします。</p>}
    </section>}
    {shopRoot ? <NewArrivalBanner /> : null}
    <FreshnessStrip scheduled={catalog?.roastBatch !== undefined} />
    {shopRoot ? banner : null}

    {!catalog || fatal ? <div className={`${shell} py-16 md:py-24`}>
      {busy && !catalog ? <p role="status" className="text-center text-sm text-haicha">確認しています…</p> : null}
      {fatal ? <div className="text-center"><p role="alert" className="text-sm text-haicha">{notice}</p><button className={`mt-6 ${purchaseUi.primary}`} onClick={() => location.reload()}>読み直す</button><p className="mt-2"><a href="/shop/success" className={purchaseUi.link}>以前の注文状況を確認</a></p></div> : null}
    </div> : null}

    {catalog && session ? <>
      <section id="bean-lineup" className="py-24 md:py-36 overflow-hidden scroll-mt-20" aria-label="商品と数量">
        <div className="max-w-6xl mx-auto px-6 md:px-8">
          {!pending && !cartOpen ? <div className="mx-auto max-w-3xl">{noticeBlock}</div> : null}
          {!catalog.acceptingOrders ? <p className={`${purchaseUi.notice} mb-10`}>{receptionPauseNotice(catalog.reception) ?? "現在は注文を受け付けていません。金額の確認はできますが、決済へは進めません。"}</p> : null}
          {!beans.length ? <p className="py-16 text-center text-sm text-haicha">現在選べる商品はありません。</p> : <div className="space-y-24 md:space-y-32">
            {groupCatalogItems(beans).map(group => group.key === "tshirts" && !tshirts.length ? null : <section key={group.key} aria-labelledby={`product-group-${group.key}`}>
              <ScrollReveal>
                <div className="text-center mb-12 md:mb-16">
                  <div aria-hidden="true" className="w-8 h-px bg-gold/40 mx-auto mb-6" />
                  <h2 id={`product-group-${group.key}`} className="font-serif text-xl md:text-2xl text-konsumi tracking-wider font-light">{group.heading}</h2>
                </div>
              </ScrollReveal>
              {shopRoot && group.key === "beans" ? (
                <details className="mx-auto mb-10 max-w-3xl border-y border-usuzumi bg-tsuchikabe/45 px-4 md:px-6">
                  <summary className="min-h-11 cursor-pointer py-3 font-medium text-karekusa-dark focus-visible:outline-2 focus-visible:outline-karekusa">
                    好みから豆を探す
                  </summary>
                  <CoffeeSelection
                    flavor={coffeeFlavor}
                    onFlavor={setCoffeeFlavor}
                    country={coffeeCountry}
                    onCountry={setCoffeeCountry}
                    shopSource={{ catalog, displays, busy, stale: catalogStale, onOpen: setDetailSku, onMore: loadMoreProducts }}
                  />
                </details>
              ) : null}
              {shopRoot && group.key === "beans" && (availableRoasts.length > 1 || roastFilter !== "all") ? (
                <div className="mb-10 flex flex-wrap justify-center gap-2" role="group" aria-label="おすすめの焙煎度で絞り込む">
                  {[{ key: "all", label: "すべての豆" } as const, ...availableRoasts].map(choice => (
                    <button
                      key={choice.key}
                      type="button"
                      aria-pressed={roastFilter === choice.key}
                      onClick={() => setRoastFilter(choice.key)}
                      className={`min-h-11 border px-4 py-2 text-sm transition-colors ${
                        roastFilter === choice.key
                          ? "border-karekusa bg-karekusa text-white"
                          : "border-karekusa/30 text-karekusa hover:bg-tsuchikabe"
                      }`}
                    >
                      {choice.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {group.key === "beans" && roastFilter !== "all" && !coffeeRoasts.has(roastFilter) ? (
                <p role="status" className="mb-8 text-center text-sm text-haicha">
                  この焙煎度の商品は現在ありません。
                  <button type="button" className="ml-2 min-h-11 text-sm text-karekusa underline" onClick={() => setRoastFilter("all")}>
                    すべての豆を表示する
                  </button>
                </p>
              ) : null}
              <ul className="grid gap-14 sm:grid-cols-2 md:grid-cols-3 md:gap-x-10 md:gap-y-16">
                {group.key === "tshirts" ? tshirts.map(shirt => (
                  <li key={shirt.code} id={"product-shirt-" + shirt.code} className={linkedShirt === shirt.code ? "outline outline-2 outline-offset-8 outline-gold-dark" : undefined}><ScrollReveal className="h-full">
                    <TshirtCard group={shirt} onOpen={() => setTshirtCode(shirt.code)} imageFailed={failedImages} onImageError={failImage} />
                  </ScrollReveal></li>
                )) : group.items.map((item, i) => (
                  group.key !== "beans" || roastFilter === "all" || roastChoice(item.display?.roast) === roastFilter
                ) && <li key={item.skuId} data-sku={item.skuId} className={linkedSku === item.skuId ? "outline outline-2 outline-offset-8 outline-gold-dark" : undefined}><ScrollReveal delay={(i % 3) * 0.1} className="h-full">
                  <BeanCard item={item} quantity={qtyOf(item.skuId)} blocked={blocked} batchClosed={batchClosed && isBatchedBean(item.skuId)} added={added === item.skuId}
                    imageFailed={failedImages.has(item.skuId)} onImageError={() => failImage(item.skuId)}
                    onOpen={() => { reportPublicCommerce("view_item", item); setDetailCartNotice(""); setDetailRecommendationCatalog(null); setDetailSku(item.skuId); }} onAdd={() => addOne(item)} />
                </ScrollReveal></li>)}
              </ul>
            </section>)}
          </div>}
          <div className="mx-auto mt-16 max-w-3xl">
            <UnlistedCartItems lines={unlistedCartLines(session.cart, catalog.items.map(item => item.skuId), catalogLabels)} busy={busy} onRemove={skuId => quantity(skuId, 0)} />
          </div>
          <div className="mt-10 flex flex-col items-center gap-2">
            {catalog.nextOffset !== null ? <button className={purchaseUi.secondary} disabled={busy || catalogStale} onClick={loadMoreProducts}>ほかの商品を表示</button> : null}
            {catalogStale ? <button className={purchaseUi.link} disabled={busy} onClick={() => { void run(() => refreshCatalog("")); }}>商品一覧を更新</button> : null}
          </div>
        </div>
      </section>

      {tshirtDetail && <TshirtDetail
        key={tshirtDetail.code} group={tshirtDetail} quantity={qtyOf} blocked={blocked || catalogStale || !catalog.acceptingOrders}
        imageFailed={failedImages} onImageError={failImage} onClose={() => setTshirtCode(null)}
        onAdd={(item) => { if (addOne(item)) setTshirtCode(null); }}
      />}
      <BeanDetailModal item={detail} quantity={detail ? qtyOf(detail.skuId) : 0} blocked={blocked} batchClosed={Boolean(detail && batchClosed && isBatchedBean(detail.skuId))} added={detail ? added === detail.skuId : false}
        imageFailed={detail ? failedImages.has(detail.skuId) : false} onImageError={() => { if (detail) failImage(detail.skuId); }}
        onAdd={() => {
          if (!detail) return;
          if (!isRoastBean(detail.skuId)) { addOne(detail); setDetailSku(null); return; }
          if (!addOne(detail)) return;
          setDetailCartNotice("カートに入れました");
          if (catalog && !detailRecommendationCatalog && !catalogStale) {
            void readMoreCatalogPages(catalog).then(expanded => {
              if (alive.current) setDetailRecommendationCatalog(expanded);
            }).catch(() => {});
          }
        }}
        recommendations={detailCartNotice && detail && catalog && !catalogStale
          ? beanPurchaseRecommendations(detailRecommendationCatalog ?? catalog, displays, detail.skuId).filter(item => !batchClosed || !isBatchedBean(item.skuId)) : []}
        cartNotice={detailCartNotice}
        onRecommendedAdd={item => {
          if (blocked || catalogStale || (batchClosed && isBatchedBean(item.skuId))) return;
          try {
            const result = addCatalogItemToCart(sessionStorage, item);
            if (result === "added") {
              reportPublicCommerce("add_to_cart", item);
              const updated = readPurchaseSession(sessionStorage);
              setSession(updated);
              setQuotation(null);
              setNotice("");
              if (!catalog.items.some(product => product.skuId === item.skuId) && detailRecommendationCatalog) setCatalog(detailRecommendationCatalog);
            }
            setDetailCartNotice(result === "added" ? item.name + "をカートに入れました" : cartAddNotice[result]);
          } catch { setDetailCartNotice(cartAddNotice.failed); }
        }}
        onViewCart={() => { setDetailSku(null); setDrawerStep("cart"); setCartOpen(true); }}
        onClose={() => setDetailSku(null)} />
      <CartButton count={selected} onOpen={() => { setDrawerStep("cart"); setCartOpen(true); }} />
      <CartDrawer open={cartOpen} step={drawerStep} lines={lines} count={selected} subtotal={cartSubtotal(lines)} busy={busy} locked={Boolean(session.attempt)} stale={catalogStale} batchClosed={batchClosed && cartHasBean}
        images={new Map(beans.flatMap(item => item.display?.image ? [[item.skuId, item.display.image] as const] : []))} failedImages={failedImages} onImageError={failImage}
        onChange={(skuId, value) => { quantity(skuId, value); }} onWeight={(skuId, grams) => { quantity(skuId, 1, grams); }} onClose={() => { setCartOpen(false); setDrawerStep("cart"); }}
        onCheckout={openCheckout} onBack={() => setDrawerStep("cart")}
        checkout={<div className="space-y-6">
          {refused ? <p role="alert" className={purchaseUi.notice}>{checkoutCopy.refused}</p> : null}
          {noticeBlock}
          {catalogStale ? <button className={purchaseUi.link} disabled={busy} onClick={() => { void run(() => refreshCatalog("")); }}>商品一覧を更新</button> : null}
          <ul aria-label="ご注文の商品" className="divide-y divide-usuzumi/60 border-y border-usuzumi">{(checkoutBody ?? lines.flatMap(line => line.item ? [{ skuId: line.skuId, name: line.item.name, unit: line.item.unit, unitPrice: line.item.unitPrice, quantity: line.quantity }] : [])).map(item => <li key={item.skuId} className="flex items-baseline justify-between gap-4 py-3 text-sm">
            <span className="min-w-0 break-words">{item.name} <span className="text-haicha">{item.unit} × {item.quantity}</span></span>
            <span className="shrink-0">{money(item.unitPrice * item.quantity)}</span>
          </li>)}</ul>
          {giftSku && partyChoices.length>1 && session.cart.filter(line=>roastingTicketParty(giftSku,line.skuId)!==undefined).map(line=>
            <label key={line.skuId} className="block text-sm">
              焙煎体験チケットの人数{line.quantity>1 ? `（1枚あたり・${line.quantity}枚）` : ""}
              <select className="mt-1 block w-full rounded-sm border border-usuzumi bg-kominka-white px-3 py-2"
                value={roastingTicketParty(giftSku,line.skuId)} disabled={busy || Boolean(session.attempt)}
                onChange={event=>chooseParty(line.skuId,Number(event.target.value))}>
                {partyChoices.map(item=><option key={item.skuId} value={roastingTicketParty(giftSku,item.skuId)}>
                  {roastingTicketParty(giftSku,item.skuId)}名 ／ {money(item.unitPrice)}
                </option>)}
              </select>
              <span className="mt-2 block text-haicha">10名以上はお店にご相談ください。</span>
            </label>)}
          <RoastPreferenceFields
            items={lines.flatMap(line => line.item ? [{
              skuId: line.skuId,
              name: line.item.name,
              recommended: beans.find(bean => bean.skuId === line.skuId)?.display?.roast.trim(),
            }] : [])}
            preferences={roastDraft} disabled={busy || Boolean(session.attempt)} onChange={chooseRoast}
          />
          <MethodPicker methods={methodChoices} value={method} disabled={busy} unavailable={unavailableMethods} onChange={chooseMethod} />
          {currentQuotation ? <div id="purchase-quote" aria-live="polite">
            <dl className="space-y-2">
              {currentQuotation.shippingBreakdown ? <>
                {currentQuotation.shippingBreakdown.coffee !== null && <div className="flex items-baseline justify-between gap-4 text-sm"><dt>コーヒーの送料</dt><dd>{money(currentQuotation.shippingBreakdown.coffee)}</dd></div>}
                <div className="flex items-baseline justify-between gap-4 text-sm"><dt>Tシャツの送料</dt><dd>{money(currentQuotation.shippingBreakdown.tshirt)}</dd></div>
              </> : <div className="flex items-baseline justify-between gap-4 text-sm"><dt>{shippingFeeLabel(quotedMethod)}</dt><dd>{money(currentQuotation.shipping)}</dd></div>}
              <div className="flex flex-wrap items-baseline justify-between gap-4 text-sm"><dt>合計</dt><dd className={purchaseUi.statusTitle}>{money(currentQuotation.total)}</dd></div>
            </dl>
            {currentQuotation.shippingBreakdown?.coffee != null && <p className="mt-3 text-sm leading-relaxed text-haicha">
              コーヒーとTシャツは別々にお届けします。
            </p>}
          </div> : busy ? <p role="status" className="text-sm text-haicha">確認しています…</p> : <button type="button" className={purchaseUi.link} disabled={busy || catalogStale} onClick={() => { void run(preview); }}>{checkoutCopy.quoteRetry}</button>}
          <CheckoutFormFields form={form} method={method} giftOnly={giftOnly} errors={shownErrors} disabled={busy} onChange={changeForm} onBlur={field => setTouched(previous => new Set(previous).add(field))} />
          {cartHasBean && method === "shipping" && giftCards &&
            <fieldset disabled={busy} className="space-y-3">
              <legend className="font-medium text-konsumi">同封するメッセージカード（任意・1注文1枚）</legend>
              <label className="block">カードのメッセージ
                <textarea className="mt-1 block w-full rounded-sm border border-usuzumi bg-kominka-white px-3 py-2 text-base"
                  value={form.giftCard ?? ""} rows={3} maxLength={300}
                  onChange={event=>{const giftCard=event.target.value;changeForm(current=>({...current,giftCard}));}} />
              </label>
              <GiftCardSuggestions suggest={suggestGiftCard} select={giftCard=>changeForm(current=>({...current,giftCard}))} />
            </fieldset>}
          {giftInCart && !giftOnly && !needsGiftCheckout && method !== "store_pickup" &&
            <p className="text-sm text-haicha">配送先はお届けする商品に使います。チケットは購入者のメールアドレスに届きます。</p>}
          {giftInCart && giftAvailable && !needsGiftCheckout && <GiftDeliveryFields draft={giftDraft} invalid={submitted && gift === null} disabled={busy} change={setGiftDraft} suggest={giftCards ? suggestGiftCard : undefined} />}
          {currentQuotation?.roastBatch && <p className="bg-tsuchikabe p-3 text-sm">
            焙煎日 {batchDateText(currentQuotation.roastBatch.roastDate)} ／ {quotedMethod === "shipping" ? "発送予定日" : "受取準備予定日"} {batchDateText(currentQuotation.roastBatch.shipDate)}
          </p>}
          {giftInCart && <p className="text-sm text-haicha">{experienceCancellationPolicy}</p>}
          {giftOnly ? <p className="text-sm text-haicha">電子チケットをメールでお届けします。ご購入日の6か月後の同じ日の終わりまで（日本時間）に予約をお申し込みください。同じ日がない月は月末までです。体験日は期限後でも選べます。</p>
            : <CheckoutTerms method={currentQuotation ? quotedMethod : method} scheduled={Boolean(currentQuotation?.roastBatch)} hasRoastedBeans={cartHasBean} />}
        </div>}
        checkoutFooter={<>
          {!catalog.acceptingOrders ? <p className="text-sm text-sumi">{receptionPauseNotice(catalog.reception) ?? "現在は注文を受け付けていません。"}</p> : null}
          {formRefused ? <p role="alert" className="text-sm text-sumi">{checkoutCopy.formRefused}</p> : null}
          {currentQuotation ? <p className="flex items-baseline justify-between gap-4 text-sm"><span className="text-haicha">合計</span><span className="font-serif text-xl text-konsumi">{money(currentQuotation.total)}</span></p> : null}
          {!giftAvailable && <p role="alert" className="text-sm text-sumi">現在購入できない電子チケットがカートに入っています。カートに戻ってご確認ください。</p>}
          {needsGiftCheckout ? <a href="/shop/order?item=roasting-gift" className={button}>ギフトチケットの購入手続きへ</a>
            : <button className={`${button} w-full`} disabled={busy || catalogStale || !currentQuotation || !catalog.acceptingOrders || Boolean(session.attempt) || (batchClosed && cartHasBean) || !giftAvailable} onClick={() => { void run(begin); }}>{checkoutCopy.pay}</button>}
        </>} />
    </> : null}

    <div className={shell}>
      <div className="mt-6">{shopRoot ? <Link href="/" className={purchaseUi.link}>三十日珈琲のホームへ戻る</Link> : <a href="/shop" className={purchaseUi.link}>ショップの案内へ戻る</a>}</div>
      <PurchaseLegalLinks />
    </div>
  </main>;
}
