const endpoint = "https://misoca-management.misocacoffee.workers.dev/api/line/guide-status";

export async function lineSubscriptionsEnabled(fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    const response = await fetcher(endpoint, {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) return false;
    const status: unknown = await response.json();
    return Boolean(status && typeof status === "object" &&
      "subscriptionsEnabled" in status && status.subscriptionsEnabled === true);
  } catch {
    return false;
  }
}
