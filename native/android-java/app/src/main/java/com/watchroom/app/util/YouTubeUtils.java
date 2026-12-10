package com.watchroom.app.util;

import java.net.URI;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

public final class YouTubeUtils {
    private static final Pattern YOUTUBE_ID_PATTERN = Pattern.compile("^[a-zA-Z0-9_-]{11}$");
    private static final Set<String> ALLOWED_HOSTS = new HashSet<>(Arrays.asList(
            "youtube.com",
            "www.youtube.com",
            "m.youtube.com",
            "music.youtube.com",
            "youtu.be",
            "www.youtu.be",
            "youtube-nocookie.com",
            "www.youtube-nocookie.com"
    ));

    private YouTubeUtils() {}

    public static boolean isValidYouTubeId(String value) {
        return value != null && YOUTUBE_ID_PATTERN.matcher(value).matches();
    }

    public static String extractYouTubeVideoId(String rawInput) {
        if (rawInput == null) {
            return null;
        }
        String trimmed = rawInput.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        if (isValidYouTubeId(trimmed)) {
            return trimmed;
        }

        String withProtocol;
        if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
            withProtocol = trimmed;
        } else if (trimmed.contains("youtube.com") || trimmed.contains("youtu.be")) {
            withProtocol = "https://" + trimmed;
        } else {
            return null;
        }

        try {
            URI uri = URI.create(withProtocol);
            String scheme = uri.getScheme();
            if (scheme == null || (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme))) {
                return null;
            }
            String host = uri.getHost();
            if (host == null) {
                return null;
            }
            host = host.toLowerCase(Locale.US);
            if (!ALLOWED_HOSTS.contains(host)) {
                return null;
            }

            String path = uri.getPath() == null ? "" : uri.getPath();
            String[] segments = Arrays.stream(path.split("/"))
                    .filter(s -> !s.isEmpty())
                    .toArray(String[]::new);

            if ("youtu.be".equals(host) || "www.youtu.be".equals(host)) {
                if (segments.length >= 1 && isValidYouTubeId(segments[0])) {
                    return segments[0];
                }
                return null;
            }

            String query = uri.getRawQuery();
            if (query != null) {
                for (String pair : query.split("&")) {
                    int eq = pair.indexOf('=');
                    if (eq > 0 && "v".equals(pair.substring(0, eq))) {
                        String candidate = pair.substring(eq + 1);
                        if (isValidYouTubeId(candidate)) {
                            return candidate;
                        }
                    }
                }
            }

            if (segments.length >= 2 && ("embed".equals(segments[0])
                    || "shorts".equals(segments[0])
                    || "live".equals(segments[0])
                    || "v".equals(segments[0]))) {
                return isValidYouTubeId(segments[1]) ? segments[1] : null;
            }
        } catch (IllegalArgumentException ignored) {
            return null;
        }
        return null;
    }

    public static String getThumbnailUrl(String videoId) {
        if (!isValidYouTubeId(videoId)) {
            return "";
        }
        return "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg";
    }

    public static String sanitizeRoomId(String rawRoom) {
        if (rawRoom == null) {
            return "main-lounge";
        }
        String normalized = rawRoom.trim()
                .toLowerCase(Locale.US)
                .replaceAll("[^a-z0-9-]+", "-")
                .replaceAll("^-+|-+$", "");
        if (normalized.length() > 32) {
            normalized = normalized.substring(0, 32).replaceAll("-+$", "");
        }
        return normalized.length() >= 2 ? normalized : "main-lounge";
    }

    public static String normalizeServerUrl(String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        String candidate = trimmed.contains("://") ? trimmed : "https://" + trimmed;
        try {
            URI uri = URI.create(candidate);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme == null || host == null || host.isEmpty()) {
                return null;
            }
            if (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme)) {
                return null;
            }
            int port = uri.getPort();
            String path = uri.getPath() == null ? "" : uri.getPath().replaceAll("/+$", "");
            StringBuilder out = new StringBuilder();
            out.append(scheme.toLowerCase(Locale.US)).append("://").append(host.toLowerCase(Locale.US));
            if (port != -1) {
                out.append(":").append(port);
            }
            out.append(path);
            return out.toString();
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }

    public static String toWebSocketUrl(String baseServerUrl) {
        String normalized = normalizeServerUrl(baseServerUrl);
        if (normalized == null) {
            return null;
        }
        if (normalized.startsWith("https://")) {
            return "wss://" + normalized.substring("https://".length()) + "/ws";
        }
        if (normalized.startsWith("http://")) {
            return "ws://" + normalized.substring("http://".length()) + "/ws";
        }
        return null;
    }
}
