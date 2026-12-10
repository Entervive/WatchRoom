import Foundation

public enum WatchRoomDefaults {
    public static let defaultServerURL = "https://ais-pre-shdcheimyb32nkimksrpj7-946489157756.europe-west2.run.app"
    public static let defaultRoomID = "main-lounge"
}

public enum ConnectionState: Equatable, Sendable {
    case connecting
    case connected
    case reconnecting

    public var label: String {
        switch self {
        case .connecting:
            return "Connecting..."
        case .connected:
            return "Live sync active"
        case .reconnecting:
            return "Reconnecting..."
        }
    }
}

public struct PlaybackState: Codable, Equatable, Sendable {
    public var videoId: String?
    public var title: String
    public var author: String
    public var duration: Double
    public var isPlaying: Bool
    public var currentTime: Double
    public var lastUpdatedAt: Double
    public var playbackRate: Double

    public init(
        videoId: String? = nil,
        title: String = "Ready to watch together",
        author: String = "",
        duration: Double = 0,
        isPlaying: Bool = false,
        currentTime: Double = 0,
        lastUpdatedAt: Double = Date().timeIntervalSince1970 * 1000,
        playbackRate: Double = 1.0
    ) {
        self.videoId = videoId
        self.title = title
        self.author = author
        self.duration = duration
        self.isPlaying = isPlaying
        self.currentTime = currentTime
        self.lastUpdatedAt = lastUpdatedAt
        self.playbackRate = playbackRate
    }
}

public struct QueueItem: Codable, Identifiable, Equatable, Sendable {
    public let id: String
    public let videoId: String
    public let title: String
    public let author: String
    public let thumbnailUrl: String
    public let duration: Double
    public let addedBy: String
    public let addedAt: Double
}

public struct Participant: Codable, Identifiable, Equatable, Sendable {
    public let id: String
    public let name: String
    public let color: String
    public let isHost: Bool
    public let joinedAt: Double
}

public struct ChatMessage: Codable, Identifiable, Equatable, Sendable {
    public enum Kind: String, Codable, Sendable {
        case chat
        case system
    }

    public let id: String
    public let senderId: String
    public let senderName: String
    public let senderColor: String
    public let text: String
    public let timestamp: Double
    public let kind: Kind
}

public struct ReactionBurst: Codable, Identifiable, Equatable, Sendable {
    public let id: String
    public let emoji: String
    public let senderName: String
    public let xPercent: Double
    public let createdAt: Double
}

public struct RoomState: Codable, Equatable, Sendable {
    public let roomId: String
    public let hostId: String?
    public let hostLock: Bool
    public let playback: PlaybackState
    public let queue: [QueueItem]
    public let participants: [Participant]
    public let messages: [ChatMessage]
}

public struct YouTubeSearchResult: Codable, Identifiable, Equatable, Sendable {
    public var id: String { videoId }
    public let videoId: String
    public let title: String
    public let author: String
    public let duration: Double
    public let durationText: String
    public let viewCountText: String
}

public struct YouTubeSearchResponse: Codable, Sendable {
    public let query: String?
    public let results: [YouTubeSearchResult]?
    public let error: String?
}

public struct VideoInfoResponse: Codable, Sendable {
    public let videoId: String
    public let title: String
    public let author: String
    public let duration: Double?
    public let thumbnailUrl: String?
}

public struct ServerHealthResponse: Codable, Sendable {
    public let ok: Bool
    public let service: String?
    public let timestamp: Double?
}

public struct ServerEnvelope: Decodable {
    public let type: String
    public let state: RoomState?
    public let serverNow: Double?
    public let youId: String?
    public let clientSendMs: Double?
    public let playback: PlaybackState?
    public let queue: [QueueItem]?
    public let participants: [Participant]?
    public let hostId: String?
    public let hostLock: Bool?
    public let message: AnyCodableMessage?
    public let reaction: ReactionBurst?
}

public enum AnyCodableMessage: Decodable {
    case chat(ChatMessage)
    case notice(String)

    public init(from decoder: Decoder) throws {
        let single = try decoder.singleValueContainer()
        if let notice = try? single.decode(String.self) {
            self = .notice(notice)
            return
        }
        let chat = try single.decode(ChatMessage.self)
        self = .chat(chat)
    }
}
