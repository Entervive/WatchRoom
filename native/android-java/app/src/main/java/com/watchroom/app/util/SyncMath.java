package com.watchroom.app.util;

import com.watchroom.app.model.RoomModels;

import java.util.Locale;

public final class SyncMath {
    private SyncMath() {}

    public static double computeEffectiveTime(RoomModels.PlaybackState playback, double serverNowMs) {
        if (playback == null || playback.videoId == null || playback.videoId.isEmpty()) {
            return 0;
        }
        double effective = playback.currentTime;
        if (playback.isPlaying) {
            double elapsedSec = Math.max(0.0, (serverNowMs - playback.lastUpdatedAt) / 1000.0);
            effective = playback.currentTime + elapsedSec * playback.playbackRate;
        }
        if (playback.duration > 0) {
            return Math.min(Math.max(0.0, effective), playback.duration);
        }
        return Math.max(0.0, effective);
    }

    public static boolean shouldCorrectDrift(double localTimeSec, double targetTimeSec, double thresholdSec) {
        if (!Double.isFinite(localTimeSec) || !Double.isFinite(targetTimeSec)) {
            return false;
        }
        return Math.abs(localTimeSec - targetTimeSec) > thresholdSec;
    }

    public static long estimateClockOffset(long clientSendMs, long serverNowMs, long clientReceiveMs) {
        double midpoint = (clientSendMs + clientReceiveMs) / 2.0;
        return Math.round(serverNowMs - midpoint);
    }

    public static String formatTimestamp(double totalSeconds) {
        if (!Double.isFinite(totalSeconds) || totalSeconds < 0) {
            return "0:00";
        }
        long rounded = (long) Math.floor(totalSeconds);
        long hours = rounded / 3600;
        long minutes = (rounded % 3600) / 60;
        long seconds = rounded % 60;
        if (hours > 0) {
            return String.format(Locale.US, "%d:%02d:%02d", hours, minutes, seconds);
        }
        return String.format(Locale.US, "%d:%02d", minutes, seconds);
    }
}
