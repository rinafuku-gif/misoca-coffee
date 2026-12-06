import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GiftLineClaim } from "./GiftLineClaim";

const fixture = vi.hoisted(() => ({
  cursor: 0,
  values: [] as unknown[],
  effect: undefined as (() => void) | undefined,
  init: vi.fn(async (_: unknown) => {}),
}));

vi.mock("react", async importOriginal => ({
  ...await importOriginal<typeof import("react")>(),
  useEffect: (effect: () => void) => { fixture.effect ??= effect; },
  useRef: (value: unknown) => {
    const index = fixture.cursor++;
    return fixture.values[index] ??= { current: value };
  },
  useState: (initial: unknown) => {
    const index = fixture.cursor++;
    if (!(index in fixture.values)) fixture.values[index] = initial;
    return [fixture.values[index], (value: unknown) => { fixture.values[index] = value; }];
  },
}));
vi.mock("@line/liff", () => ({ default: { init: fixture.init, isInClient: () => true, isLoggedIn: () => true,
  getAccessToken: () => "fixture-line-credential", getIDToken: () => "fixture.header.signature" } }));
vi.mock("../use/GiftTicket", () => ({ GiftTicket: () => <p>券の予約画面</p> }));

afterEach(() => {
  vi.unstubAllGlobals();
  fixture.values = [];
  fixture.effect = undefined;
  fixture.init.mockReset();
  fixture.init.mockResolvedValue(undefined);
});

function render() {
  fixture.cursor = 0;
  return GiftLineClaim();
}

async function start(hash: string, search = "") {
  vi.stubGlobal("location", { hash, search, pathname: "/shop/gift-ticket/line" });
  vi.stubGlobal("history", { state: null, replaceState: vi.fn() });
  const request = vi.fn(async (_url: string, _options: RequestInit) => Response.json({ linked: true, ticket: "b".repeat(64) }));
  vi.stubGlobal("fetch", request);
  expect(renderToStaticMarkup(render())).not.toContain("LINEで確認する");
  fixture.effect?.();
  await vi.waitFor(() => expect(fixture.init).toHaveBeenCalledTimes(1));
  await vi.waitFor(() => expect(renderToStaticMarkup(render())).not.toContain("LINEを確認しています"));
  return request;
}

describe("ギフト券のLINE確認画面", () => {
  it("券なしでは確認ボタンと引換APIを使わず相談先を出す", async () => {
    const request = await start("");
    const html = renderToStaticMarkup(render());
    expect(html).toContain("お手元のギフト券のメール（またはLINE）にあるリンク");
    expect(html).toContain("公式LINEで相談する");
    expect(html).not.toContain("LINEで確認する");
    expect(request).not.toHaveBeenCalled();
  });

  it.each([["claim", "challenge"], ["ticket", "token"]])("有効な %s は既存の引換APIへ送る", async (field, attribute) => {
    const key = "a".repeat(64);
    const request = await start("#" + field + "=" + key);
    const screen = render();
    expect(renderToStaticMarkup(screen)).toContain("LINEで確認する");
    const button = screen.props.children[2];
    button.props.onClick();
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    expect(JSON.parse(String(request.mock.calls[0]?.[1]?.body ?? "{}"))).toEqual({
      [attribute]: key, credential: "fixture-line-credential", idToken: "fixture.header.signature",
    });
    await vi.waitFor(() => expect(renderToStaticMarkup(render())).toContain("券の予約画面"));
  });

  it("liff.state の遷移が終わってから券付きフラグメントを使う", async () => {
    const key = "a".repeat(64);
    fixture.init.mockImplementationOnce(async () => {
      expect(location.search).toContain("liff.state");
      location.hash = "#claim=" + key;
    });
    const request = await start("", "?liff.state=" + encodeURIComponent("/#claim=" + key));
    expect(renderToStaticMarkup(render())).toContain("LINEで確認する");
    expect(request).not.toHaveBeenCalled();
  });
});
