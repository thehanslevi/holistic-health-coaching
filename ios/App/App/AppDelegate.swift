import UIKit
import Capacitor
import UserNotifications

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // HealthKit: ask once, register background delivery, sync — but only
        // after the web view has finished its first load. The system permission
        // sheet blocks WebKit's network process from even launching, so asking
        // at launch meant a sheet over a black screen (and ~12s of nothing on a
        // simulator where no one taps). Poll the bridge's web view; give up
        // waiting after 20s and ask anyway (a background observer wake has no
        // web view to wait for).
        startHealthWhenLoaded(attempt: 0)
        return true
    }

    private func startHealthWhenLoaded(attempt: Int) {
        let bridgeVC = window?.rootViewController as? CAPBridgeViewController
        let loaded = bridgeVC?.webView.map { !$0.isLoading && $0.url != nil } ?? false
        if loaded || attempt >= 40 {
            HealthSync.shared.start()
            // Push permission after Health's sheet (iOS queues the two).
            PushSync.shared.start()
            return
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
            self?.startHealthWhenLoaded(attempt: attempt + 1)
        }
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Belt and braces: every foreground is a sync, so opening the app is
        // always enough to bring the server current even if a background
        // delivery was missed.
        // The one-time backfill retries here too: iOS can keep the app alive
        // for days without a fresh launch.
        HealthSync.shared.syncAll(reason: "foreground") {
            HealthSync.shared.backfillIfNeeded()
            HealthSync.shared.renameWorkoutsIfNeeded()
        }
    }

    // MARK: - Push (APNs)

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        PushSync.shared.didRegister(token: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        print("[push] registration failed: \(error.localizedDescription)")
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        // Called when the app was launched with a url. Feel free to add additional processing here,
        // but if you want the App API to support tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        // Called when the app was launched with an activity, including Universal Links.
        // Feel free to add additional processing here, but if you want the App API to support
        // tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

}

// MARK: - Native push
//
// The morning push used to reach only the Home Screen web app; this app had no
// way to receive one. Ask once, register with APNs on every launch (tokens can
// change), and hand the token to the server, which sends to it alongside web
// push (src/lib/push.ts). Debug builds (dev-signed, installed from the Mac) use
// Apple's development push service; App Store builds use production.
final class PushSync: NSObject, UNUserNotificationCenterDelegate {
    static let shared = PushSync()
    private let base = URL(string: "https://holistic-health-coaching.vercel.app")!

    func start() {
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
            guard granted else { return }
            DispatchQueue.main.async { UIApplication.shared.registerForRemoteNotifications() }
        }
    }

    func didRegister(token: Data) {
        let hex = token.map { String(format: "%02x", $0) }.joined()
        #if DEBUG
        let env = "development"
        #else
        let env = "production"
        #endif
        guard let body = try? JSONSerialization.data(withJSONObject: ["apns": ["token": hex, "env": env]]) else { return }
        var req = URLRequest(url: base.appendingPathComponent("/api/push/subscribe"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("Volt-iOS/1 Push", forHTTPHeaderField: "User-Agent")
        req.httpBody = body
        req.timeoutInterval = 20
        URLSession.shared.dataTask(with: req) { _, _, _ in }.resume()
    }

    // Show the banner even while the app is open.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .sound, .list])
    }
}
