import { afterEach, expect, it, vi } from "vitest";
import { GET, HEAD } from "./route";

const id = "11111111-0000-4000-8000-000000000000";
const site = "https://misocacoffee.com";
const worker = "https://misoca-management.misocacoffee.workers.dev";
const route = (campaign: string) => ({ params: Promise.resolve({ campaign }) });

afterEach(() => vi.unstubAllGlobals());

it("passes the reservation tracking key through to the booking page", async () => {
  const campaign = id + "-reservation";
  const target = site + "/experience?from_line=" + id + "#reservation";
  const fetchRedirect = vi.fn(async (_url: string, _init: RequestInit) =>
    new Response(null, { status: 302, headers: { Location: target } }));
  vi.stubGlobal("fetch", fetchRedirect);

  const result = await GET(new Request(site + "/go/" + campaign), route(campaign));

  expect(fetchRedirect).toHaveBeenCalledWith(worker + "/api/line/reservation-link/" + id,
    expect.objectContaining({ method: "GET", redirect: "manual", cache: "no-store" }));
  expect(result.headers.get("location")).toBe(target);
});

it("preserves privacy for a HEAD request and falls back to the brand's shop", async () => {
  const fetchRedirect = vi.fn(async (_url: string, _init: RequestInit) =>
    new Response(null, { status: 302, headers: { Location: "https://example.test/shop" } }));
  vi.stubGlobal("fetch", fetchRedirect);
  const request = new Request(site + "/go/" + id, {
    method: "HEAD", headers: { "Sec-GPC": "1", "Sec-Purpose": "preview" },
  });

  const result = await HEAD(request, route(id));

  const [url, init] = fetchRedirect.mock.calls[0];
  expect(url).toBe(worker + "/api/line/shop-link/" + id);
  expect(init.method).toBe("HEAD");
  expect(new Headers(init.headers).get("Sec-GPC")).toBe("1");
  expect(new Headers(init.headers).get("Sec-Purpose")).toBe("prefetch");
  expect(result.headers.get("location")).toBe(site + "/shop");
});
