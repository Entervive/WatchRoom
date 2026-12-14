# WatchRoom Native Clients

Native desktop and mobile source projects for **macOS & iOS (SwiftUI)**, **Android (Java)**, and **Windows & Linux (Rust)**.

All three native clients default to the live WatchRoom server URL:

```text
https://ais-pre-shdcheimyb32nkimksrpj7-946489157756.europe-west2.run.app
```

Every client also includes an in-app **Server Settings** screen to test `/api/health`, save a custom server URL override (such as `http://localhost:3000` or your own Cloud Run URL), or reset back to the default live server.

---

## 1. Apple (macOS & iOS) — SwiftUI (`native/apple-swift`)

- **Requirements**: Xcode 15+ (macOS 14+ / iOS 17+), optional `xcodegen` (`brew install xcodegen`).
- **Open or Generate Xcode Project**:
  ```bash
  cd native/apple-swift
  xcodegen generate
  open WatchRoom.xcodeproj
  ```
- **Run Unit Tests (SwiftPM)**:
  ```bash
  cd native/apple-swift
  swift test
  ```
- Select either **WatchRoom-macOS** or **WatchRoom-iOS** scheme in Xcode and build/run. Press `Cmd+,` on macOS or tap **Server** in the header to configure a custom server URL.

---

## 2. Android — Java (`native/android-java`)

- **Requirements**: Android Studio Ladybug+ or Gradle 8.7+ with JDK 17 and Android SDK 34 (`minSdk 26`).
- **Open & Build**:
  1. Open `native/android-java` in **Android Studio**.
  2. Allow Gradle sync to download dependencies (`androidx`, `material`, `okhttp`).
  3. Build & run on an emulator or physical device, or compile an APK via terminal:
     ```bash
     cd native/android-java
     ./gradlew assembleDebug
     ./gradlew testDebugUnitTest
     ```
- Tap **Server** in the top bar at any time to test `/api/health` or override the WatchRoom server URL.

---

## 3. Windows & Linux — Rust (`native/desktop-rust`)

- **Requirements**:
  - Rust toolchain (`rustup` + `cargo`, Rust 1.75+)
  - **Windows**: Microsoft Edge WebView2 Runtime (pre-installed on Windows 10/11) and MSVC build tools
  - **Linux (Debian/Ubuntu)**:
    ```bash
    sudo apt-get install -y libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev libxdo-dev pkg-config
    ```
- **Run & Build Release Binary**:
  ```bash
  cd native/desktop-rust
  cargo test
  cargo build --release
  ```
  The compiled desktop binary will be created at `target/release/watchroom-desktop` (Linux) or `target/release/watchroom-desktop.exe` (Windows).
- **Linux Prebuilt Packages**: Install `WatchRoom-linux-amd64.deb` (`sudo apt install ./WatchRoom-linux-amd64.deb`) on Debian/Ubuntu/Mint, or extract `WatchRoom-linux-x86_64.tar.gz` and run `./watchroom.sh` (or `./install.sh` to add WatchRoom with its icon to your app menu).
- Use **WatchRoom -> Server & Room Settings...** or press **`Ctrl+,`** (or `Cmd+,`) to test `/api/health`, set a custom server URL override, switch rooms, or reset to the default live server.

---

## 4. Automated GitHub Actions Builds & Releases

The repository includes `.github/workflows/build-and-release.yml`, which automatically runs tests and builds:

- `WatchRoom-android.apk` (Ubuntu + Gradle 8.7 + JDK 17)
- `WatchRoom-linux-amd64.deb` & `WatchRoom-linux-x86_64.tar.gz` (Ubuntu 22.04 + Cargo)
- `WatchRoom-windows-x86_64.exe` & `.zip` (Windows + Cargo)
- `WatchRoom-macOS.app.zip` (signed when secrets are configured; otherwise `WatchRoom-macOS-unsigned.app.zip`) and `WatchRoom-iOS-unsigned.ipa` (macOS + XcodeGen + Xcode)

Every push to `main`/`master` uploads workflow artifacts and updates the rolling **`latest`** pre-release on the GitHub **Releases** page. Pushing a version tag (for example, `git tag v1.0.0 && git push origin v1.0.0`) creates a permanent versioned **GitHub Release** with all installers attached.

### macOS release signing

The macOS app must be signed with a **Developer ID Application** certificate and notarized for Gatekeeper to accept it normally after download. Configure all five as repository Actions secrets (`Settings` → `Secrets and variables` → `Actions`):

- `APPLE_CERTIFICATE_BASE64`: Base64-encoded `.p12` export containing the Developer ID Application certificate and private key.
- `APPLE_CERTIFICATE_PASSWORD`: Password used when exporting that `.p12`.
- `APPLE_ID`: Apple ID used for notarization.
- `APPLE_APP_SPECIFIC_PASSWORD`: App-specific password for that Apple ID (not the account password).
- `APPLE_TEAM_ID`: Apple Developer team ID.

For example, encode the exported certificate on macOS with `base64 -i DeveloperID.p12 | tr -d '\n'` and save the output directly as the `APPLE_CERTIFICATE_BASE64` secret. The workflow imports the certificate into a temporary keychain, signs with hardened runtime, notarizes, staples Apple's ticket, then packages the app. If none of these secrets are set, CI instead publishes `WatchRoom-macOS-unsigned.app.zip` and warns that Gatekeeper may block it; a partially configured set fails the build rather than silently publishing an unsigned app.

Public distribution with a Developer ID certificate and notarization generally requires paid Apple Developer Program membership. If you choose to run an unsigned build, only bypass Gatekeeper if you trust the download. After extracting `WatchRoom.app` and moving it to `/Applications`, remove only its quarantine attribute with:

```bash
xattr -dr com.apple.quarantine "/Applications/WatchRoom.app"
```

This does not sign or notarize the app; it removes macOS's downloaded-file quarantine marker and bypasses that Gatekeeper check. Prefer the signed and notarized build when available.

