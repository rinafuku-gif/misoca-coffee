import { Children, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CartRecommendations } from "@/features/shop/components/CartRecommendations";
import type { ComponentProps } from "react";
import { GiftPurchase } from "./GiftPurchase";
import { readExperienceCartPurpose } from "@/features/shop/experience-cart-purpose";
import { readPurchaseSession, writePurchaseSession } from "@/features/shop/purchase-session";

const hooks = vi.hoisted(() => ({ position: 0, values: [] as unknown[], effects: [] as (() => void)[] }));
vi.mock("react", async original => ({
  ...await original<typeof import("react")>(),
  useEffect: (effect: () => void) => {
    const index = hooks.position++;
    if (!hooks.values[index]) { hooks.values[index] = true; hooks.effects.push(effect); }
  },
  useState: (initial: unknown) => {
    const index = hooks.position++;
    if (!(index in hooks.values)) hooks.values[index] = initial;
    return [hooks.values[index], (value: unknown) => { hooks.values[index] = value; }];
  },
}));

const gift = { skuId: "gift", kind: "gift", name: "ギフト券", unit: "1組", unitPrice: 8800, maxQuantity: 2 };
const bean = { skuId: "bn_"+"a".repeat(32)+"_300", kind: "physical", name: "焙煎豆", unit: "300g", unitPrice: 950, maxQuantity: 8 };
function render(purpose?: "self" | "gift") { hooks.position = 0; return GiftPurchase({purpose}); }
function findButton(node: ReactNode, text: string): (() => void) | undefined {
  if (!isValidElement<{ children?: ReactNode; onClick?: () => void; "aria-label"?: string }>(node)) return;
  if (node.type === CartRecommendations) return findButton(CartRecommendations(node.props as ComponentProps<typeof CartRecommendations>), text);
  if (node.type === "button" && (node.props["aria-label"] ?? node.props.children) === text) return node.props.onClick;
  return Children.toArray(node.props.children).map(child => findButton(child, text)).find(Boolean);
}
async function start(acceptingOrders: boolean) {
  const map = new Map<string,string>();
  const port = { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string,value: string) => { map.set(key,value); } };
  vi.stubGlobal("sessionStorage",port);
  vi.stubGlobal("fetch",vi.fn(async (url: string) => Response.json(url.includes("bean-display") ? {items:[]} :
    { items: [gift,bean], nextOffset: null, acceptingOrders, roastingGiftSku: gift.skuId })));
  render();
  for (const effect of hooks.effects.splice(0)) effect();
  await vi.waitFor(() => expect(renderToStaticMarkup(render())).not.toContain("購入できるか確認しています"));
  return port;
}

afterEach(() => { hooks.values = []; hooks.effects = []; vi.unstubAllGlobals(); });

describe("ギフト券ページのカート", () => {
  it("既存の豆を保持してギフトを同じカートに入れ、おすすめをその場で追加できる", async () => {
    const port=await start(true);
    writePurchaseSession(port,{ ...readPurchaseSession(port),cart:[{skuId:bean.skuId,quantity:1}] });
    expect(renderToStaticMarkup(render())).not.toContain("LINEでギフト券を相談する");
    const add=findButton(render(),"カートに入れる");
    expect(add).toBeDefined();
    add?.();
    expect(renderToStaticMarkup(render())).toContain("一緒に焙煎豆はいかがですか");
    expect(renderToStaticMarkup(render())).toContain("カートを見る");
    expect(renderToStaticMarkup(render())).toContain("買い物を続ける");
    const addBean=findButton(render(),"焙煎豆をカートに入れる");
    expect(addBean).toBeDefined();
    addBean?.();
    expect(readPurchaseSession(port).cart).toEqual([{skuId:bean.skuId,quantity:2},{skuId:gift.skuId,quantity:1}]);
  });
  it("共通カートに贈答を覚え、反対の用途を同じ宛先に混ぜない", async () => {
    const storage = await start(true);
    findButton(render("gift"), "カートに入れる")?.();
    expect(readExperienceCartPurpose(storage, gift.skuId)).toBe("gift");
    findButton(render("self"), "カートに入れる")?.();
    expect(readPurchaseSession(storage).cart).toEqual([{skuId:gift.skuId,quantity:1}]);
    expect(renderToStaticMarkup(render("self"))).toContain("自分用と贈り物は、分けてお手続きください。");
  });
  it("販売停止では購入ボタンを出さず、LINEとメールの案内を出す", async () => {
    await start(false);
    const html=renderToStaticMarkup(render());
    expect(html).toContain("LINEでギフト券を相談する");
    expect(html).toContain("メールでギフト券を相談する");
    expect(html).not.toContain("カートに入れる");
  });
});
