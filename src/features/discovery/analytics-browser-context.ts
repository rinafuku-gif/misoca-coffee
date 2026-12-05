export type AnalyticsBrowserContext = { clientId:string; sessionId:number };

export function analyticsBrowserContext(cookie: string, measurementId: string): AnalyticsBrowserContext | null {
  if (!/^G-[A-Z0-9]+$/.test(measurementId)) return null;
  const values = new Map(cookie.split(";").map(entry => {
    const [name,...rest]=entry.trim().split("=");
    return [name,rest.join("=")];
  }));
  const clientId = values.get("_ga")?.match(/^GA\d+\.\d+\.(\d{1,20}\.\d{1,20})$/)?.[1];
  const session = values.get("_ga_"+measurementId.slice(2));
  const raw = session?.match(/^GS1\.\d+\.(\d+)\./)?.[1] ??
    session?.match(/^GS2\.\d+\.s(\d+)(?:\$|$)/)?.[1];
  const sessionId=Number(raw);
  return clientId && Number.isSafeInteger(sessionId) && sessionId>0 ? {clientId,sessionId} : null;
}
