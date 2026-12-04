const domain = "https://misocacoffee.com";
const origin = "https://misoca-management.misocacoffee.workers.dev";
const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Route = { params: Promise<{ campaign: string }> };

async function open(request: Request, { params }: Route) {
  const { campaign } = await params;
  const reserve = campaign.endsWith("-reservation");
  const key = reserve ? campaign.slice(0, -12) : campaign;
  const base = reserve && key.endsWith("-step") ? key.slice(0, -5) : key;
  const endpoint = reserve ? "/api/line/reservation-link/" : "/api/line/shop-link/";
  let location = domain + (reserve ? "/experience#reservation" : "/shop");
  if (id.test(base)) try {
    const headers = new Headers();
    for (const name of ["Purpose","Sec-Purpose"]) {
      const value = request.headers.get(name);
      if (value && /prefetch|preview/i.test(value)) headers.set(name,"prefetch");
    }
    for (const name of ["DNT","Sec-GPC"]) if (request.headers.get(name) === "1") headers.set(name,"1");
    const response = await fetch(origin+endpoint+key,{
      method:request.method,headers,redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(3500),
    });
    if (response.status === 302) {
      const target = new URL(response.headers.get("location") ?? "");
      const validReservationQuery = !target.search ||
        target.search === `?from_line=${key}`;
      const shoppingSource = target.searchParams.getAll("from_line");
      const validShopSource = shoppingSource.length === 0 || shoppingSource.length === 1 && shoppingSource[0] === key;
      const validPage = reserve ? target.pathname === "/experience" && validReservationQuery && target.hash === "#reservation" : target.pathname === "/shop" && validShopSource;
      if (target.origin === domain && validPage && !target.username && !target.password) location = target.toString();
    }
  } catch { /* Use the direct destination if measurement is unavailable. */ }
  return new Response(null, {status:302,headers:{Location:location,"Cache-Control":"private, no-store",
    "Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow"}});
}
export { open as GET, open as HEAD };
