import Foundation
import HealthKit
import UIKit

// Volt's HealthKit bridge. This is the reason the native shell exists.
//
// HealthKit hands us the data a PWA can never read — sleep, HRV, resting HR,
// steps, active energy, and every Watch workout — and, via background delivery,
// wakes the app when new samples land (i.e. when the Watch syncs). Each wake
// aggregates the last week per local day (whole days only) and POSTs it in the exact shape the
// server already accepts from Health Auto Export, so nothing server-side had to
// change to retire HAE. Workouts go to /api/workouts/ingest, where runs become
// run logs and strength sessions become "detected sessions" to confirm.
//
// No JS involved: this runs from AppDelegate, so it works with the web view
// asleep or the app in the background.
final class HealthSync {
  static let shared = HealthSync()

  private let store = HKHealthStore()
  private let base = URL(string: "https://holistic-health-coaching.vercel.app")!
  private let queue = DispatchQueue(label: "volt.healthsync")
  private var observing = false

  private let hrv = HKQuantityType(.heartRateVariabilitySDNN)
  private let rhr = HKQuantityType(.restingHeartRate)
  private let steps = HKQuantityType(.stepCount)
  private let energy = HKQuantityType(.activeEnergyBurned)
  private let sleep = HKCategoryType(.sleepAnalysis)
  private let workouts = HKObjectType.workoutType()

  private var sampleTypes: [HKSampleType] { [hrv, rhr, steps, energy, sleep, workouts] }

  /// Ask once, then start background delivery + an initial sync.
  func start() {
    guard HKHealthStore.isHealthDataAvailable() else { return }
    let read: Set<HKObjectType> = Set(sampleTypes.map { $0 as HKObjectType })
    store.requestAuthorization(toShare: nil, read: read) { granted, _ in
      guard granted else { return }
      self.enableBackgroundDelivery()
      self.syncAll(reason: "launch") {
        self.backfillIfNeeded()
        self.renameWorkoutsIfNeeded()
      }
    }
  }

  // MARK: - One-time history backfill
  //
  // Until 2026-11-12 the server wrote each multi-day sync in one batch, which
  // blanked any field a day didn't carry. Every sync's oldest day carried only
  // resting HR, so 31 days (Aug 25 → Oct 31) lost their sleep, HRV, steps and
  // energy. And each day's last write here was as the window's first day, with
  // the night's pre-midnight sleep cut off (1.5-3h "nights" in October).
  // HealthKit still has all of it. Once per install of this build, re-derive
  // every day since this app started syncing (Aug 23; days before that came from
  // Health Auto Export and are left alone), in 30-day pieces, oldest first. As
  // the app's own source these overwrite its earlier values for those days:
  // filling the blanks and replacing the cut-short nights. A failed piece, or
  // HealthKit being locked, leaves the flag unset; the whole backfill runs again
  // next time (re-sending is harmless).

  private let backfillKey = "volt.healthBackfill.v1.done"
  private var backfilling = false

  func backfillIfNeeded() {
    // A locked phone can't read HealthKit (a background relaunch while locked
    // would otherwise "finish" having sent nothing). Wait for an unlocked open.
    DispatchQueue.main.async {
      guard UIApplication.shared.isProtectedDataAvailable else { return }
      self.queue.async { self.startBackfill() }
    }
  }

  private func startBackfill() {
    guard !backfilling, !UserDefaults.standard.bool(forKey: backfillKey) else { return }
    backfilling = true
    let cal = Calendar.current
    // The app's first sync day; earlier days are Health Auto Export's.
    let first = cal.date(from: DateComponents(year: 2026, month: 8, day: 23))!
    let today = cal.startOfDay(for: Date())
    var windows: [(Date, Date)] = []
    var s = first
    while s < today {
      let e = min(cal.date(byAdding: .day, value: 30, to: s)!, today)
      windows.append((s, e))
      s = e
    }
    runBackfill(windows, index: 0)
  }

  private func runBackfill(_ windows: [(Date, Date)], index: Int) {
    guard index < windows.count else {
      UserDefaults.standard.set(true, forKey: backfillKey)
      backfilling = false
      return
    }
    let (s, e) = windows[index]
    syncMetrics(from: s, to: e) { ok in
      self.queue.async {
        if ok {
          self.runBackfill(windows, index: index + 1)
        } else {
          self.backfilling = false // try again next launch
        }
      }
    }
  }

