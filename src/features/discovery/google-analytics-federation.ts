import { z } from "zod";

const account = "misoca-analytics-reader@misoca-gift-booking-trial.iam.gserviceaccount.com";
const provider = "//iam.googleapis.com/projects/1021500054739/locations/global/workloadIdentityPools/misoca-vercel-production/providers/vercel-production";
const sts = "https://sts.googleapis.com/v1/token";
const credentials = "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/" + account + ":generateAccessToken";
const cloudScope = "https://www.googleapis.com/auth/cloud-platform";
const analyticsScope = "https://www.googleapis.com/auth/analytics.readonly";
const bearer = z.string().min(1).max(16384).regex(/^[A-Za-z0-9_.~+\/=-]+$/);
const exchangedToken = z.object({ access_token: bearer });
const impersonatedToken = z.object({ accessToken: bearer });

/** Call with the OIDC assertion supplied by the Vercel runtime for this project. */
export async function exchangeSiteAnalyticsAccess(oidc: string, send: typeof fetch = fetch): Promise<string> {
  if (!bearer.safeParse(oidc).success) throw Error("ANALYTICS_OIDC_UNAVAILABLE");
  const timeout = AbortSignal.timeout(7000);
  const request = { method: "POST", redirect: "error", cache: "no-store", signal: timeout } as const;
  const exchange = await send(sts, {
    ...request,
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      audience: provider,
      grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
      requested_token_type: "urn:ietf:params:oauth:token-type:access_token",
      subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
      subject_token: oidc,
      scope: cloudScope,
    }),
  });
  if (!exchange.ok) throw Error("ANALYTICS_FEDERATION_REJECTED");
  const { access_token } = exchangedToken.parse(await exchange.json());
  const impersonation = await send(credentials, {
    ...request,
    headers: { authorization: "Bearer " + access_token, "content-type": "application/json" },
    body: JSON.stringify({ scope: [analyticsScope], lifetime: "900s" }),
  });
  if (!impersonation.ok) throw Error("ANALYTICS_IMPERSONATION_REJECTED");
  return impersonatedToken.parse(await impersonation.json()).accessToken;
}
