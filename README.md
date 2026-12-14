# WatchRoom

Real-time collaborative YouTube watch party across **Web**, **macOS**, **iOS**, **Android**, **Windows**, and **Linux**. Everyone in the same `#room` stays frame-synced over WebSockets with NTP-style clock drift compensation, a shared queue, live room chat, emoji reactions, and optional host-only playback locks.

---

## Features

- **Real-Time Playback Sync**: Server-authoritative room state with `/ws` WebSocket synchronization, 15s clock-offset pings, and automatic drift correction.
- **Built-In YouTube Search & Direct Links**: Search YouTube directly from `/api/youtube-search` (no YouTube API key required) or paste any `youtube.com` / `youtu.be` / Shorts / Live link.
- **Collaborative Queue & Room Chat**: Reorder/play/remove queued videos, chat live with system event notices, and send floating emoji reactions over the video stage.
- **Host Controls**: Toggle `Host-Only Controls` lock or transfer host ownership to another viewer.
- **Cross-Platform Native Apps**: Dedicated **SwiftUI (macOS & iOS)**, **Java (Android)**, and **Rust (Windows & Linux)** clients—each defaulting to the live WatchRoom server with an in-app **Server Settings** screen to test `/api/health` and override or reset the server URL.

---

## Quick Start (Web & Sync Server)

Requirements: **Node.js 22+**

```bash
# Install dependencies
npm install

# Run development server (Express + Vite + WebSocket on http://localhost:3000)
npm run dev

# Run unit tests & TypeScript typecheck
npm test
npm run lint

# Build & run production server
npm run build
npm start
```

---

## Native Desktop & Mobile Clients

All native projects live under [`native/`](native/README.md):

| Platform | Tech Stack | Directory |
| :--- | :--- | :--- |
| **macOS & iOS** | SwiftUI, `URLSessionWebSocketTask`, `WKWebView` | `native/apple-swift` |
| **Android** | Java 17, Material 3, OkHttp, `WebView` | `native/android-java` |
| **Windows & Linux** | Rust, `tao`, `wry`, `muda`, `reqwest` | `native/desktop-rust` |

See [`native/README.md`](native/README.md) for local build instructions.

---

## Automated GitHub Actions Builds & Releases

The workflow at `.github/workflows/build-and-release.yml` automatically builds and tests every platform:

- **On every push to `main` / `master`**: Runs all platform builds and publishes/updates a rolling **`latest`** pre-release on the **Releases** page with `WatchRoom-android.apk`, `WatchRoom-linux-amd64.deb`, `WatchRoom-linux-x86_64.tar.gz`, `WatchRoom-windows-x86_64.exe`, a signed or clearly marked unsigned macOS app, and `WatchRoom-iOS-unsigned.ipa`.
- **macOS downloads**: The app is signed and notarized when the Apple signing secrets are configured; otherwise the release labels it `WatchRoom-macOS-unsigned.app.zip`, which macOS Gatekeeper may block. See [`native/README.md`](native/README.md#macos-release-signing) for setup.
- **On pushing a version tag**:
  ```bash
  git tag v1.0.0
  git push origin v1.0.0
  ```
  Creates a permanent versioned **GitHub Release** with all compiled installers attached.

---

## License

Licensed under the [Apache License 2.0](LICENSE).
