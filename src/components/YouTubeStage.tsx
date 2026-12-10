import { useEffect, useRef, useState } from 'react';
import {
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PlaybackState, ReactionBurst } from '../shared/types';
import {
  computeEffectiveTime,
  formatTimestamp,
  shouldCorrectDrift,
} from '../utils/syncMath';
import { VideoThumbnail } from './VideoThumbnail';

interface YTPlayerInstance {
  loadVideoById: (args: { videoId: string; startSeconds?: number }) => void;
  cueVideoById: (args: { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setPlaybackRate: (rate: number) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      host?: string;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onError?: (event: { data: number }) => void;
      };
    },
  ) => YTPlayerInstance;
  PlayerState: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const REACTION_EMOJIS = ['🔥', '👏', '😂', '❤️', '😮', '🍿'];
const PLAYBACK_RATES = [0.5, 1, 1.25, 1.5, 2];

interface YouTubeStageProps {
  playback: PlaybackState;
  clockOffsetMs: number;
  canControlPlayback: boolean;
  hostLock: boolean;
  hasQueueNext: boolean;
  theaterMode: boolean;
  reactions: ReactionBurst[];
  onPlayAt: (seconds: number) => void;
  onPauseAt: (seconds: number) => void;
  onSeekTo: (seconds: number) => void;
  onRateChange: (rate: number, currentTime: number) => void;
  onDurationDetected: (duration: number) => void;
  onPlayNext: () => void;
  onToggleTheater: () => void;
  onResync: () => void;
  onSendReaction: (emoji: string) => void;
}

