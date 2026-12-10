import type { PlaybackState } from '../shared/types.ts';

export function computeEffectiveTime(playback: PlaybackState, serverNowMs: number): number {
  if (!playback.videoId) {
    return 0;
  }

  let effective = playback.currentTime;
  if (playback.isPlaying) {
    const elapsedSec = Math.max(0, (serverNowMs - playback.lastUpdatedAt) / 1000);
    effective = playback.currentTime + elapsedSec * playback.playbackRate;
  }

  if (playback.duration > 0) {
    return Math.min(Math.max(0, effective), playback.duration);
  }
  return Math.max(0, effective);
}

export function shouldCorrectDrift(
  localTimeSec: number,
  targetTimeSec: number,
  thresholdSec = 1.5,
): boolean {
  if (!Number.isFinite(localTimeSec) || !Number.isFinite(targetTimeSec)) {
    return false;
  }
  return Math.abs(localTimeSec - targetTimeSec) > thresholdSec;
}

export function estimateClockOffset(
  clientSendMs: number,
  serverNowMs: number,
  clientReceiveMs: number,
): number {
  const midpoint = (clientSendMs + clientReceiveMs) / 2;
  return Math.round(serverNowMs - midpoint);
}

export function formatTimestamp(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) {
    return '0:00';
  }
  const rounded = Math.floor(totalSeconds);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const seconds = rounded % 60;

  const pad = (n: number) => n.toString().padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${minutes}:${pad(seconds)}`;
}