  /// iOS wakes us when new samples arrive (hourly at most). The observer's
  /// completion handler MUST be called or iOS stops delivering.
  private func enableBackgroundDelivery() {
    guard !observing else { return }
    observing = true
    for type in sampleTypes {
      store.enableBackgroundDelivery(for: type, frequency: .hourly) { _, _ in }
      let query = HKObserverQuery(sampleType: type, predicate: nil) { [weak self] _, completion, _ in
        self?.syncAll(reason: "observer:\(type.identifier)") { completion() }
      }
      store.execute(query)
    }
  }

  // MARK: - Sync

  private var inFlight = false
  private var lastSyncAt: Date?
  private var waiters: [() -> Void] = []

  /// Coalesced: six observers register at once and each fires its initial
  /// callback, and a foreground follows a launch — without this the same
  /// 7-day payload posted five times in 100ms. One sync at a time; callers
  /// arriving while one runs share its completion; a sync that finished in the
  /// last 20s is not repeated (the observer's completion is still honored).
  func syncAll(reason: String, done: @escaping () -> Void) {
    queue.async {
      if self.inFlight { self.waiters.append(done); return }
      if let t = self.lastSyncAt, Date().timeIntervalSince(t) < 20 { done(); return }
      self.inFlight = true
      let group = DispatchGroup()
      let cal = Calendar.current
      let weekAgo = cal.date(byAdding: .day, value: -7, to: cal.startOfDay(for: Date()))!
      group.enter(); self.syncMetrics(from: weekAgo, to: Date()) { _ in group.leave() }
      group.enter(); self.syncWorkouts(since: cal.date(byAdding: .day, value: -14, to: Date())!) { _ in group.leave() }
      group.notify(queue: self.queue) {
        self.inFlight = false
        self.lastSyncAt = Date()
        let ws = self.waiters; self.waiters = []
        done(); ws.forEach { $0() }
      }
    }
  }

  // MARK: Metrics → /api/health (HAE-shaped payload)

  private struct DayAgg {
    var steps: Double = 0
    var energy: Double = 0
    var rhr: [Double] = []
    var hrv: [Double] = []
    var sleepSeconds: Double = 0
  }

