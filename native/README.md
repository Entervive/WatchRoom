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
- Use **WatchRoom -> Server & Room Settings...** or press **`Ctrl+,`** (or `Cmd+,`) to test `/api/health`, set a custom server URL override, switch rooms, or reset to the default live server.

---

## 4. Automated GitHub Actions Builds & Releases

The repository includes `.github/workflows/build-and-release.yml`, which automatically runs tests and builds:

- `WatchRoom-android.apk` (Ubuntu + Gradle 8.7 + JDK 17)
- `WatchRoom-linux-x86_64.tar.gz` (Ubuntu + Cargo)
- `WatchRoom-windows-x86_64.exe` & `.zip` (Windows + Cargo)
- `WatchRoom-macOS.app.zip` & `WatchRoom-iOS-unsigned.ipa` (macOS + XcodeGen + Xcode)

Every push to `main`/`master` uploads workflow artifacts and updates the rolling **`latest`** pre-release on the GitHub **Releases** page. Pushing a version tag (for example, `git tag v1.0.0 && git push origin v1.0.0`) creates a permanent versioned **GitHub Release** with all installers attached.