export function YouTubeStage({
  playback,
  clockOffsetMs,
  canControlPlayback,
  hostLock,
  hasQueueNext,
  theaterMode,
  reactions,
  onPlayAt,
  onPauseAt,
  onSeekTo,
  onRateChange,
  onDurationDetected,
  onPlayNext,
  onToggleTheater,
  onResync,
  onSendReaction,
}: YouTubeStageProps) {
  const playerMountRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const loadedVideoIdRef = useRef<string | null>(null);
  const suppressEventsUntilRef = useRef<number>(0);
  const endedHandledForRef = useRef<string | null>(null);

  const [ytApiLoaded, setYtApiLoaded] = useState(() => Boolean(window.YT?.Player));
  const [ytReady, setYtReady] = useState(false);
  const [ytUnavailable, setYtUnavailable] = useState(false);
  const [embedError, setEmbedError] = useState<string | null>(null);
  const [hasStartedInSession, setHasStartedInSession] = useState(false);
  const [displayTime, setDisplayTime] = useState(0);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubValue, setScrubValue] = useState(0);
  const [volume, setVolume] = useState(80);
  const [isMuted, setIsMuted] = useState(false);
  const [needsUnmutePrompt, setNeedsUnmutePrompt] = useState(false);
  const [needsGesturePrompt, setNeedsGesturePrompt] = useState(false);

  const latestPropsRef = useRef({
    playback,
    clockOffsetMs,
    canControlPlayback,
    volume,
    onPlayAt,
    onPauseAt,
    onDurationDetected,
    onPlayNext,
  });
  latestPropsRef.current = {
    playback,
    clockOffsetMs,
    canControlPlayback,
    volume,
    onPlayAt,
    onPauseAt,
    onDurationDetected,
    onPlayNext,
  };

  useEffect(() => {
    if (playback.isPlaying || playback.currentTime > 0) {
      setHasStartedInSession(true);
    }
  }, [playback.isPlaying, playback.currentTime]);

  // Reset per-video errors when switching videos
  useEffect(() => {
    setYtUnavailable(false);
    setEmbedError(null);
    setNeedsGesturePrompt(false);
  }, [playback.videoId]);

  // Preload YouTube IFrame API immediately on mount
  useEffect(() => {
    if (window.YT?.Player) {
      setYtApiLoaded(true);
      return;
    }

    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      setYtApiLoaded(true);
    };

    const existingScript = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        setYtUnavailable(true);
      };
      document.head.appendChild(script);
    }
  }, []);

  // Create YT.Player as soon as API is ready and a videoId exists
  useEffect(() => {
    if (!ytApiLoaded || !playback.videoId || !playerMountRef.current || playerRef.current) {
      return;
    }

    let cancelled = false;
    const initialVideoId = playback.videoId;
    loadedVideoIdRef.current = initialVideoId;

    playerRef.current = new window.YT!.Player(playerMountRef.current, {
      videoId: initialVideoId,
      playerVars: {
        autoplay: playback.isPlaying ? 1 : 0,
        controls: 1,
        enablejsapi: 1,
        modestbranding: 1,
        playsinline: 1,
        rel: 0,
        origin: window.location.origin,
      },
      events: {
        onReady: (event) => {
          if (cancelled) {
            return;
          }
          setYtReady(true);
          setYtUnavailable(false);
          setEmbedError(null);
          event.target.setVolume(latestPropsRef.current.volume);
        },
        onStateChange: (event) => {
          const {
            playback: curPlayback,
            canControlPlayback: canControl,
            onPlayAt: emitPlay,
            onPauseAt: emitPause,
            onDurationDetected: emitDuration,
            onPlayNext: emitNext,
          } = latestPropsRef.current;

          const ytState = window.YT?.PlayerState;
          if (!ytState) {
            return;
          }

          if (event.data === ytState.PLAYING) {
            setNeedsGesturePrompt(false);
          }

          const detectedDuration = event.target.getDuration();
          if (detectedDuration > 0 && curPlayback.duration === 0) {
            emitDuration(detectedDuration);
          }

          if (event.data === ytState.ENDED && curPlayback.videoId) {
            if (canControl && endedHandledForRef.current !== curPlayback.videoId) {
              endedHandledForRef.current = curPlayback.videoId;
              emitNext();
            }
            return;
          }

          if (Date.now() < suppressEventsUntilRef.current) {
            return;
          }

          if (!canControl) {
            return;
          }

          const current = event.target.getCurrentTime();
          if (event.data === ytState.PLAYING && !curPlayback.isPlaying) {
            emitPlay(current);
          } else if (event.data === ytState.PAUSED && curPlayback.isPlaying) {
            emitPause(current);
          }
        },
        onError: (event) => {
          if (event.data === 101 || event.data === 150) {
            setEmbedError('The video owner disabled playback outside YouTube.');
          } else if (event.data === 100) {
            setEmbedError('This YouTube video is private or unavailable.');
          } else {
            setYtUnavailable(true);
          }
        },
      },
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ytApiLoaded, Boolean(playback.videoId)]);

  // Destroy player only on component unmount
  useEffect(() => {
    return () => {
      if (playerRef.current) {
        playerRef.current.destroy();
        playerRef.current = null;
      }
    };
  }, []);

  // Reconcile YouTube player state whenever server playback updates
  useEffect(() => {
    const player = playerRef.current;
    if (!ytReady || !player || !playback.videoId) {
      return;
    }

    const expectedTime = computeEffectiveTime(
      playback,
      Date.now() + clockOffsetMs,
    );
    suppressEventsUntilRef.current = Date.now() + 900;

    if (loadedVideoIdRef.current !== playback.videoId) {
      loadedVideoIdRef.current = playback.videoId;
      endedHandledForRef.current = null;
      if (playback.isPlaying) {
        player.loadVideoById({
          videoId: playback.videoId,
          startSeconds: expectedTime,
        });
      } else {
        player.cueVideoById({
          videoId: playback.videoId,
          startSeconds: expectedTime,
        });
      }
      player.setPlaybackRate(playback.playbackRate);
      return;
    }

    player.setPlaybackRate(playback.playbackRate);

    const ytCurrent = player.getCurrentTime();
    if (shouldCorrectDrift(ytCurrent, expectedTime, 1.8)) {
      player.seekTo(expectedTime, true);
    }

    const ytState = window.YT?.PlayerState;
    const playerState = player.getPlayerState();
    if (ytState) {
      if (
        playback.isPlaying &&
        playerState !== ytState.PLAYING &&
        playerState !== ytState.BUFFERING
      ) {
        player.playVideo();

        // Detect browser autoplay block after short grace period
        window.setTimeout(() => {
          const p = playerRef.current;
          if (!p || !latestPropsRef.current.playback.isPlaying) {
            return;
          }
          const st = p.getPlayerState();
          if (st !== ytState.PLAYING && st !== ytState.BUFFERING) {
            p.mute();
            setIsMuted(true);
            setNeedsUnmutePrompt(true);
            p.playVideo();

            window.setTimeout(() => {
              const p2 = playerRef.current;
              if (!p2 || !latestPropsRef.current.playback.isPlaying) {
                return;
              }
              const st2 = p2.getPlayerState();
              if (st2 !== ytState.PLAYING && st2 !== ytState.BUFFERING) {
                setNeedsGesturePrompt(true);
              }
            }, 600);
          }
        }, 900);
      } else if (!playback.isPlaying && playerState === ytState.PLAYING) {
        player.pauseVideo();
      }
    }
  }, [playback, clockOffsetMs, ytReady]);

  // Smooth local UI clock & periodic drift guard
  useEffect(() => {
    const updateClock = () => {
      const serverNowApprox = Date.now() + clockOffsetMs;
      const expected = computeEffectiveTime(playback, serverNowApprox);
      if (!isScrubbing) {
        setDisplayTime(expected);
      }

      const player = playerRef.current;
      if (ytReady && player && playback.isPlaying && playback.videoId) {
        const ytCurrent = player.getCurrentTime();
        if (shouldCorrectDrift(ytCurrent, expected, 2.2)) {
          suppressEventsUntilRef.current = Date.now() + 700;
          player.seekTo(expected, true);
        }
        const detectedDuration = player.getDuration();
        if (detectedDuration > 0 && playback.duration === 0) {
          onDurationDetected(detectedDuration);
        }
      }
    };

    updateClock();
    const interval = window.setInterval(updateClock, 250);
    return () => window.clearInterval(interval);
  }, [playback, clockOffsetMs, isScrubbing, ytReady, onDurationDetected]);

  const effectiveDuration =
    playback.duration > 0
      ? playback.duration
      : ytReady && playerRef.current
        ? Math.round(playerRef.current.getDuration() || 0)
        : 0;

  const shownTime = isScrubbing ? scrubValue : displayTime;
  const showPosterOverlay =
    !playback.videoId ||
    Boolean(embedError) ||
    !ytReady ||
    ytUnavailable ||
    (!hasStartedInSession && !playback.isPlaying);

  const handleTogglePlay = () => {
    if (!canControlPlayback || !playback.videoId) {
      return;
    }
    const current = computeEffectiveTime(playback, Date.now() + clockOffsetMs);
    const player = playerRef.current;
    if (playback.isPlaying) {
      if (player && ytReady) {
        suppressEventsUntilRef.current = Date.now() + 700;
        player.pauseVideo();
      }
      onPauseAt(current);
    } else {
      // Preserve user activation gesture directly for Firefox/Safari audio playback
      if (player && ytReady) {
        suppressEventsUntilRef.current = Date.now() + 700;
        if (!isMuted) {
          player.unMute();
          player.setVolume(volume);
        }
        player.playVideo();
      }
      setNeedsGesturePrompt(false);
      onPlayAt(current);
    }
  };

  const handleGestureStart = () => {
    const player = playerRef.current;
    setNeedsGesturePrompt(false);
    setNeedsUnmutePrompt(false);
    if (player && ytReady) {
      player.unMute();
      player.setVolume(volume);
      setIsMuted(false);
      const expected = computeEffectiveTime(playback, Date.now() + clockOffsetMs);
      player.seekTo(expected, true);
      player.playVideo();
    }
  };

  const handleScrubCommit = (nextSeconds: number) => {
    setIsScrubbing(false);
    setDisplayTime(nextSeconds);
    if (canControlPlayback) {
      const player = playerRef.current;
      if (player && ytReady) {
        suppressEventsUntilRef.current = Date.now() + 700;
        player.seekTo(nextSeconds, true);
      }
      onSeekTo(nextSeconds);
    }
  };

  const handleToggleMute = () => {
    const player = playerRef.current;
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    setNeedsUnmutePrompt(false);
    if (player && ytReady) {
      if (nextMuted) {
        player.mute();
      } else {
        player.unMute();
        player.setVolume(volume);
      }
    }
  };

  const handleVolumeChange = (nextVol: number) => {
    setVolume(nextVol);
    const muted = nextVol === 0;
    setIsMuted(muted);
    setNeedsUnmutePrompt(false);
    const player = playerRef.current;
    if (player && ytReady) {
      if (muted) {
        player.mute();
      } else {
        player.unMute();
        player.setVolume(nextVol);
      }
    }
  };

  return (
    <section aria-label="Video stage" className="flex flex-col">
      {/* 16:9 Video Theater Surface */}
      <div
        data-testid="video-stage"
        data-playing={playback.isPlaying ? 'true' : 'false'}
        data-video-id={playback.videoId ?? ''}
        className="relative aspect-video w-full overflow-hidden rounded-xl border border-[#222731] bg-[#07090C]"
      >
        {/* Keep YouTube iframe in layout (never display:none) so Firefox initializes & plays reliably */}
        <div
          className={`absolute inset-0 h-full w-full ${
            ytUnavailable || embedError ? 'pointer-events-none opacity-0' : 'opacity-100'
          }`}
        >
          <div ref={playerMountRef} className="h-full w-full" />
        </div>

        {/* Fallback / Pre-ready / Initial Paused Poster Stage */}
        {showPosterOverlay && (
          <div className="absolute inset-0 z-10 flex h-full w-full items-center justify-center bg-[#07090C]">
            {playback.videoId ? (
              <>
                <VideoThumbnail
                  videoId={playback.videoId}
                  title={playback.title}
                  className="h-full w-full opacity-60"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#07090C] via-[#07090C]/45 to-transparent" />
                <div className="absolute inset-0 flex flex-col items-center justify-center px-4 sm:px-6 text-center">
                  {embedError ? (
                    <>
                      <p className="max-w-md text-sm sm:text-base font-semibold text-white">
                        {embedError}
                      </p>
                      <p className="mt-1 max-w-md text-xs text-[#CBD5E1]">
                        {playback.title}
                      </p>
                      <a
                        href={`https://www.youtube.com/watch?v=${encodeURIComponent(
                          playback.videoId,
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-4 inline-flex h-9 items-center rounded-lg bg-[#E11D48] px-4 text-xs font-semibold text-white hover:bg-[#BE123C]"
                      >
                        Watch on YouTube
                      </a>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={!canControlPlayback}
                        onClick={handleTogglePlay}
                        aria-label={playback.isPlaying ? 'Pause video' : 'Play video'}
                        className="mb-2.5 sm:mb-4 flex h-12 w-12 sm:h-16 sm:w-16 items-center justify-center rounded-full bg-[#E11D48] text-white transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-50"
                      >
                        {playback.isPlaying ? (
                          <Pause className="h-5 w-5 sm:h-7 sm:w-7 fill-current" aria-hidden="true" />
                        ) : (
                          <Play className="ml-0.5 h-5 w-5 sm:h-7 sm:w-7 fill-current" aria-hidden="true" />
                        )}
                      </button>
                      <p className="max-w-lg line-clamp-1 text-sm sm:text-base font-semibold text-white">
                        {playback.title}
                      </p>
                      <p className="mt-0.5 sm:mt-1 text-xs text-[#9BA3B0]">
                        {playback.author}
                        {playback.isPlaying ? ' · Playing in sync' : ' · Paused'}
                      </p>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="px-6 text-center">
                <p className="text-base font-semibold text-[#F1F5F9]">
                  Ready to watch together
                </p>
                <p className="mt-1 text-sm text-[#9BA3B0]">
                  Search YouTube or paste a video link above to load a video for everyone.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Click-to-start overlay if browser blocked autoplay completely */}
        {needsGesturePrompt && playback.isPlaying && ytReady && !embedError && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/55">
            <button
              type="button"
              onClick={handleGestureStart}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#E11D48] px-5 text-sm font-semibold text-white transition-transform hover:scale-105"
            >
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              <span>Click to Sync &amp; Play</span>
            </button>
          </div>
        )}

        {/* Click-to-unmute prompt if browser forced muted autoplay */}
        {needsUnmutePrompt && !needsGesturePrompt && playback.isPlaying && (
          <button
            type="button"
            onClick={handleToggleMute}
            className="absolute right-2.5 top-2.5 sm:right-4 sm:top-4 z-20 inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-[#0B0D10]/90 px-2.5 py-1.5 sm:px-3.5 sm:py-2 text-[11px] sm:text-xs font-semibold text-white backdrop-blur-sm transition-colors hover:bg-[#191D25]"
          >
            <VolumeX className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-[#FB7185]" aria-hidden="true" />
            <span>Unmute Audio</span>
          </button>
        )}

        {/* Live Floating Reactions Layer */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          {reactions.map((rx) => (
            <div
              key={rx.id}
              style={{ left: `${rx.xPercent}%` }}
              className="animate-float-reaction absolute bottom-6 flex flex-col items-center"
            >
              <span className="text-2xl drop-shadow-md">{rx.emoji}</span>
              <span className="mt-0.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-white">
                {rx.senderName}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Synchronized Transport Controls */}
      <div className="mt-3 rounded-xl border border-[#222731] bg-[#13161C] p-3.5">
        {/* Scrubber Row */}
        <div className="flex items-center gap-3">
          <span
            data-testid="time-current"
            className="w-12 text-right font-mono text-xs text-[#E2E8F0] tabular-nums"
          >
            {formatTimestamp(shownTime)}
          </span>

          <input
            type="range"
            aria-label="Seek video timeline"
            min={0}
            max={Math.max(effectiveDuration, Math.ceil(shownTime), 100)}
            step={1}
            value={Math.floor(shownTime)}
            disabled={!canControlPlayback || !playback.videoId}
            onChange={(e) => {
              setIsScrubbing(true);
              setScrubValue(Number(e.target.value));
            }}
            onMouseUp={(e) => handleScrubCommit(Number((e.target as HTMLInputElement).value))}
            onTouchEnd={(e) => handleScrubCommit(Number((e.target as HTMLInputElement).value))}
            onKeyUp={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
                handleScrubCommit(Number((e.target as HTMLInputElement).value));
              }
            }}
            className="h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-[#252B36] accent-[#E11D48] disabled:cursor-not-allowed disabled:opacity-50"
          />

          <span
            data-testid="time-duration"
            className="w-12 font-mono text-xs text-[#9BA3B0] tabular-nums"
          >
            {effectiveDuration > 0 ? formatTimestamp(effectiveDuration) : 'LIVE'}
          </span>
        </div>

        {/* Action Controls Row */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canControlPlayback || !playback.videoId}
              onClick={handleTogglePlay}
              aria-label={playback.isPlaying ? 'Pause' : 'Play'}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#E11D48] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#BE123C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E11D48] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              {playback.isPlaying ? (
                <>
                  <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Play</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!canControlPlayback || !hasQueueNext}
              onClick={onPlayNext}
              aria-label="Play next video in queue"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#262C37] bg-[#191D25] px-3.5 text-sm font-medium text-[#E2E8F0] transition-colors hover:bg-[#222834] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E11D48] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
              <span>Next</span>
            </button>

            {/* Volume */}
            <div className="hidden sm:flex items-center gap-2 pl-1">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#262C37] bg-[#191D25] text-[#CBD5E1] transition-colors hover:bg-[#222834]"
              >
                {isMuted ? (
                  <VolumeX className="h-4 w-4 text-[#FB7185]" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
              <input
                type="range"
                aria-label="Volume"
                min={0}
                max={100}
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                className="h-1.5 w-20 cursor-pointer appearance-none rounded-lg bg-[#252B36] accent-[#E2E8F0]"
              />
            </div>

            {/* Playback Speed */}
            <label htmlFor="playback-rate-select" className="sr-only">
              Playback speed
            </label>
            <select
              id="playback-rate-select"
              aria-label="Playback speed"
              value={playback.playbackRate}
              disabled={!canControlPlayback || !playback.videoId}
              onChange={(e) =>
                onRateChange(
                  Number(e.target.value),
                  computeEffectiveTime(playback, Date.now() + clockOffsetMs),
                )
              }
              className="h-10 rounded-lg border border-[#262C37] bg-[#191D25] px-2.5 font-mono text-xs font-medium text-[#E2E8F0] focus:border-[#E11D48] focus:outline-none disabled:cursor-not-allowed disabled:opacity-45"
            >
              {PLAYBACK_RATES.map((rate) => (
                <option key={rate} value={rate}>
                  {rate}x
                </option>
              ))}
            </select>
          </div>

          {/* Right Utilities: Reactions, Resync, Theater */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-[#222731] bg-[#0F1217] p-1">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => onSendReaction(emoji)}
                  aria-label={`Send ${emoji} reaction`}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-sm transition-transform hover:scale-110 hover:bg-[#1E232E] focus-visible:outline-2 focus-visible:outline-[#E11D48]"
                >
                  {emoji}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onResync}
              aria-label="Resync playback with room"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#262C37] bg-[#191D25] px-3 text-xs font-medium text-[#CBD5E1] transition-colors hover:bg-[#222834] whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Resync</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheater}
              aria-label={theaterMode ? 'Exit theater mode' : 'Enter theater mode'}
              className="hidden lg:inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#262C37] bg-[#191D25] px-3 text-xs font-medium text-[#CBD5E1] transition-colors hover:bg-[#222834] whitespace-nowrap shrink-0"
            >
              {theaterMode ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Show Panel</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Theater</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Now Playing Metadata Row (Clean Unboxed Text) */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#1E232C] pt-3">
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-[#F8FAFC]">
              {playback.title}
            </h1>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#9BA3B0]">
              <span>{playback.author || 'YouTube'}</span>
              <span aria-hidden="true">·</span>
              <span data-testid="playback-status-text">
                {playback.isPlaying ? 'Playing in sync' : 'Paused'}
              </span>
              {hostLock && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-[#FBBF24]">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    Host-only controls
                  </span>
                </>
              )}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
