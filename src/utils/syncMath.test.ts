import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeEffectiveTime,
  estimateClockOffset,
  formatTimestamp,
  shouldCorrectDrift,
} from './syncMath';
import type { PlaybackState } from '../shared/types';

test('computeEffectiveTime advances when playing and freezes when paused', () => {
  const basePlayback: PlaybackState = {
    videoId: 'aqz-KE-bpKQ',
    title: 'Big Buck Bunny',
    author: 'Blender Foundation',
    duration: 600,
    isPlaying: true,
    currentTime: 30,
    lastUpdatedAt: 100_000,
    playbackRate: 1,
  };

  assert.equal(computeEffectiveTime(basePlayback, 105_000), 35);
  assert.equal(
    computeEffectiveTime({ ...basePlayback, playbackRate: 1.5 }, 110_000),
    45,
  );
  assert.equal(
    computeEffectiveTime({ ...basePlayback, isPlaying: false }, 120_000),
    30,
  );
  assert.equal(computeEffectiveTime(basePlayback, 900_000), 600);
});

test('shouldCorrectDrift only triggers above drift threshold', () => {
  assert.equal(shouldCorrectDrift(10.2, 11.0, 1.5), false);
  assert.equal(shouldCorrectDrift(10.0, 12.2, 1.5), true);
  assert.equal(shouldCorrectDrift(15.0, 12.0, 1.5), true);
});

test('estimateClockOffset calculates NTP midpoint offset', () => {
  assert.equal(estimateClockOffset(1000, 1550, 1100), 500);
});

test('formatTimestamp formats mm:ss and hh:mm:ss cleanly', () => {
  assert.equal(formatTimestamp(0), '0:00');
  assert.equal(formatTimestamp(65), '1:05');
  assert.equal(formatTimestamp(3665), '1:01:05');
});
