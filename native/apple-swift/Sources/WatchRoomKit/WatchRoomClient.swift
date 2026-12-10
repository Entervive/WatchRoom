import Foundation
import Combine

@MainActor
public final class WatchRoomClient: ObservableObject {
    @Published public private(set) var connectionState: ConnectionState = .connecting
    @Published public private(set) var serverURL: String
    @Published public private(set) var roomId: String
    @Published public private(set) var youId: String
    @Published public private(set) var displayName: String
    @Published public private(set) var hostId: String?
    @Published public private(set) var hostLock: Bool = false
    @Published public private(set) var playback: PlaybackState = PlaybackState()
    @Published public private(set) var queue: [QueueItem] = []
    @Published public private(set) var participants: [Participant] = []
    @Published public private(set) var messages: [ChatMessage] = []
    @Published public private(set) var reactions: [ReactionBurst] = []
    @Published public private(set) var clockOffsetMs: Double = 0
    @Published public private(set) var notice: String?

    public var isHost: Bool {
        hostId != nil && hostId == youId
    }

    public var canControlPlayback: Bool {
        !hostLock || isHost
    }

    public var inviteURLString: String {
        "\(serverURL)/?room=\(roomId)"
    }

    private enum Keys {
        static let serverURL = "watchroom_server_url"
        static let displayName = "watchroom_display_name"
        static let clientID = "watchroom_client_id"
        static let roomID = "watchroom_room_id"
    }

    private let defaults: UserDefaults
    private let session: URLSession
    private var webSocketTask: URLSessionWebSocketTask?
    private var pingTimer: Timer?
    private var reconnectTask: Task<Void, Never>?
    private var reconnectAttempt: Int = 0
    private var isDisposed: Bool = false

    public init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 10
        self.session = URLSession(configuration: config)

        let storedServer = defaults.string(forKey: Keys.serverURL)
            .flatMap { YouTubeUtils.normalizeServerURL($0) } ?? WatchRoomDefaults.defaultServerURL
        self.serverURL = storedServer

        let storedRoom = defaults.string(forKey: Keys.roomID)
            .map { YouTubeUtils.sanitizeRoomID($0) } ?? WatchRoomDefaults.defaultRoomID
        self.roomId = storedRoom

        if let existingId = defaults.string(forKey: Keys.clientID), !existingId.isEmpty {
            self.youId = existingId
        } else {
            let generated = "a-\(UUID().uuidString.prefix(8).lowercased())"
            defaults.set(generated, forKey: Keys.clientID)
            self.youId = generated
        }

