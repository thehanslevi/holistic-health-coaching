# Native shell — Volt on iOS with HealthKit

**Goal:** the sync problem ends. Sleep, HRV, resting HR, steps, and every Watch
workout flow into Volt in the background, with no third-party exporter and
nothing for Hannah to run. Runs log themselves. Push arrives natively.

## Why a shell and not a rewrite

The web app is the product — the coach, the logger, the Today screen. A PWA
cannot read HealthKit and never will. A native shell keeps 100% of the web app
and adds the two things only native can do: **HealthKit** and **real push**.

## Architecture

- **Capacitor 6** iOS project in `ios/`, app id `com.hrl.volt`.
- **Remote-loaded web app:** `capacitor.config.ts` → `server.url =
  https://holistic-health-coaching.vercel.app`. No static export, no build-time
  bundling of the Next app; every Vercel deploy is instantly the native app's UI.
  (Next API routes keep working because the page is served from Vercel.)
- **Bridge detection:** the web app checks `window.Capacitor?.isNativePlatform()`
  and, when native, hides the web-push opt-in (native push replaces it) and
  shows "Health: connected" instead of the HAE status line.

## HealthKit plugin — in-house, small

Community plugins do foreground queries only. Background delivery needs ~150
lines of Swift we own (`ios/App/App/HealthSync.swift`):

1. **Authorization** for: sleepAnalysis, heartRateVariabilitySDNN,
   restingHeartRate, stepCount, activeEnergyBurned, workoutType.
2. **`HKObserverQuery` + `enableBackgroundDelivery(.hourly)`** per type. iOS
   wakes the app when new samples land (Watch sync) — this is the mechanism HAE
   cannot use from a third-party app on a schedule.
3. **On wake:** anchored queries since the last anchor → aggregate per day
   (same shapes `/api/health` already accepts, `source: "healthkit"`) → POST.
4. **Workouts:** each new `HKWorkout` → POST `/api/workouts/ingest` with
   `{type, start, end, distance_mi, duration_s, avg_hr, splits?}`.
   - `running`/`walking` → a run log is created (`RunLogData`: run_date,
     run_dist, run_time; type inferred from pace pattern; ankle fields empty →
     it becomes a **pending run** so the next-morning check still asks).
   - `traditionalStrengthTraining` → a **detected session** row; Today shows
     "Lifted 11:02–11:41 — log the sets?" which opens the logger with the
     rotation's next session and the timestamps prefilled.
5. **Foreground catch-up** on every app open (belt and braces).
6. **Whole days only** (2026-11-12): each metrics post covers the days inside
   its window; a resting-HR sample that began the day before used to arrive as
   a day carrying nothing else. Sleep is read from a day before the window, so
   the night ending on its first day keeps its pre-midnight stages (each day's
   last write used to be that cut-short first day: 1.5–3h "nights").
7. **One-time history backfill** (2026-11-12, next build): on the first
   unlocked launch or foreground after install, every day since 2026-08-23
   (the app's first sync day; earlier days are Health Auto Export's and are
   left alone) is re-derived and re-sent in 30-day pieces, oldest first, as
   the app's own source. That fills the 31 days the old batch write blanked
   (Aug 25 → Oct 31) and replaces the cut-short nights.
   `volt.healthBackfill.v1.done` in UserDefaults marks it done; a failed piece
   or a HealthKit read error leaves it unset and it runs again next time.
   **The server's health write fix must be live before this build is
   installed**, so the re-sent days go through the writer that never blanks a
   field. Take a backup (`scripts/backup.mjs`) before installing.
   Shipped as build 1.1 (2), installed 2026-11-12; the backfill ran on first
   open (see the v6.2 changelog entry).

**Installing a build** (dev-signed, no TestFlight; the phone must be paired
with this Mac):
`xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug
-derivedDataPath ios/DerivedData -destination 'generic/platform=iOS'
-allowProvisioningUpdates build`, then `xcrun devicectl device install app
--device <id from 'xcrun devicectl list devices'>
ios/DerivedData/Build/Products/Debug-iphoneos/App.app`.

Entitlements: HealthKit, HealthKit background delivery, Background Modes
(processing, remote-notification), Push.

## Push

Built 2026-11-12 (v6.6), no plugin. `PushSync` in `AppDelegate.swift` asks for
permission after the Health sheet, calls `registerForRemoteNotifications` on
every launch, and POSTs `{apns: {token, env}}` to `/api/push/subscribe`
(`env` is `development` for Debug builds installed from the Mac, `production`
for App Store builds). The server stores it as `apns:<env>:<token>` in
`hrl_push_subs`. `sendPushToAll` (src/lib/push.ts) sends to those rows over
HTTP/2 with an ES256 provider token; web push subscriptions stay as they were.

Entitlement: `aps-environment` = `development` (App.entitlements). An App
Store archive switches it to production automatically.

Vercel settings (production): `APNS_KEY` (the .p8 contents), `APNS_KEY_ID`.
Optional: `APNS_TEAM_ID` (default MK967HUYK6), `APNS_TOPIC` (default
com.hrl.volt). To make the key: Apple Developer → Certificates, Identifiers &
Profiles → Keys → + → Apple Push Notifications service (APNs) → download the
.p8 (one download only) and note the Key ID.

Test one device: `POST /api/push/subscribe {test: true, endpoint: "apns:development:<token>"}`.

## What changes in the web app (small)

- `src/lib/native.ts`: `isNative()`, `onNativeHealthSync(cb)`.
- Today: HAE status line → "Health synced 6:02 AM" from `hrl_sync_events`
  (already exists; the shell's POSTs land in the same log).
- `/api/workouts/ingest` (new) + `hrl_detected_sessions` (new) + run auto-log.

## Delivery

1. **Shell + HealthKit read on open** — TestFlight build 1. Retires HAE.
2. **Background delivery + workouts → auto-logged runs** — build 2.
3. **Native push + detected strength sessions** — build 3.
4. **Lock-screen widget** (WidgetKit: today's session + readiness) — build 4.

Each build ships through the existing `ship-to-app-store` flow (EAS not needed —
plain Xcode archive → TestFlight). Apple Developer account: active.

## Not doing

- Rewriting UI in Swift/React Native. The web app stays the product.
- Static export of Next. Remote-load is simpler and keeps API routes.
- Android. Single user, iPhone.
