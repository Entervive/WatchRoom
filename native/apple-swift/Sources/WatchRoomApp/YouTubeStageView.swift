import Combine
import SwiftUI
import WebKit
import WatchRoomKit

final class YouTubeBridgeCoordinator: NSObject, WKScriptMessageHandler {
    var webView: WKWebView?
    var isReady = false
    var loadedVideoId: String?
    var suppressEventsUntil: Date = .distantPast
    var endedHandledForVideoId: String?

    var onReady: () -> Void = {}
    var onStateChange: (Int, Double, Double) -> Void = { _, _, _ in }
    var onError: (Int) -> Void = { _ in }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let dict = message.body as? [String: Any],
              let event = dict["event"] as? String else { return }

        switch event {
        case "ready":
            isReady = true
            onReady()
        case "state":
            let state = dict["state"] as? Int ?? -1
            let time = dict["time"] as? Double ?? 0
            let duration = dict["duration"] as? Double ?? 0
            onStateChange(state, time, duration)
        case "error":
            let code = dict["code"] as? Int ?? 0
            onError(code)
        default:
            break
        }
    }

    func evalJS(_ script: String) {
        webView?.evaluateJavaScript(script, completionHandler: nil)
    }

    func loadVideo(id: String, startSeconds: Double, autoplay: Bool) {
        loadedVideoId = id
        endedHandledForVideoId = nil
        let safeId = id.replacingOccurrences(of: "'", with: "")
        if autoplay {
            evalJS("window.wrPlayer && window.wrPlayer.loadVideoById({videoId:'\(safeId)',startSeconds:\(startSeconds)});")
        } else {
            evalJS("window.wrPlayer && window.wrPlayer.cueVideoById({videoId:'\(safeId)',startSeconds:\(startSeconds)});")
        }
    }

    func play() {
        evalJS("window.wrPlayer && window.wrPlayer.playVideo();")
    }

    func pause() {
        evalJS("window.wrPlayer && window.wrPlayer.pauseVideo();")
    }

    func seek(to seconds: Double) {
        evalJS("window.wrPlayer && window.wrPlayer.seekTo(\(seconds), true);")
    }

    func setRate(_ rate: Double) {
        evalJS("window.wrPlayer && window.wrPlayer.setPlaybackRate(\(rate));")
    }

    func setMuted(_ muted: Bool, volume: Double) {
        if muted {
            evalJS("window.wrPlayer && window.wrPlayer.mute();")
        } else {
            evalJS("window.wrPlayer && (window.wrPlayer.unMute(), window.wrPlayer.setVolume(\(Int(volume))));")
        }
    }
}

private func makeYouTubePlayerHTML(initialVideoId: String, origin: String) -> String {
    let escapedId = initialVideoId.replacingOccurrences(of: "'", with: "")
    return """
    <!doctype html>
    <html>
      <head>
        <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
        <style>
          html, body, #player { margin: 0; padding: 0; width: 100%; height: 100%; background: #07090C; overflow: hidden; }
        </style>
      </head>
      <body>
        <div id="player"></div>
        <script src="https://www.youtube.com/iframe_api"></script>
        <script>
          function post(payload) {
            try { window.webkit.messageHandlers.watchroom.postMessage(payload); } catch (e) {}
          }
          function onYouTubeIframeAPIReady() {
            window.wrPlayer = new YT.Player('player', {
              videoId: '\(escapedId)',
              playerVars: {
                autoplay: 0,
                controls: 1,
                enablejsapi: 1,
                modestbranding: 1,
                playsinline: 1,
                rel: 0,
                origin: '\(origin)'
              },
              events: {
                onReady: function() { post({ event: 'ready' }); },
                onStateChange: function(ev) {
                  var time = 0, duration = 0;
                  try { time = ev.target.getCurrentTime() || 0; duration = ev.target.getDuration() || 0; } catch (e) {}
                  post({ event: 'state', state: ev.data, time: time, duration: duration });
                },
                onError: function(ev) {
                  post({ event: 'error', code: ev.data });
                }
              }
            });
          }
        </script>
      </body>
    </html>
    """
}

private func makeConfiguredWebView(coordinator: YouTubeBridgeCoordinator) -> WKWebView {
    let config = WKWebViewConfiguration()
    let controller = WKUserContentController()
    controller.add(coordinator, name: "watchroom")
    config.userContentController = controller
    #if os(iOS)
    config.allowsInlineMediaPlayback = true
    config.mediaTypesRequiringUserActionForPlayback = []
    #elseif os(macOS)
    config.mediaTypesRequiringUserActionForPlayback = []
    #endif
    let webView = WKWebView(frame: .zero, configuration: config)
    #if os(iOS)
    webView.isOpaque = false
    webView.backgroundColor = .clear
    webView.scrollView.isScrollEnabled = false
    #endif
    coordinator.webView = webView
    return webView
}

