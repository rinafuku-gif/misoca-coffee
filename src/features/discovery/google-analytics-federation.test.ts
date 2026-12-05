import { describe, expect, it, vi } from "vitest";
import { exchangeSiteAnalyticsAccess } from "./google-analytics-federation";

describe("GA4 short-lived access", () => {
  it("trades the runtime assertion for a scoped token on the fixed reader account", async () => {
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ access_token: "fixture-intermediate" }))
      .mockResolvedValueOnce(Response.json({ accessToken: "fixture-final" }));
    expect(await exchangeSiteAnalyticsAccess("fixture.assertion", send)).toBe("fixture-final");
    expect(send.mock.calls[0][0]).toBe("https://sts.googleapis.com/v1/token");
    expect(String(send.mock.calls[0][1]?.body)).toContain("subject_token=fixture.assertion");
    expect(String(send.mock.calls[1][0])).toMatch(/misoca-analytics-reader@misoca-gift-booking-trial\.iam\.gserviceaccount\.com:generateAccessToken$/);
    expect(JSON.parse(String(send.mock.calls[1][1]?.body))).toEqual({
      scope: ["https://www.googleapis.com/auth/analytics.readonly"], lifetime: "900s",
    });
  });

  it("does not continue to impersonation after a rejected assertion", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 403 }));
    await expect(exchangeSiteAnalyticsAccess("fixture.assertion", send)).rejects.toThrow("ANALYTICS_FEDERATION_REJECTED");
    expect(send).toHaveBeenCalledTimes(1);
  });
});
