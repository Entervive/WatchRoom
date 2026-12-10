import Foundation

public enum SyncMath {
    public static func computeEffectiveTime(playback: PlaybackState, serverNowMs: Double) -> Double {
        guard playback.videoId != nil else { return 0 }

        var effective = playback.currentTime
        if playback.isPlaying {
            let elapsedSec = max(0, (serverNowMs - playback.lastUpdatedAt) / 1000.0)
            effective = playback.currentTime + elapsedSec * playback.playbackRate
        }

        if playback.duration > 0 {
            return min(max(0, effective), playback.duration)
        }
        return max(0, effective)
    }

    public static func shouldCorrectDrift(
        localTimeSec: Double,
        targetTimeSec: Double,
        thresholdSec: Double = 1.8
    ) -> Bool {
        guard localTimeSec.isFinite, targetTimeSec.isFinite else { return false }
        return abs(localTimeSec - targetTimeSec) > thresholdSec
    }

    public static func estimateClockOffset(
        clientSendMs: Double,
        serverNowMs: Double,
        clientReceiveMs: Double
    ) -> Double {
        let midpoint = (clientSendMs + clientReceiveMs) / 2.0
        return (serverNowMs - midpoint).rounded()
    }

    public static func formatTimestamp(_ totalSeconds: Double) -> String {
        guard totalSeconds.isFinite, totalSeconds >= 0 else { return "0:00" }
        let rounded = Int(floor(totalSeconds))
        let hours = rounded / 3600
        let minutes = (rounded % 3600) / 60
        let seconds = rounded % 60
        if hours > 0 {
            return String(format: "%d:%02d:%02d", hours, minutes, seconds)
        }
        return String(format: "%d:%02d", minutes, seconds)
    }
}