  /// Aggregate [start, end) per local day and post it. `done(true)` when the
  /// server accepted it (or there was nothing to send). Only days inside the
  /// window are sent: a resting-HR sample that began the day before `start`
  /// used to arrive as a day carrying nothing else.
  private func syncMetrics(from start: Date, to end: Date, done: @escaping (Bool) -> Void) {
    let cal = Calendar.current
    var days: [String: DayAgg] = [:]
    let lock = NSLock()
    // Any query that errors (e.g. HealthKit locked) makes the whole post a
    // failure, so the backfill can't mark itself done having read nothing.
    var failed = false
    func fail(_ e: Error?) { if e != nil { lock.lock(); failed = true; lock.unlock() } }
    func day(_ d: Date) -> String {
      let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"; f.timeZone = .current
      return f.string(from: d)
    }
    func upd(_ key: String, _ f: (inout DayAgg) -> Void) {
      lock.lock(); var a = days[key] ?? DayAgg(); f(&a); days[key] = a; lock.unlock()
    }

    let group = DispatchGroup()

    // Steps + energy: daily sums via statistics (dedupes Watch/phone overlap).
    for (type, unit, isSteps) in [(steps, HKUnit.count(), true), (energy, HKUnit.kilocalorie(), false)] {
      group.enter()
      var comps = DateComponents(); comps.day = 1
      let q = HKStatisticsCollectionQuery(quantityType: type, quantitySamplePredicate: HKQuery.predicateForSamples(withStart: start, end: end), options: .cumulativeSum, anchorDate: cal.startOfDay(for: end), intervalComponents: comps)
      q.initialResultsHandler = { _, coll, error in
        fail(error)
        coll?.enumerateStatistics(from: start, to: end) { s, _ in
          if let v = s.sumQuantity()?.doubleValue(for: unit), v > 0 {
            upd(day(s.startDate)) { if isSteps { $0.steps += v } else { $0.energy += v } }
          }
        }
        group.leave()
      }
      store.execute(q)
    }

    // RHR + HRV: per-sample, averaged per day server-side (we send each sample).
    for (type, unit, isRHR) in [(rhr, HKUnit.count().unitDivided(by: .minute()), true), (hrv, HKUnit.secondUnit(with: .milli), false)] {
      group.enter()
      let q = HKSampleQuery(sampleType: type, predicate: HKQuery.predicateForSamples(withStart: start, end: end), limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, samples, error in
        fail(error)
        for s in (samples as? [HKQuantitySample]) ?? [] {
          let v = s.quantity.doubleValue(for: unit)
          upd(day(s.startDate)) { if isRHR { $0.rhr.append(v) } else { $0.hrv.append(v) } }
        }
        group.leave()
      }
      store.execute(q)
    }

    // Sleep: asleep stages only, as a UNION of intervals. The Watch writes
    // core/deep/REM segments and the phone (or a third-party app) writes its own
    // overlapping samples — summing them all produced 18-hour nights. Merge
    // overlaps, then credit each merged block to the day it ends (wake day).
    // Read from a day before the window: the night ending on the window's first
    // day began the evening before, and starting at midnight dropped its
    // pre-midnight stages (that day is still the only one credited for it).
    group.enter()
    let sleepFrom = cal.date(byAdding: .day, value: -1, to: start)!
    let sq = HKSampleQuery(sampleType: sleep, predicate: HKQuery.predicateForSamples(withStart: sleepFrom, end: end), limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, samples, error in
      fail(error)
      let asleep: Set<Int> = [
        HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue,
        HKCategoryValueSleepAnalysis.asleepCore.rawValue,
        HKCategoryValueSleepAnalysis.asleepDeep.rawValue,
        HKCategoryValueSleepAnalysis.asleepREM.rawValue,
      ]
      var ivs: [(Date, Date)] = ((samples as? [HKCategorySample]) ?? [])
        .filter { asleep.contains($0.value) }
        .map { ($0.startDate, $0.endDate) }
      ivs.sort { $0.0 < $1.0 }
      var merged: [(Date, Date)] = []
      for iv in ivs {
        if let last = merged.last, iv.0 <= last.1 {
          merged[merged.count - 1].1 = max(last.1, iv.1)
        } else {
          merged.append(iv)
        }
      }
      for m in merged {
        upd(day(m.1)) { $0.sleepSeconds += m.1.timeIntervalSince(m.0) }
      }
      group.leave()
    }
    store.execute(sq)

    group.notify(queue: queue) {
      var metrics: [[String: Any]] = []
      func metric(_ name: String, _ units: String, _ points: [[String: Any]]) {
        if !points.isEmpty { metrics.append(["name": name, "units": units, "data": points]) }
      }
      // A window ending exactly at midnight covers the days before it; one
      // ending now (the regular sync) includes today.
      let firstKey = day(start)
      let lastKey = end == cal.startOfDay(for: end) ? day(end.addingTimeInterval(-1)) : day(end)
      let keys = days.keys.sorted().filter { $0 >= firstKey && $0 <= lastKey }
      metric("step_count", "count", keys.compactMap { k in days[k]!.steps > 0 ? ["date": "\(k) 00:00:00", "qty": days[k]!.steps.rounded()] : nil })
      metric("active_energy", "kcal", keys.compactMap { k in days[k]!.energy > 0 ? ["date": "\(k) 00:00:00", "qty": days[k]!.energy.rounded()] : nil })
      metric("resting_heart_rate", "count/min", keys.flatMap { k in days[k]!.rhr.map { ["date": "\(k) 00:00:00", "qty": $0] } })
      metric("heart_rate_variability", "ms", keys.flatMap { k in days[k]!.hrv.map { ["date": "\(k) 00:00:00", "qty": $0] } })
      metric("sleep_analysis", "hr", keys.compactMap { k in days[k]!.sleepSeconds > 0 ? ["date": "\(k) 00:00:00", "totalSleep": (days[k]!.sleepSeconds / 3600 * 100).rounded() / 100] : nil })

      if failed { done(false); return }
      guard !metrics.isEmpty else { done(true); return }
      self.post(path: "/api/health", body: ["source": "healthkit", "data": ["metrics": metrics]], done: done)
    }
  }

  // MARK: Workouts → /api/workouts/ingest

  /// What the Watch calls the workout. The coarse `type` above drives counting
  /// (strength, runs, aerobic); this is the name people recognise, shown in the
  /// app. Anything without a mapping is just "Workout".
  private func activityName(_ t: HKWorkoutActivityType) -> String {
    switch t {
    case .running: return "Run"
    case .walking: return "Walk"
    case .hiking: return "Hike"
    case .cycling: return "Ride"
    case .swimming: return "Swim"
    case .traditionalStrengthTraining: return "Strength"
    case .functionalStrengthTraining: return "Functional strength"
    case .coreTraining: return "Core training"
    case .highIntensityIntervalTraining: return "HIIT"
    case .yoga: return "Yoga"
    case .pilates: return "Pilates"
    case .barre: return "Barre"
    case .cardioDance, .socialDance: return "Dance"
    case .flexibility: return "Flexibility"
    case .mindAndBody: return "Mind and body"
    case .cooldown: return "Cooldown"
    case .mixedCardio: return "Mixed cardio"
    case .elliptical: return "Elliptical"
    case .rowing: return "Rowing"
    case .stairClimbing: return "Stair climbing"
    case .stairs: return "Stairs"
    case .crossTraining: return "Cross training"
    case .kickboxing: return "Kickboxing"
    case .boxing: return "Boxing"
    case .martialArts: return "Martial arts"
    case .tennis: return "Tennis"
    case .waterFitness: return "Water fitness"
    case .preparationAndRecovery: return "Recovery"
    default: return "Workout"
    }
  }

