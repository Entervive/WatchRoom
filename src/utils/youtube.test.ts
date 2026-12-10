import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractYouTubeVideoId,
  getYouTubeThumbnailUrl,
  isValidYouTubeId,
  sanitizeRoomId,
} from './youtube';

test('extractYouTubeVideoId parses standard watch, short, embed, and raw IDs', () => {
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/watch?v=aqz-KE-bpKQ'),
    'aqz-KE-bpKQ',
  );
  assert.equal(
    extractYouTubeVideoId('https://youtu.be/eRsGyueVLvQ?t=42'),
    'eRsGyueVLvQ',
  );
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/shorts/jfKfPfyJRdk'),
    'jfKfPfyJRdk',
  );
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/embed/R6MlUcmOul8'),
    'R6MlUcmOul8',
  );
  assert.equal(extractYouTubeVideoId('aqz-KE-bpKQ'), 'aqz-KE-bpKQ');
});

test('extractYouTubeVideoId rejects non-YouTube URLs and dangerous schemes', () => {
  assert.equal(extractYouTubeVideoId('javascript:alert(1)'), null);
  assert.equal(extractYouTubeVideoId('https://evil.example.com/watch?v=aqz-KE-bpKQ'), null);
  assert.equal(extractYouTubeVideoId('not-a-valid-id'), null);
  assert.equal(extractYouTubeVideoId(''), null);
});

test('getYouTubeThumbnailUrl validates IDs strictly', () => {
  assert.equal(
    getYouTubeThumbnailUrl('aqz-KE-bpKQ'),
    'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg',
  );
  assert.equal(getYouTubeThumbnailUrl('bad'), '');
  assert.equal(isValidYouTubeId('aqz-KE-bpKQ'), true);
});

test('sanitizeRoomId normalizes room slugs safely', () => {
  assert.equal(sanitizeRoomId('  Movie Night!!  '), 'movie-night');
  assert.equal(sanitizeRoomId('a'), 'main-lounge');
  assert.equal(sanitizeRoomId('Sync_Room_42'), 'sync-room-42');
});
