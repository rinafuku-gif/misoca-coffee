"use client";

import { usePathname } from "next/navigation";
import { GoogleAnalytics } from "@next/third-parties/google";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";

/** Checkout-related pages and the standalone roast diagnosis are outside site
 * measurement. The standalone diagnosis carried no analytics as a static page. */
const unmeasured = ["/shop/order", "/shop/success", "/shop/order-cancel", "/shop/gift-ticket/use", "/shop/gift-ticket/line", "/shindan", "/experience/preparation", "/newsletter/unsubscribe", "/experience/reservation-complete", "/experience/cancel", "/line/experience"] as const;

export const isUnmeasuredPath = (pathname: string) =>
  unmeasured.some(page => pathname === page || pathname.startsWith(`${page}/`));

/** Second guard for the two Vercel scripts: if one is already loaded when the
 * address changes to an unmeasured page, the event is dropped before sending.
 * An address that cannot be read is dropped too. */
export function dropUnmeasured<T extends { url: string }>(event: T): T | null {
  try {
    return isUnmeasuredPath(new URL(event.url, "https://site.invalid").pathname) ? null : event;
  } catch {
    return null;
  }
}

export function SiteMeasurement({ gaId }: { gaId?: string }) {
  const pathname = usePathname();
  if (isUnmeasuredPath(pathname)) return null;
  return (
    <>
      {gaId && <GoogleAnalytics gaId={gaId} />}
      <Analytics beforeSend={dropUnmeasured} />
      <SpeedInsights beforeSend={dropUnmeasured} />
    </>
  );
}
