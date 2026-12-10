package com.watchroom.app;

import com.watchroom.app.model.RoomModels;
import com.watchroom.app.util.SyncMath;
import com.watchroom.app.util.YouTubeUtils;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

public class WatchRoomCoreTest {
    @Test
    public void extractsYouTubeIdsAndSanitizesRoom() {
        assertEquals("dQw4w9WgXcQ", YouTubeUtils.extractYouTubeVideoId("dQw4w9WgXcQ"));
        assertEquals("aqz-KE-bpKQ", YouTubeUtils.extractYouTubeVideoId("https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=12"));
        assertEquals("M7lc1UVf-VE", YouTubeUtils.extractYouTubeVideoId("https://youtu.be/M7lc1UVf-VE"));
        assertEquals("dQw4w9WgXcQ", YouTubeUtils.extractYouTubeVideoId("https://youtube.com/shorts/dQw4w9WgXcQ"));
        assertNull(YouTubeUtils.extractYouTubeVideoId("https://example.com/watch?v=dQw4w9WgXcQ"));

        assertEquals("movie-night", YouTubeUtils.sanitizeRoomId(" Movie Night !! "));
        assertEquals("main-lounge", YouTubeUtils.sanitizeRoomId("a"));
    }

    @Test
    public void normalizesServerUrlAndWebSocketUrl() {
        assertEquals("https://watchroom.app", YouTubeUtils.normalizeServerUrl("https://watchroom.app/"));
        assertEquals("http://10.0.2.2:3000", YouTubeUtils.normalizeServerUrl("http://10.0.2.2:3000/"));
        assertEquals("wss://watchroom.app/ws", YouTubeUtils.toWebSocketUrl("https://watchroom.app/"));
        assertEquals("ws://10.0.2.2:3000/ws", YouTubeUtils.toWebSocketUrl("http://10.0.2.2:3000"));
        assertNull(YouTubeUtils.normalizeServerUrl("   "));
    }

    @Test
    public void computesSyncOffsetAndDrift() {
        assertEquals(500L, SyncMath.estimateClockOffset(1000L, 1550L, 1100L));

        RoomModels.PlaybackState p = new RoomModels.PlaybackState();
        p.videoId = "dQw4w9WgXcQ";
        p.isPlaying = true;
        p.currentTime = 10;
        p.lastUpdatedAt = 5_000;
        p.playbackRate = 1.5;
        p.duration = 200;

        assertEquals(16.0, SyncMath.computeEffectiveTime(p, 9_000), 0.001);
        assertTrue(SyncMath.shouldCorrectDrift(10.0, 13.0, 1.8));
        assertFalse(SyncMath.shouldCorrectDrift(10.0, 11.2, 1.8));
        assertEquals("1:02:03", SyncMath.formatTimestamp(3723));
    }
}