#if os(iOS)
private struct PlatformYouTubeWebView: UIViewRepresentable {
    let initialVideoId: String
    let serverOrigin: String
    let coordinator: YouTubeBridgeCoordinator

    func makeUIView(context: Context) -> WKWebView {
        let webView = makeConfiguredWebView(coordinator: coordinator)
        let html = makeYouTubePlayerHTML(initialVideoId: initialVideoId, origin: serverOrigin)
        webView.loadHTMLString(html, baseURL: URL(string: serverOrigin))
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
#elseif os(macOS)
private struct PlatformYouTubeWebView: NSViewRepresentable {
    let initialVideoId: String
    let serverOrigin: String
    let coordinator: YouTubeBridgeCoordinator

    func makeNSView(context: Context) -> WKWebView {
        let webView = makeConfiguredWebView(coordinator: coordinator)
        let html = makeYouTubePlayerHTML(initialVideoId: initialVideoId, origin: serverOrigin)
        webView.loadHTMLString(html, baseURL: URL(string: serverOrigin))
        return webView
    }

    func updateNSView(_ nsView: WKWebView, context: Context) {}
}
#endif

struct YouTubeStageView: View {
    @ObservedObject var client: WatchRoomClient
    let theaterMode: Bool
    let onToggleTheater: () -> Void

    @State private var coordinator = YouTubeBridgeCoordinator()
    @State private var playerReady = false
    @State private var embedError: String?
    @State private var hasStartedInSession = false
    @State private var displayTime: Double = 0
    @State private var isScrubbing = false
    @State private var scrubValue: Double = 0
    @State private var isMuted = false
    @State private var volume: Double = 80
    @State private var lastPlayerState: Int = -1
    @State private var lastKnownYTTime: Double = 0

    private let reactionEmojis = ["🔥", "👏", "😂", "❤️", "😮", "🍿"]
    private let rates = [0.5, 1.0, 1.25, 1.5, 2.0]

    private let clockTimer = Timer.publish(every: 0.25, on: .main, in: .common).autoconnect()

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ZStack {
                Color(hex: 0x07090C)

                if let videoId = client.playback.videoId {
                    PlatformYouTubeWebView(
                        initialVideoId: videoId,
                        serverOrigin: client.serverURL,
                        coordinator: coordinator
                    )
                    .opacity(embedError == nil ? 1 : 0)
                }

                if client.playback.videoId == nil || embedError != nil || !playerReady || (!hasStartedInSession && !client.playback.isPlaying) {
                    posterOverlay
                }

                // Floating reactions
                GeometryReader { geo in
                    ForEach(client.reactions) { rx in
                        VStack(spacing: 2) {
                            Text(rx.emoji)
                                .font(.title2)
                            Text(rx.senderName)
                                .font(.caption2.weight(.medium))
                                .foregroundColor(.white)
                                .padding(.horizontal, 6)
                                .padding(.vertical, 2)
                                .background(Color.black.opacity(0.75), in: RoundedRectangle(cornerRadius: 4))
                        }
                        .position(
                            x: max(36, min(geo.size.width - 36, geo.size.width * (rx.xPercent / 100.0))),
                            y: geo.size.height * 0.65
                        )
                        .transition(.opacity.combined(with: .move(edge: .bottom)))
                    }
                }
                .allowsHitTesting(false)
            }
            .aspectRatio(16.0 / 9.0, contentMode: .fit)
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(CinemaTheme.border, lineWidth: 1)
            )

            transportPanel
        }
        .onAppear(perform: wireCoordinator)
        .onChange(of: client.playback) { _, next in
            if next.isPlaying || next.currentTime > 0 {
                hasStartedInSession = true
            }
            reconcilePlayer(with: next)
        }
        .onChange(of: client.playback.videoId) { _, _ in
            embedError = nil
        }
        .onReceive(clockTimer) { _ in
            let nowMs = Date().timeIntervalSince1970 * 1000.0 + client.clockOffsetMs
            let expected = SyncMath.computeEffectiveTime(playback: client.playback, serverNowMs: nowMs)
            if !isScrubbing {
                displayTime = expected
            }
            if playerReady && client.playback.isPlaying && client.playback.videoId != nil {
                if SyncMath.shouldCorrectDrift(localTimeSec: lastKnownYTTime, targetTimeSec: expected, thresholdSec: 2.2) {
                    coordinator.suppressEventsUntil = Date().addingTimeInterval(0.8)
                    coordinator.seek(to: expected)
                    lastKnownYTTime = expected
                } else {
                    lastKnownYTTime += 0.25 * client.playback.playbackRate
                }
            }
        }
    }

    @ViewBuilder
    private var posterOverlay: some View {
        ZStack {
            Color(hex: 0x07090C)
            if let videoId = client.playback.videoId {
                if let thumbURL = YouTubeUtils.thumbnailURL(for: videoId) {
                    AsyncImage(url: thumbURL) { phase in
                        if let img = phase.image {
                            img.resizable().scaledToFill().opacity(0.55)
                        }
                    }
                    .clipped()
                }
                LinearGradient(
                    colors: [Color.clear, Color(hex: 0x07090C).opacity(0.65), Color(hex: 0x07090C)],
                    startPoint: .top,
                    endPoint: .bottom
                )

                VStack(spacing: 10) {
                    if let embedError {
                        Text(embedError)
                            .font(.subheadline.weight(.semibold))
                            .foregroundColor(.white)
                            .multilineTextAlignment(.center)
                        Text(client.playback.title)
                            .font(.caption)
                            .foregroundColor(CinemaTheme.textMuted)
                            .lineLimit(1)
                        if let watchURL = URL(string: "https://www.youtube.com/watch?v=\(videoId)") {
                            Link("Watch on YouTube", destination: watchURL)
                                .font(.caption.weight(.semibold))
                                .foregroundColor(.white)
                                .padding(.horizontal, 14)
                                .padding(.vertical, 8)
                                .background(CinemaTheme.accent, in: RoundedRectangle(cornerRadius: 8))
                        }
                    } else {
                        Button(action: togglePlay) {
                            Image(systemName: client.playback.isPlaying ? "pause.fill" : "play.fill")
                                .font(.title2.weight(.bold))
                                .foregroundColor(.white)
                                .frame(width: 56, height: 56)
                                .background(CinemaTheme.accent, in: Circle())
                        }
                        .buttonStyle(.plain)
                        .disabled(!client.canControlPlayback)

                        Text(client.playback.title)
                            .font(.subheadline.weight(.semibold))
                            .foregroundColor(.white)
                            .lineLimit(1)
                            .padding(.horizontal, 16)

                        Text("\(client.playback.author.isEmpty ? "YouTube" : client.playback.author) · \(client.playback.isPlaying ? "Playing in sync" : "Paused")")
                            .font(.caption)
                            .foregroundColor(CinemaTheme.textMuted)
                    }
                }
            } else {
                VStack(spacing: 6) {
                    Text("Ready to watch together")
                        .font(.headline)
                        .foregroundColor(CinemaTheme.textPrimary)
                    Text("Search YouTube or paste a video link above to load a video for everyone.")
                        .font(.subheadline)
                        .foregroundColor(CinemaTheme.textMuted)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 24)
                }
            }
        }
    }

    private var transportPanel: some View {
        let shownTime = isScrubbing ? scrubValue : displayTime
        let maxTime = max(client.playback.duration, ceil(shownTime), 100)

        return VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
                Text(SyncMath.formatTimestamp(shownTime))
                    .font(.system(.caption, design: .monospaced).weight(.medium))
                    .monospacedDigit()
                    .foregroundColor(CinemaTheme.textPrimary)
                    .frame(width: 48, alignment: .trailing)

                Slider(
                    value: Binding(
                        get: { shownTime },
                        set: { next in
                            isScrubbing = true
                            scrubValue = next
                        }
                    ),
                    in: 0...maxTime,
                    onEditingChanged: { editing in
                        if !editing {
                            isScrubbing = false
                            displayTime = scrubValue
                            if client.canControlPlayback {
                                coordinator.suppressEventsUntil = Date().addingTimeInterval(0.7)
                                coordinator.seek(to: scrubValue)
                                lastKnownYTTime = scrubValue
                                client.seek(to: scrubValue)
                            }
                        }
                    }
                )
                .tint(CinemaTheme.accent)
                .disabled(!client.canControlPlayback || client.playback.videoId == nil)

                Text(client.playback.duration > 0 ? SyncMath.formatTimestamp(client.playback.duration) : "LIVE")
                    .font(.system(.caption, design: .monospaced))
                    .monospacedDigit()
                    .foregroundColor(CinemaTheme.textMuted)
                    .frame(width: 48, alignment: .leading)
            }

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    Button(action: togglePlay) {
                        Label(
                            client.playback.isPlaying ? "Pause" : "Play",
                            systemImage: client.playback.isPlaying ? "pause.fill" : "play.fill"
                        )
                        .font(.subheadline.weight(.semibold))
                        .foregroundColor(.white)
                        .padding(.horizontal, 14)
                        .frame(height: 40)
                        .background(CinemaTheme.accent, in: RoundedRectangle(cornerRadius: 8))
                    }
                    .buttonStyle(.plain)
                    .disabled(!client.canControlPlayback || client.playback.videoId == nil)
                    .opacity((!client.canControlPlayback || client.playback.videoId == nil) ? 0.45 : 1)

                    Button(action: { client.playNext() }) {
                        Label("Next", systemImage: "forward.end.fill")
                            .font(.subheadline.weight(.medium))
                            .foregroundColor(CinemaTheme.textPrimary)
                            .padding(.horizontal, 12)
                            .frame(height: 40)
                            .background(CinemaTheme.elevated, in: RoundedRectangle(cornerRadius: 8))
                            .overlay(RoundedRectangle(cornerRadius: 8).stroke(CinemaTheme.border, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                    .disabled(!client.canControlPlayback || client.queue.isEmpty)
                    .opacity((!client.canControlPlayback || client.queue.isEmpty) ? 0.4 : 1)

                    Button(action: toggleMute) {
                        Image(systemName: isMuted ? "speaker.slash.fill" : "speaker.wave.2.fill")
                            .foregroundColor(isMuted ? CinemaTheme.rose : CinemaTheme.textPrimary)
                            .frame(width: 40, height: 40)
                            .background(CinemaTheme.elevated, in: RoundedRectangle(cornerRadius: 8))
                            .overlay(RoundedRectangle(cornerRadius: 8).stroke(CinemaTheme.border, lineWidth: 1))
                    }
                    .buttonStyle(.plain)

                    Menu {
                        ForEach(rates, id: \.self) { rate in
                            Button("\(rate, specifier: "%g")x") {
                                let nowMs = Date().timeIntervalSince1970 * 1000.0 + client.clockOffsetMs
                                let current = SyncMath.computeEffectiveTime(playback: client.playback, serverNowMs: nowMs)
                                client.setPlaybackRate(rate, currentTime: current)
                            }
                        }
                    } label: {
                        Text("\(client.playback.playbackRate, specifier: "%g")x")
                            .font(.system(.caption, design: .monospaced).weight(.semibold))
                            .foregroundColor(CinemaTheme.textPrimary)
                            .padding(.horizontal, 12)
                            .frame(height: 40)
                            .background(CinemaTheme.elevated, in: RoundedRectangle(cornerRadius: 8))
                            .overlay(RoundedRectangle(cornerRadius: 8).stroke(CinemaTheme.border, lineWidth: 1))
                    }
                    .disabled(!client.canControlPlayback || client.playback.videoId == nil)

                    HStack(spacing: 4) {
                        ForEach(reactionEmojis, id: \.self) { emoji in
                            Button(emoji) {
                                client.sendReaction(emoji)
                            }
                            .buttonStyle(.plain)
                            .frame(width: 34, height: 34)
                            .background(CinemaTheme.header, in: RoundedRectangle(cornerRadius: 6))
                        }
                    }
                    .padding(3)
                    .background(CinemaTheme.header, in: RoundedRectangle(cornerRadius: 8))
                    .overlay(RoundedRectangle(cornerRadius: 8).stroke(CinemaTheme.border, lineWidth: 1))

                    Button(action: { client.requestResync() }) {
                        Label("Resync", systemImage: "arrow.clockwise")
                            .font(.caption.weight(.medium))
                            .foregroundColor(CinemaTheme.textMuted)
                            .padding(.horizontal, 12)
                            .frame(height: 40)
                            .background(CinemaTheme.elevated, in: RoundedRectangle(cornerRadius: 8))
                            .overlay(RoundedRectangle(cornerRadius: 8).stroke(CinemaTheme.border, lineWidth: 1))
                    }
                    .buttonStyle(.plain)

                    #if os(macOS)
                    Button(action: onToggleTheater) {
                        Label(
                            theaterMode ? "Show Panel" : "Theater",
                            systemImage: theaterMode ? "rectangle.righthalf.inset.filled" : "rectangle.expand.vertical"
                        )
                        .font(.caption.weight(.medium))
                        .foregroundColor(CinemaTheme.textMuted)
                        .padding(.horizontal, 12)
                        .frame(height: 40)
                        .background(CinemaTheme.elevated, in: RoundedRectangle(cornerRadius: 8))
                        .overlay(RoundedRectangle(cornerRadius: 8).stroke(CinemaTheme.border, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                    #endif
                }
            }

            Divider().overlay(CinemaTheme.subtleBorder)

            VStack(alignment: .leading, spacing: 4) {
                Text(client.playback.title)
                    .font(.headline)
                    .foregroundColor(CinemaTheme.textPrimary)
                    .lineLimit(1)
                HStack(spacing: 6) {
                    Text(client.playback.author.isEmpty ? "YouTube" : client.playback.author)
                    Text("·")
                    Text(client.playback.isPlaying ? "Playing in sync" : "Paused")
                    if client.hostLock {
                        Text("·")
                        Label("Host-only controls", systemImage: "lock.fill")
                            .foregroundColor(CinemaTheme.amber)
                    }
                }
                .font(.caption)
                .foregroundColor(CinemaTheme.textMuted)
            }
        }
        .padding(14)
        .background(CinemaTheme.panel, in: RoundedRectangle(cornerRadius: 12))
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(CinemaTheme.border, lineWidth: 1)
        )
    }

    private func wireCoordinator() {
        coordinator.onReady = {
            playerReady = true
            coordinator.setMuted(isMuted, volume: volume)
            reconcilePlayer(with: client.playback)
        }
        coordinator.onStateChange = { state, time, duration in
            lastPlayerState = state
            lastKnownYTTime = time
            if duration > 0 && client.playback.duration == 0 {
                client.reportDuration(duration)
            }
            if state == 0, let vid = client.playback.videoId, client.canControlPlayback, coordinator.endedHandledForVideoId != vid {
                coordinator.endedHandledForVideoId = vid
                client.playNext()
                return
            }
            guard Date() >= coordinator.suppressEventsUntil, client.canControlPlayback else { return }
            if state == 1 && !client.playback.isPlaying {
                client.play(at: time)
            } else if state == 2 && client.playback.isPlaying {
                client.pause(at: time)
            }
        }
        coordinator.onError = { code in
            if code == 101 || code == 150 {
                embedError = "The video owner disabled playback outside YouTube."
            } else if code == 100 {
                embedError = "This YouTube video is private or unavailable."
            } else {
                embedError = "Could not load YouTube player."
            }
        }
    }

    private func reconcilePlayer(with playback: PlaybackState) {
        guard playerReady, let videoId = playback.videoId else { return }
        let nowMs = Date().timeIntervalSince1970 * 1000.0 + client.clockOffsetMs
        let expected = SyncMath.computeEffectiveTime(playback: playback, serverNowMs: nowMs)
        coordinator.suppressEventsUntil = Date().addingTimeInterval(0.9)

        if coordinator.loadedVideoId != videoId {
            coordinator.loadVideo(id: videoId, startSeconds: expected, autoplay: playback.isPlaying)
            coordinator.setRate(playback.playbackRate)
            lastKnownYTTime = expected
            return
        }

        coordinator.setRate(playback.playbackRate)
        if SyncMath.shouldCorrectDrift(localTimeSec: lastKnownYTTime, targetTimeSec: expected, thresholdSec: 1.8) {
            coordinator.seek(to: expected)
            lastKnownYTTime = expected
        }
        if playback.isPlaying && lastPlayerState != 1 && lastPlayerState != 3 {
            coordinator.play()
        } else if !playback.isPlaying && lastPlayerState == 1 {
            coordinator.pause()
        }
    }

    private func togglePlay() {
        guard client.canControlPlayback, client.playback.videoId != nil else { return }
        let nowMs = Date().timeIntervalSince1970 * 1000.0 + client.clockOffsetMs
        let current = SyncMath.computeEffectiveTime(playback: client.playback, serverNowMs: nowMs)
        coordinator.suppressEventsUntil = Date().addingTimeInterval(0.7)
        if client.playback.isPlaying {
            coordinator.pause()
            client.pause(at: current)
        } else {
            coordinator.play()
            client.play(at: current)
        }
    }

    private func toggleMute() {
        isMuted.toggle()
        coordinator.setMuted(isMuted, volume: volume)
    }
}
