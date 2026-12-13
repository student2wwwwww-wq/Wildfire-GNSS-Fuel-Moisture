# Mobile PWA & Native iOS Build Guide (Capacitor)

## Current Platform Status & Honest Disclosure

- **Implemented & Verified**:
  - Responsive mobile web application tested down to iPhone SE (`375 × 667`), iPhone 14/15 (`390 × 844`, `393 × 852`), and iPhone Pro Max (`430 × 932`) viewports.
  - Installable Progressive Web App (PWA) with `manifest.webmanifest`, `sw.js` offline Service Worker, iPhone `apple-touch-icon-180.png`, `viewport-fit=cover`, safe-area CSS insets, and standalone display mode.
  - Shared Capacitor shell configuration (`frontend/capacitor.config.ts`) and original 1024×1024 universal AppIcon asset catalog (`frontend/ios/App/App/Assets.xcassets/AppIcon.appiconset/`).
- **Not Executed on This Host**:
  - Development occurred on Windows. No native iOS `.xcodeproj` compilation, code signing, `.ipa` packaging, device provisioning, or TestFlight / App Store submission has been performed. No fabricated `.ipa` artifacts are included.
- **Hardware & Scientific Limitation (Important)**:
  - Standard iOS Safari and CoreLocation / Geolocation APIs do **not** expose raw automotive GNSS carrier-phase or per-satellite C/N0 observables.
  - Accordingly, both the iPhone PWA and the Capacitor iOS wrapper operate exclusively as an **interactive simulation and historical research visualization platform**. Real raw L-band GNSS transmissometry remains planned for dedicated dual Unicore UM980 hardware on Raspberry Pi (`docs/receiver.md`).

---

## 1. Install Immediately on iPhone (Safari PWA — No Mac Required)

1. Open the public deployment in Safari on an iPhone:
   `https://student2wwwwww-wq.github.io/Wildfire-GNSS-Fuel-Moisture/`
2. Tap the **Share** button in Safari's bottom toolbar.
3. Choose **Add to Home Screen** and confirm **Firewatch**.
4. Launch **Firewatch** from the Home Screen in full-screen standalone mode.
5. After the first load caches the app shell, switch to Airplane Mode to verify offline gameplay of *Firewatch: The Parking Network* (Quick Play, Strategy Challenge, and Sandbox).

---

## 2. Building the Native iOS App via Capacitor (Requires macOS + Xcode 16+)

Run these steps on a Mac with Node.js 22+, CocoaPods (or Swift Package Manager), and Xcode installed:

```bash
# 1. From repository root, build the standalone static bundle (shared engine, no private backend)
cd frontend
npm install
npm run build:judges

# 2. Add Capacitor runtime and native iOS platform wrapper
npm install @capacitor/core @capacitor/cli @capacitor/ios
npx cap add ios

# 3. Copy the prepared 1024x1024 AppIcon asset catalog and sync web assets
npx cap sync ios

# 4. Open in Xcode
npx cap open ios
```

### Xcode Project Configuration Checklist
1. Select the **App** target in Xcode (`ios/App/App.xcodeproj`).
2. Confirm **Bundle Identifier**: `edu.wildfiregnss.firewatch` (or replace with your organization reverse-DNS ID).
3. Confirm **Display Name**: `Firewatch GNSS` and **Minimum Deployments**: iOS 16.0+.
4. Verify `Assets.xcassets/AppIcon` contains the 1024×1024 `AppIcon-1024.png` icon generated in `frontend/ios/App/App/Assets.xcassets/AppIcon.appiconset/`.
5. Confirm `Info.plist` sets `UIStatusBarStyle = UIStatusBarStyleLightContent` and supports both Portrait and Landscape orientations.

### Signing, Provisioning & TestFlight Checklist
- [ ] Enroll in an Apple Developer Program team (do not automate or commit certificates/provisioning profiles to Git).
- [ ] Enable **Automatically manage signing** in Xcode → Signing & Capabilities and select your Team.
- [ ] Test on a physical iPhone over USB (`Product → Run`) in both portrait and landscape orientations and in Airplane Mode.
- [ ] Run `Product → Archive`, validate in Xcode Organizer, and upload to **App Store Connect → TestFlight**.
- [ ] In App Store metadata, clearly describe that the vehicle monitoring gameplay is an educational/research simulation and collects no driver telemetry or personal location data.