  // One-time: re-send workouts since Aug 20 so the ones already stored (filed
  // as "other") get their names. The server only fills in names on this pass;
  // it never inserts or logs anything new from it.
  private let workoutNamesKey = "volt.workoutNames.v1.done"

  func renameWorkoutsIfNeeded() {
    queue.async {
      guard !UserDefaults.standard.bool(forKey: self.workoutNamesKey) else { return }
      let since = Calendar.current.date(from: DateComponents(year: 2026, month: 8, day: 20))!
      self.syncWorkouts(since: since, renameOnly: true) { ok in
        if ok { UserDefaults.standard.set(true, forKey: self.workoutNamesKey) }
      }
    }
  }

  private func syncWorkouts(since start: Date, renameOnly: Bool = false, done: @escaping (Bool) -> Void) {
    let q = HKSampleQuery(sampleType: workouts, predicate: HKQuery.predicateForSamples(withStart: start, end: Date()), limit: HKObjectQueryNoLimit, sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)]) { _, samples, error in
      if error != nil { done(false); return }
      let iso = ISO8601DateFormatter()
      var out: [[String: Any]] = []
      for w in (samples as? [HKWorkout]) ?? [] {
        let kind: String
        switch w.workoutActivityType {
        case .running: kind = "running"
        case .walking, .hiking: kind = "walking"
        case .cycling: kind = "cycling"
        case .traditionalStrengthTraining, .functionalStrengthTraining: kind = "strength"
        case .swimming: kind = "swimming"
        case .elliptical, .rowing, .stairClimbing: kind = "cardio"
        default: kind = "other"
        }
        let local = DateFormatter(); local.dateFormat = "yyyy-MM-dd"; local.timeZone = .current
        var item: [String: Any] = [
          "uuid": w.uuid.uuidString,
          "type": kind,
          "activity": self.activityName(w.workoutActivityType),
          // The calendar day in HER timezone — the server must not derive this
          // from the UTC instant (an evening run would land on tomorrow).
          "local_date": local.string(from: w.startDate),
          "start": iso.string(from: w.startDate),
          "end": iso.string(from: w.endDate),
          "duration_s": Int(w.duration.rounded()),
        ]
        if let d = w.statistics(for: HKQuantityType(.distanceWalkingRunning))?.sumQuantity()?.doubleValue(for: .mile()) ?? w.statistics(for: HKQuantityType(.distanceCycling))?.sumQuantity()?.doubleValue(for: .mile()), d > 0 {
          item["distance_mi"] = (d * 100).rounded() / 100
        }
        if let hr = w.statistics(for: HKQuantityType(.heartRate))?.averageQuantity()?.doubleValue(for: HKUnit.count().unitDivided(by: .minute())) {
          item["avg_hr"] = Int(hr.rounded())
        }
        if let kcal = w.statistics(for: HKQuantityType(.activeEnergyBurned))?.sumQuantity()?.doubleValue(for: .kilocalorie()) {
          item["energy_kcal"] = Int(kcal.rounded())
        }
        out.append(item)
      }
      guard !out.isEmpty else { done(true); return }
      var body: [String: Any] = ["workouts": out]
      if renameOnly { body["rename_only"] = true }
      self.post(path: "/api/workouts/ingest", body: body, done: done)
    }
    store.execute(q)
  }

  // MARK: HTTP

  private func post(path: String, body: [String: Any], done: @escaping (Bool) -> Void) {
    guard let data = try? JSONSerialization.data(withJSONObject: body) else { done(false); return }
    var req = URLRequest(url: base.appendingPathComponent(path))
    req.httpMethod = "POST"
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    req.setValue("Volt-iOS/1 HealthKit", forHTTPHeaderField: "User-Agent")
    req.httpBody = data
    req.timeoutInterval = 25
    URLSession.shared.dataTask(with: req) { _, response, error in
      let status = (response as? HTTPURLResponse)?.statusCode ?? 0
      done(error == nil && (200..<300).contains(status))
    }.resume()
  }
}
