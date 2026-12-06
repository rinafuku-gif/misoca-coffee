import { google } from "googleapis";
import { readFileSync } from "node:fs";

let auth: InstanceType<typeof google.auth.JWT> | undefined;

export function getCalendarId(): string {
  if (!process.env.GOOGLE_CALENDAR_ID) throw new Error("CALENDAR_NOT_CONFIGURED");
  return process.env.GOOGLE_CALENDAR_ID;
}

export function getCalendarClient() {
  const fixture = process.env.MISOCA_LOCAL_CALENDAR_FIXTURE_PORT;
  if (fixture !== undefined) {
    // Only an explicitly bound loopback fixture may run without credentials.
    if (process.env.NODE_ENV !== "development" || !/^\d{4,5}$/.test(fixture)
        || Number(fixture) > 65535 || getCalendarId() !== "misoca-reservation-fixture") {
      throw new Error("INVALID_CALENDAR_FIXTURE");
    }
    return google.calendar({ version: "v3", rootUrl: `http://127.0.0.1:${fixture}/` });
  }
  auth ??= calendarAuth("calendar.events");
  return google.calendar({ version: "v3", auth });
}

let freeBusyAuth: InstanceType<typeof google.auth.JWT> | undefined;

export function getCalendarFreeBusyClient() {
  freeBusyAuth ??= calendarAuth("calendar.events.freebusy");
  return google.calendar({ version: "v3", auth: freeBusyAuth });
}

function calendarAuth(scope: string) {
  const path = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  const base64 = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!path && !base64) throw new Error("CALENDAR_NOT_CONFIGURED");
  const credentials = JSON.parse(path ? readFileSync(path, "utf8") : Buffer.from(base64!, "base64").toString("utf8"));
  return new google.auth.JWT({
    email: credentials.client_email,
    key: credentials.private_key,
    scopes: [`https://www.googleapis.com/auth/${scope}`],
  });
}
