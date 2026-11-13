import { NextRequest, NextResponse } from "next/server";
import { checkAuth, errorResponse } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { apnsEndpoint, sendPushToAll } from "@/lib/push";

// Stores (POST) or removes (DELETE) a Web Push subscription for this device.
// Single-user app, so every subscription belongs to Hannah; we key on the
// push endpoint (unique per device+browser) and upsert.

type IncomingSub = {
  endpoint?: string;
  keys?: { p256dh?: string; auth?: string };
};

// When this device's subscription last had a push delivered. "On" only means the
// browser holds a subscription; this is whether anything actually arrives.
export async function GET(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;
  try {
    const endpoint = req.nextUrl.searchParams.get("endpoint");
    if (!endpoint) return NextResponse.json({ error: "endpoint required" }, { status: 400 });
    const { data, error } = await supabase()
      .from("hrl_push_subs")
      .select("created_at, last_success_at")
      .eq("endpoint", endpoint)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return NextResponse.json({
      known: !!data,
      created_at: (data?.created_at as string | undefined) ?? null,
      last_success_at: (data?.last_success_at as string | undefined) ?? null,
    });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;

  try {
    const body = await req.json();
    // { test: true, endpoint } → a test push to this device only. Needs no
    // secret: it can only reach a subscription the caller already holds.
    if (body?.test === true) {
      const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
      if (!endpoint) return NextResponse.json({ error: "endpoint required" }, { status: 400 });
      const result = await sendPushToAll(
        { title: "Volt · test", body: "Test push. This is where the morning one lands.", url: "/", tag: "test" },
        { endpoint, recordSuccess: false },
      );
      return NextResponse.json({ test: true, ...result });
    }
    // { apns: { token, env } } → the iPhone app's device token (it sends this on
    // every launch; tokens can change). Stored as an "apns:<env>:<token>" row.
    if (body?.apns) {
      const token = String(body.apns.token ?? "").toLowerCase();
      const env = body.apns.env === "production" ? "production" : body.apns.env === "development" ? "development" : null;
      if (!env || !/^[0-9a-f]{32,200}$/.test(token)) {
        return NextResponse.json({ error: "apns.token (hex) and apns.env required" }, { status: 400 });
      }
      const { error } = await supabase()
        .from("hrl_push_subs")
        .upsert(
          { endpoint: apnsEndpoint(env, token), p256dh: "apns", auth: "apns", user_agent: req.headers.get("user-agent") ?? "Volt iOS" },
          { onConflict: "endpoint" },
        );
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true, kind: "apns", env });
    }
    const sub = body?.subscription as IncomingSub | undefined;
    if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) {
      return NextResponse.json(
        { error: "A subscription with endpoint and keys is required." },
        { status: 400 },
      );
    }
    const { error } = await supabase()
      .from("hrl_push_subs")
      .upsert(
        {
          endpoint: sub.endpoint,
          p256dh: sub.keys.p256dh,
          auth: sub.keys.auth,
          user_agent: req.headers.get("user-agent") ?? null,
        },
        { onConflict: "endpoint" },
      );
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;

  try {
    const body = await req.json().catch(() => null);
    const endpoint = body?.endpoint as string | undefined;
    const db = supabase();
    // Clearing every subscription has to be asked for by name ({ all: true },
    // a "turn off" that lost its subscription). An empty body used to do it.
    if (!endpoint && body?.all !== true) {
      return NextResponse.json({ error: "endpoint required" }, { status: 400 });
    }
    const query = endpoint
      ? db.from("hrl_push_subs").delete().eq("endpoint", endpoint)
      : db.from("hrl_push_subs").delete().neq("endpoint", "");
    const { error } = await query;
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