        if let savedName = defaults.string(forKey: Keys.displayName), !savedName.trimmingCharacters(in: .whitespaces).isEmpty {
            self.displayName = String(savedName.trimmingCharacters(in: .whitespaces).prefix(28))
        } else {
            let fallback = "Viewer \(Int.random(in: 100...999))"
            defaults.set(fallback, forKey: Keys.displayName)
            self.displayName = fallback
        }
    }

    public func connect() {
        isDisposed = false
        reconnectTask?.cancel()
        openSocket()
    }

    public func disconnect() {
        isDisposed = true
        reconnectTask?.cancel()
        pingTimer?.invalidate()
        pingTimer = nil
        webSocketTask?.cancel(with: .normalClosure, reason: nil)
        webSocketTask = nil
    }

    public func updateServerURL(_ rawURL: String) -> Bool {
        guard let normalized = YouTubeUtils.normalizeServerURL(rawURL) else {
            return false
        }
        serverURL = normalized
        defaults.set(normalized, forKey: Keys.serverURL)
        reconnectNow()
        return true
    }

    public func resetServerURLToDefault() {
        serverURL = WatchRoomDefaults.defaultServerURL
        defaults.set(WatchRoomDefaults.defaultServerURL, forKey: Keys.serverURL)
        reconnectNow()
    }

    public func reconnectNow() {
        reconnectAttempt = 0
        reconnectTask?.cancel()
        pingTimer?.invalidate()
        pingTimer = nil
        webSocketTask?.cancel(with: .normalClosure, reason: nil)
        webSocketTask = nil
        openSocket()
    }

    public func testServerHealth(url rawURL: String) async -> Result<Int, Error> {
        guard let normalized = YouTubeUtils.normalizeServerURL(rawURL),
              let healthURL = URL(string: "\(normalized)/api/health") else {
            return .failure(NSError(domain: "WatchRoom", code: 400, userInfo: [
                NSLocalizedDescriptionKey: "Enter a valid http:// or https:// server URL."
            ]))
        }

        var request = URLRequest(url: healthURL)
        request.timeoutInterval = 5
        let start = Date()
        do {
            let (data, response) = try await session.data(for: request)
            let latencyMs = Int(Date().timeIntervalSince(start) * 1000)
            guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
                return .failure(NSError(domain: "WatchRoom", code: 502, userInfo: [
                    NSLocalizedDescriptionKey: "Server returned an unexpected status code."
                ]))
            }
            let decoded = try JSONDecoder().decode(ServerHealthResponse.self, from: data)
            guard decoded.ok else {
                return .failure(NSError(domain: "WatchRoom", code: 502, userInfo: [
                    NSLocalizedDescriptionKey: "Health check reported not ready."
                ]))
            }
            return .success(latencyMs)
        } catch {
            return .failure(error)
        }
    }

    public func searchYouTube(query: String) async throws -> [YouTubeSearchResult] {
        let encoded = query.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? query
        guard let url = URL(string: "\(serverURL)/api/youtube-search?q=\(encoded)") else {
            return []
        }
        let (data, response) = try await session.data(from: url)
        let payload = try JSONDecoder().decode(YouTubeSearchResponse.self, from: data)
        if let http = response as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
            throw NSError(domain: "WatchRoom", code: http.statusCode, userInfo: [
                NSLocalizedDescriptionKey: payload.error ?? "YouTube search failed."
            ])
        }
        return payload.results ?? []
    }

    public func fetchVideoInfo(videoId: String) async -> VideoInfoResponse {
        let fallback = VideoInfoResponse(
            videoId: videoId,
            title: "YouTube Video (\(videoId))",
            author: "YouTube",
            duration: 0,
            thumbnailUrl: YouTubeUtils.thumbnailURL(for: videoId)?.absoluteString
        )
        guard let url = URL(string: "\(serverURL)/api/video-info?videoId=\(videoId)") else {
            return fallback
        }
        do {
            let (data, response) = try await session.data(from: url)
            guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
                return fallback
            }
            return try JSONDecoder().decode(VideoInfoResponse.self, from: data)
        } catch {
            return fallback
        }
    }

    // MARK: - Room & Playback Actions

    public func switchRoom(_ nextRoomInput: String) {
        let normalized = YouTubeUtils.sanitizeRoomID(nextRoomInput)
        roomId = normalized
        defaults.set(normalized, forKey: Keys.roomID)
        sendJSON([
            "type": "room:join",
            "roomId": normalized,
            "name": displayName,
            "clientId": youId,
            "clientSendMs": nowMs()
        ])
    }

    public func renameSelf(_ nextName: String) {
        let cleaned = nextName
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
        let limited = String(cleaned.prefix(28))
        guard !limited.isEmpty else { return }
        displayName = limited
        defaults.set(limited, forKey: Keys.displayName)
        sendJSON(["type": "participant:rename", "name": limited])
    }

    public func toggleHostLock(_ locked: Bool) {
        sendJSON(["type": "host:toggleLock", "hostLock": locked])
    }

    public func transferHost(to targetId: String) {
        sendJSON(["type": "host:transfer", "targetId": targetId])
    }

    public func play(at seconds: Double) {
        sendJSON(["type": "playback:play", "currentTime": seconds])
    }

    public func pause(at seconds: Double) {
        sendJSON(["type": "playback:pause", "currentTime": seconds])
    }

    public func seek(to seconds: Double) {
        sendJSON(["type": "playback:seek", "currentTime": seconds])
    }

    public func setPlaybackRate(_ rate: Double, currentTime: Double) {
        sendJSON([
            "type": "playback:rate",
            "playbackRate": rate,
            "currentTime": currentTime
        ])
    }

    public func reportDuration(_ duration: Double) {
        sendJSON(["type": "playback:duration", "duration": duration])
    }

    public func addToQueue(
        videoId: String,
        title: String,
        author: String,
        duration: Double = 0,
        playNow: Bool = false
    ) {
        sendJSON([
            "type": "queue:add",
            "videoId": videoId,
            "title": title,
            "author": author,
            "duration": duration,
            "playNow": playNow
        ])
    }

    public func removeFromQueue(itemId: String) {
        sendJSON(["type": "queue:remove", "itemId": itemId])
    }

    public func playQueueItem(itemId: String) {
        sendJSON(["type": "queue:playItem", "itemId": itemId])
    }

    public func playNext() {
        sendJSON(["type": "queue:next"])
    }

    public func clearQueue() {
        sendJSON(["type": "queue:clear"])
    }

    public func sendChat(_ text: String) {
        let cleaned = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleaned.isEmpty else { return }
        sendJSON(["type": "chat:send", "text": cleaned])
    }

    public func sendReaction(_ emoji: String) {
        sendJSON(["type": "reaction:send", "emoji": emoji])
    }

    public func requestResync() {
        sendJSON(["type": "sync:ping", "clientSendMs": nowMs()])
    }

    public func clearNotice() {
        notice = nil
    }

    // MARK: - WebSocket Internals

    private func openSocket() {
        guard !isDisposed, let wsURL = YouTubeUtils.webSocketURL(fromBase: serverURL) else {
            connectionState = .reconnecting
            return
        }

        connectionState = reconnectAttempt == 0 ? .connecting : .reconnecting
        let task = session.webSocketTask(with: wsURL)
        self.webSocketTask = task
        task.resume()

        sendJSON([
            "type": "room:join",
            "roomId": roomId,
            "name": displayName,
            "clientId": youId,
            "clientSendMs": nowMs()
        ])

        startPingTimer()
        listen(on: task)
    }

    private func startPingTimer() {
        pingTimer?.invalidate()
        pingTimer = Timer.scheduledTimer(withTimeInterval: 15.0, repeats: true) { [weak self] _ in
            Task { @MainActor in
                self?.requestResync()
            }
        }
    }

    private func listen(on task: URLSessionWebSocketTask) {
        task.receive { [weak self] result in
            Task { @MainActor in
                guard let self, !self.isDisposed, self.webSocketTask === task else { return }
                switch result {
                case .success(let message):
                    self.reconnectAttempt = 0
                    self.connectionState = .connected
                    if case .string(let text) = message {
                        self.handleIncomingText(text)
                    } else if case .data(let data) = message, let text = String(data: data, encoding: .utf8) {
                        self.handleIncomingText(text)
                    }
                    self.listen(on: task)

                case .failure:
                    self.handleDisconnect()
                }
            }
        }
    }

    private func handleDisconnect() {
        pingTimer?.invalidate()
        pingTimer = nil
        webSocketTask = nil
        guard !isDisposed else { return }
        connectionState = .reconnecting
        let delaySeconds = min(pow(2.0, Double(reconnectAttempt)), 8.0)
        reconnectAttempt += 1
        reconnectTask?.cancel()
        reconnectTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(delaySeconds * 1_000_000_000))
            await MainActor.run {
                self?.openSocket()
            }
        }
    }

    private func handleIncomingText(_ text: String) {
        guard let data = text.data(using: .utf8),
              let envelope = try? JSONDecoder().decode(ServerEnvelope.self, from: data) else {
            return
        }

        let recvMs = nowMs()

        switch envelope.type {
        case "room:state":
            if let state = envelope.state {
                if let sendMs = envelope.clientSendMs, let serverNow = envelope.serverNow {
                    clockOffsetMs = SyncMath.estimateClockOffset(
                        clientSendMs: sendMs,
                        serverNowMs: serverNow,
                        clientReceiveMs: recvMs
                    )
                }
                if let assignedId = envelope.youId {
                    youId = assignedId
                    defaults.set(assignedId, forKey: Keys.clientID)
                }
                hostId = state.hostId
                hostLock = state.hostLock
                playback = state.playback
                queue = state.queue
                participants = state.participants
                messages = state.messages
            }

        case "playback:updated":
            if let nextPlayback = envelope.playback {
                playback = nextPlayback
            }

        case "queue:updated":
            if let nextQueue = envelope.queue {
                queue = nextQueue
            }

        case "participants:updated":
            if let nextParticipants = envelope.participants {
                participants = nextParticipants
            }
            hostId = envelope.hostId
            hostLock = envelope.hostLock ?? false

        case "chat:message":
            if case .chat(let msg) = envelope.message,
               !messages.contains(where: { $0.id == msg.id }) {
                messages = Array((messages + [msg]).suffix(80))
            }

        case "reaction:burst":
            if let burst = envelope.reaction {
                reactions = Array(reactions.suffix(14)) + [burst]
                Task { [weak self] in
                    try? await Task.sleep(nanoseconds: 2_500_000_000)
                    await MainActor.run {
                        self?.reactions.removeAll { $0.id == burst.id }
                    }
                }
            }

        case "sync:pong":
            if let sendMs = envelope.clientSendMs, let serverNow = envelope.serverNow {
                clockOffsetMs = SyncMath.estimateClockOffset(
                    clientSendMs: sendMs,
                    serverNowMs: serverNow,
                    clientReceiveMs: recvMs
                )
            }
            if let nextPlayback = envelope.playback {
                playback = nextPlayback
            }

        case "error:notice":
            if case .notice(let msg) = envelope.message {
                showNotice(msg)
            }

        default:
            break
        }
    }

    private func showNotice(_ text: String) {
        notice = text
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: 4_000_000_000)
            await MainActor.run {
                if self?.notice == text {
                    self?.notice = nil
                }
            }
        }
    }

    private func sendJSON(_ dictionary: [String: Any]) {
        guard let webSocketTask,
              let data = try? JSONSerialization.data(withJSONObject: dictionary),
              let string = String(data: data, encoding: .utf8) else {
            return
        }
        webSocketTask.send(.string(string)) { _ in }
    }

    private func nowMs() -> Double {
        Date().timeIntervalSince1970 * 1000.0
    }
}
