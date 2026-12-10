import XCTest
@testable import WatchRoomKit

final class WatchRoomKitTests: XCTestCase {
    func testExtractsYouTubeVideoIDsFromCommonFormats() {
        XCTAssertEqual(YouTubeUtils.extractYouTubeVideoID("dQw4w9WgXcQ"), "dQw4w9WgXcQ")
        XCTAssertEqual(YouTubeUtils.extractYouTubeVideoID("https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=15"), "aqz-KE-bpKQ")
        XCTAssertEqual(YouTubeUtils.extractYouTubeVideoID("https://youtu.be/M7lc1UVf-VE"), "M7lc1UVf-VE")
        XCTAssertEqual(YouTubeUtils.extractYouTubeVideoID("https://youtube.com/shorts/dQw4w9WgXcQ"), "dQw4w9WgXcQ")
        XCTAssertNil(YouTubeUtils.extractYouTubeVideoID("https://vimeo.com/12345"))
    }

    func testSanitizesRoomSlugs() {
        XCTAssertEqual(YouTubeUtils.sanitizeRoomID(" Movie Night !! "), "movie-night")
        XCTAssertEqual(YouTubeUtils.sanitizeRoomID("a"), "main-lounge")
        XCTAssertEqual(YouTubeUtils.sanitizeRoomID("lofi_lounge_01"), "lofi-lounge-01")
    }

    func testNormalizesServerURL() {
        XCTAssertEqual(YouTubeUtils.normalizeServerURL("https://watchroom.example.com/"), "https://watchroom.example.com")
        XCTAssertEqual(YouTubeUtils.normalizeServerURL("http://localhost:3000/room"), "http://localhost:3000/room")
        XCTAssertEqual(YouTubeUtils.normalizeServerURL("watchroom.example.com"), "https://watchroom.example.com")
        XCTAssertNil(YouTubeUtils.normalizeServerURL("   "))
        XCTAssertEqual(
            YouTubeUtils.webSocketURL(fromBase: "https://watchroom.example.com")?.absoluteString,
            "wss://watchroom.example.com/ws"
        )
    }

    func testSyncMathCalculatesOffsetAndEffectivePlaybackTime() {
        let offset = SyncMath.estimateClockOffset(clientSendMs: 1000, serverNowMs: 1550, clientReceiveMs: 1100)
        XCTAssertEqual(offset, 500)

        let playback = PlaybackState(
            videoId: "dQw4w9WgXcQ",
            title: "Test",
            author: "Tester",
            duration: 120,
            isPlaying: true,
            currentTime: 20,
            lastUpdatedAt: 10_000,
            playbackRate: 1.5
        )
        let effective = SyncMath.computeEffectiveTime(playback: playback, serverNowMs: 14_000)
        XCTAssertEqual(effective, 26.0, accuracy: 0.001)
        XCTAssertTrue(SyncMath.shouldCorrectDrift(localTimeSec: 20, targetTimeSec: 23, thresholdSec: 1.8))
        XCTAssertFalse(SyncMath.shouldCorrectDrift(localTimeSec: 20, targetTimeSec: 21, thresholdSec: 1.8))
        XCTAssertEqual(SyncMath.formatTimestamp(3723), "1:02:03")
    }
}
