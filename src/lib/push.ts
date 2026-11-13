import webpush from "web-push";
import http2 from "http2";
import { createSign } from "crypto";
import { supabase } from "@/lib/supabase";

// Web Push (VAPID). Server-side only. VAPID keys live in env:
//   NEXT_PUBLIC_VAPID_PUBLIC_KEY  — also exposed to the client for subscribe()
//   VAPID_PRIVATE_KEY             — server secret
//   VAPID_SUBJECT                 — mailto: contact for push services

let configured = false;

function ensureConfigured() {
  if (configured) return;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:coach@hrl.app";
  if (!publicKey || !privateKey) {
    throw new PushConfigError(
      "Push is not configured. Set NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY.",
    );
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
  configured = true;
}

export class PushConfigError extends Error {}

export type PushPayload = {
  title: string;
  body: string;
  /** Path opened when the notification is tapped */
  url?: string;
  tag?: string;
};

type SubRow = { endpoint: string; p256dh: string; auth: string };

// ─── Native push (APNs) for the iPhone app ─────────────────────────────────────
// The app registers its device token as an hrl_push_subs row whose endpoint is
// "apns:<development|production>:<hex token>" (no schema change; the key columns
// hold "apns"). Sent straight to Apple over HTTP/2 with a token-signed JWT.
// Env: APNS_KEY (the .p8 key's text), APNS_KEY_ID; APNS_TEAM_ID and APNS_TOPIC
// default to this app's team and bundle id.

const APNS_TEAM_ID = process.env.APNS_TEAM_ID || "MK967HUYK6";
const APNS_TOPIC = process.env.APNS_TOPIC || "com.hrl.volt";

export type ApnsTarget = { env: "development" | "production"; token: string };

/** "apns:development:ab12…" → its environment and device token. */
export function parseApnsEndpoint(endpoint: string): ApnsTarget | null {
  const m = endpoint.match(/^apns:(development|production):([0-9a-f]{32,200})$/i);
  return m ? { env: m[1].toLowerCase() as ApnsTarget["env"], token: m[2].toLowerCase() } : null;
}

export function apnsEndpoint(env: ApnsTarget["env"], token: string): string {
  return `apns:${env}:${token.toLowerCase()}`;
}

/** The notification body Apple expects. */
export function apnsBody(payload: PushPayload): string {
  return JSON.stringify({
    aps: { alert: { title: payload.title, body: payload.body }, sound: "default", "thread-id": payload.tag ?? "volt" },
    url: payload.url ?? "/",
  });
}

/** ES256 JWT for APNs token auth. Exported for the test. */
export function signApnsJwt(key: string, keyId: string, teamId: string, issuedAt: number): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ alg: "ES256", kid: keyId })}.${b64({ iss: teamId, iat: issuedAt })}`;
  const sig = createSign("SHA256").update(unsigned).sign({ key, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return `${unsigned}.${sig}`;
}

let jwtCache: { token: string; at: number } | null = null;
function apnsJwt(): string | null {
  const key = process.env.APNS_KEY?.replace(/\\n/g, "\n").trim();
  const keyId = process.env.APNS_KEY_ID?.trim();
  if (!key || !keyId) return null;
  const now = Math.floor(Date.now() / 1000);
  // Apple wants a token refreshed at most every 20 min and at least hourly.
  if (jwtCache && now - jwtCache.at < 40 * 60) return jwtCache.token;
  jwtCache = { token: signApnsJwt(key, keyId, APNS_TEAM_ID, now), at: now };
  return jwtCache.token;
}

/** One APNs send. Resolves with the HTTP status (0 on a network error) and Apple's reason. */
function sendApns(target: ApnsTarget, body: string, jwt: string): Promise<{ status: number; reason: string | null }> {
  const host = target.env === "production" ? "https://api.push.apple.com" : "https://api.sandbox.push.apple.com";
  return new Promise((resolve) => {
    let settled = false;
    const done = (status: number, reason: string | null) => {
      if (settled) return;
      settled = true;
      client.close();
      resolve({ status, reason });
    };
    const client = http2.connect(host);
    client.on("error", () => done(0, "connect-error"));
    const req = client.request({
      ":method": "POST",
      ":path": `/3/device/${target.token}`,
      authorization: `bearer ${jwt}`,
      "apns-topic": APNS_TOPIC,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "content-type": "application/json",
    });
    let status = 0;
    let text = "";
    req.setEncoding("utf8");
    req.on("response", (h) => {
      status = Number(h[":status"]) || 0;
    });
    req.on("data", (c: string) => {
      text += c;
    });
    req.on("end", () => {
      let reason: string | null = null;
      try {
        reason = text ? ((JSON.parse(text) as { reason?: string }).reason ?? null) : null;
      } catch {
        /* no JSON body on success */
      }
      done(status, reason);
    });
    req.on("error", () => done(0, "request-error"));
    req.setTimeout(10_000, () => done(0, "timeout"));
    req.end(body);
  });
}

/**
 * Send a notification to every stored subscription. Dead subscriptions
 * (404/410 from the push service) are pruned automatically. Returns a count of
 * how many succeeded and how many were removed.
 */
export async function sendPushToAll(
  payload: PushPayload,
  opts: {
    /** Send to this one subscription only (the device asking for a test). */
    endpoint?: string;
    /** Stamp last_success_at. Off for tests, so "last arrived" means the
     *  morning push itself. */
    recordSuccess?: boolean;
  } = {},
): Promise<{ sent: number; removed: number; total: number }> {
  ensureConfigured();
  const db = supabase();
  let query = db.from("hrl_push_subs").select("endpoint, p256dh, auth");
  if (opts.endpoint) query = query.eq("endpoint", opts.endpoint);
  const { data: subs, error } = await query;
  if (error) throw new Error(error.message);

  const rows = (subs ?? []) as SubRow[];
  const body = JSON.stringify(payload);
  let sent = 0;
  const dead: string[] = [];
  const delivered: string[] = [];
  const nativeBody = apnsBody(payload);
  // A key Node can't parse (pasted without its BEGIN/END lines, in quotes)
  // skips the iPhone app like a missing key does; web push still goes out.
  let jwt: string | null = null;
  if (rows.some((r) => parseApnsEndpoint(r.endpoint))) {
    try {
      jwt = apnsJwt();
    } catch (e) {
      console.error("push: APNS_KEY could not be used to sign; skipping the iPhone app", e instanceof Error ? e.message : e);
    }
  }

  await Promise.all(
    rows.map(async (s) => {
      const native = parseApnsEndpoint(s.endpoint);
      if (native) {
        if (!jwt) {
          console.error("push: no usable APNS_KEY / APNS_KEY_ID; skipping the iPhone app");
          return;
        }
        const r = await sendApns(native, nativeBody, jwt);
        if (r.status === 200) {
          sent += 1;
          delivered.push(s.endpoint);
        } else if (r.status === 410 || r.reason === "BadDeviceToken" || r.reason === "Unregistered") {
          dead.push(s.endpoint);
        } else {
          console.error("apns send failed", r.status, r.reason);
        }
        return;
      }
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          body,
        );
        sent += 1;
        delivered.push(s.endpoint);
      } catch (e: unknown) {
        const status = (e as { statusCode?: number })?.statusCode;
        if (status === 404 || status === 410) {
          dead.push(s.endpoint);
        } else {
          console.error("push send failed", s.endpoint, status ?? e);
        }
      }
    }),
  );

  if (dead.length) {
    await db.from("hrl_push_subs").delete().in("endpoint", dead);
  }
  if (sent && opts.recordSuccess !== false) {
    // Only subscriptions that actually took the push are stamped.
    const live = delivered;
    if (live.length) {
      await db
        .from("hrl_push_subs")
        .update({ last_success_at: new Date().toISOString() })
        .in("endpoint", live);
    }
  }

  return { sent, removed: dead.length, total: rows.length };
}
