import Foundation

public enum YouTubeUtils {
    private static let allowedHosts: Set<String> = [
        "youtube.com",
        "www.youtube.com",
        "m.youtube.com",
        "music.youtube.com",
        "youtu.be",
        "www.youtu.be",
        "youtube-nocookie.com",
        "www.youtube-nocookie.com"
    ]

    public static func isValidYouTubeID(_ value: String) -> Bool {
        guard value.count == 11 else { return false }
        return value.unicodeScalars.allSatisfy { scalar in
            (scalar.value >= 48 && scalar.value <= 57) || // 0-9
            (scalar.value >= 65 && scalar.value <= 90) || // A-Z
            (scalar.value >= 97 && scalar.value <= 122) || // a-z
            scalar == "_" || scalar == "-"
        }
    }

    public static func extractYouTubeVideoID(_ rawInput: String) -> String? {
        let trimmed = rawInput.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }

        if isValidYouTubeID(trimmed) {
            return trimmed
        }

        let withProtocol: String
        if trimmed.hasPrefix("http://") || trimmed.hasPrefix("https://") {
            withProtocol = trimmed
        } else if trimmed.contains("youtube.com") || trimmed.contains("youtu.be") {
            withProtocol = "https://\(trimmed)"
        } else {
            return nil
        }

        guard let components = URLComponents(string: withProtocol),
              let scheme = components.scheme?.lowercased(),
              scheme == "http" || scheme == "https",
              let host = components.host?.lowercased(),
              allowedHosts.contains(host) else {
            return nil
        }

        let pathSegments = components.path
            .split(separator: "/")
            .map(String.init)
            .filter { !$0.isEmpty }

        if host == "youtu.be" || host == "www.youtu.be" {
            if let first = pathSegments.first, isValidYouTubeID(first) {
                return first
            }
            return nil
        }

        if let vParam = components.queryItems?.first(where: { $0.name == "v" })?.value,
           isValidYouTubeID(vParam) {
            return vParam
        }

        if pathSegments.count >= 2,
           ["embed", "shorts", "live", "v"].contains(pathSegments[0]),
           isValidYouTubeID(pathSegments[1]) {
            return pathSegments[1]
        }

        return nil
    }

    public static func thumbnailURL(for videoId: String) -> URL? {
        guard isValidYouTubeID(videoId) else { return nil }
        return URL(string: "https://i.ytimg.com/vi/\(videoId)/hqdefault.jpg")
    }

    public static func sanitizeRoomID(_ rawRoom: String) -> String {
        let lowered = rawRoom
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()

        var collapsed = ""
        var lastWasDash = false
        for scalar in lowered.unicodeScalars {
            let isAllowed = (scalar.value >= 48 && scalar.value <= 57) ||
                (scalar.value >= 97 && scalar.value <= 122)
            if isAllowed {
                collapsed.unicodeScalars.append(scalar)
                lastWasDash = false
            } else if !lastWasDash && !collapsed.isEmpty {
                collapsed.append("-")
                lastWasDash = true
            }
        }

        while collapsed.hasSuffix("-") {
            collapsed.removeLast()
        }

        let capped = String(collapsed.prefix(32))
        return capped.count >= 2 ? capped : WatchRoomDefaults.defaultRoomID
    }

    public static func normalizeServerURL(_ raw: String) -> String? {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        let candidate = trimmed.contains("://") ? trimmed : "https://\(trimmed)"

        guard var components = URLComponents(string: candidate),
              let scheme = components.scheme?.lowercased(),
              scheme == "https" || scheme == "http",
              let host = components.host,
              !host.isEmpty else {
            return nil
        }

        components.query = nil
        components.fragment = nil
        var result = components.string ?? ""
        while result.hasSuffix("/") {
            result.removeLast()
        }
        return result.isEmpty ? nil : result
    }

    public static func webSocketURL(fromBase baseURL: String) -> URL? {
        guard let normalized = normalizeServerURL(baseURL),
              var components = URLComponents(string: normalized) else {
            return nil
        }
        components.scheme = (components.scheme?.lowercased() == "https") ? "wss" : "ws"
        components.path = "/ws"
        components.query = nil
        components.fragment = nil
        return components.url
    }
}
