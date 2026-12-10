import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ChatMessage,
  ClientToServerMessage,
  Participant,
  PlaybackState,
  QueueItem,
  ReactionBurst,
  RoomState,
  ServerToClientMessage,
} from '../shared/types';
import { estimateClockOffset } from '../utils/syncMath';
import { sanitizeRoomId } from '../utils/youtube';

const NAME_STORAGE_KEY = 'watchroom_display_name';
const CLIENT_ID_SESSION_KEY = 'watchroom_tab_client_id';

function getOrCreateTabClientId(): string {
  try {
    const existing = window.sessionStorage.getItem(CLIENT_ID_SESSION_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,40}$/.test(existing)) {
      return existing;
    }
    const created = `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    window.sessionStorage.setItem(CLIENT_ID_SESSION_KEY, created);
    return created;
  } catch {
    return `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }
}

function getInitialDisplayName(): string {
  try {
    const saved = window.localStorage.getItem(NAME_STORAGE_KEY);
    if (saved && saved.trim()) {
      return saved.trim().slice(0, 28);
    }
  } catch {
    // Ignore storage access errors
  }
  const suffix = Math.floor(100 + Math.random() * 900);
  return `Viewer ${suffix}`;
}

export function getInitialRoomFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const paramRoom = params.get('room');
    if (paramRoom) {
      return sanitizeRoomId(paramRoom);
    }
  } catch {
    // Ignore URL errors
  }
  return 'main-lounge';
}

export interface WatchRoomHook {
  connectionState: 'connecting' | 'connected' | 'reconnecting';
  roomId: string;
  youId: string;
  displayName: string;
  hostId: string | null;
  hostLock: boolean;
  isHost: boolean;
  canControlPlayback: boolean;
  playback: PlaybackState;
  queue: QueueItem[];
  participants: Participant[];
  messages: ChatMessage[];
  reactions: ReactionBurst[];
  clockOffsetMs: number;
  notice: string | null;
  clearNotice: () => void;
  switchRoom: (nextRoomId: string) => void;
  renameSelf: (nextName: string) => void;
  toggleHostLock: (locked: boolean) => void;
  transferHost: (targetId: string) => void;
  playAt: (seconds: number) => void;
  pauseAt: (seconds: number) => void;
  seekTo: (seconds: number) => void;
  setPlaybackRate: (rate: number, currentTime: number) => void;
  reportDuration: (duration: number) => void;
  loadVideo: (video: { videoId: string; title: string; author: string; duration?: number }) => void;
  addToQueue: (video: {
    videoId: string;
    title: string;
    author: string;
    duration?: number;
    playNow?: boolean;
  }) => void;
  removeFromQueue: (itemId: string) => void;
  playQueueItem: (itemId: string) => void;
  playNext: () => void;
  clearQueue: () => void;
  sendChat: (text: string) => void;
  sendReaction: (emoji: string) => void;
  requestResync: () => void;
}

const EMPTY_PLAYBACK: PlaybackState = {
  videoId: null,
  title: 'Loading room...',
  author: '',
  duration: 0,
  isPlaying: false,
  currentTime: 0,
  lastUpdatedAt: Date.now(),
  playbackRate: 1,
};

export function useWatchRoom(): WatchRoomHook {
  const [roomId, setRoomId] = useState<string>(() => getInitialRoomFromUrl());
  const [displayName, setDisplayName] = useState<string>(() => getInitialDisplayName());
  const [youId, setYouId] = useState<string>(() => getOrCreateTabClientId());
  const [connectionState, setConnectionState] = useState<
    'connecting' | 'connected' | 'reconnecting'
  >('connecting');

  const [hostId, setHostId] = useState<string | null>(null);
  const [hostLock, setHostLock] = useState<boolean>(false);
  const [playback, setPlayback] = useState<PlaybackState>(EMPTY_PLAYBACK);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reactions, setReactions] = useState<ReactionBurst[]>([]);
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [notice, setNotice] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const roomIdRef = useRef(roomId);
  const displayNameRef = useRef(displayName);
  const clientIdRef = useRef(youId);

  roomIdRef.current = roomId;
  displayNameRef.current = displayName;
  clientIdRef.current = youId;

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimerRef.current) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
    }, 4000);
  }, []);

  const clearNotice = useCallback(() => {
    setNotice(null);
    if (noticeTimerRef.current) {
      window.clearTimeout(noticeTimerRef.current);
    }
  }, []);

  const sendMessage = useCallback((payload: ClientToServerMessage) => {
    const socket = wsRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(payload));
    }
  }, []);

  useEffect(() => {
    let isDisposed = false;
    let reconnectAttempt = 0;

    const connect = () => {
      if (isDisposed) {
        return;
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        if (isDisposed) {
          socket.close();
          return;
        }
        reconnectAttempt = 0;
        setConnectionState('connected');
        socket.send(
          JSON.stringify({
            type: 'room:join',
            roomId: roomIdRef.current,
            name: displayNameRef.current,
            clientId: clientIdRef.current,
            clientSendMs: Date.now(),
          } satisfies ClientToServerMessage),
        );

        if (pingTimerRef.current) {
          window.clearInterval(pingTimerRef.current);
        }
        pingTimerRef.current = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(
              JSON.stringify({
                type: 'sync:ping',
                clientSendMs: Date.now(),
              } satisfies ClientToServerMessage),
            );
          }
        }, 15_000);
      };

      socket.onmessage = (event) => {
        let msg: ServerToClientMessage;
        try {
          msg = JSON.parse(String(event.data)) as ServerToClientMessage;
        } catch {
          return;
        }

        const recvMs = Date.now();

        switch (msg.type) {
          case 'room:state': {
            const state: RoomState = msg.state;
            if (typeof msg.clientSendMs === 'number') {
              setClockOffsetMs(
                estimateClockOffset(msg.clientSendMs, msg.serverNow, recvMs),
              );
            }
            setYouId(msg.youId);
            clientIdRef.current = msg.youId;
            setHostId(state.hostId);
            setHostLock(state.hostLock);
            setPlayback(state.playback);
            setQueue(state.queue);
            setParticipants(state.participants);
            setMessages(state.messages);
            break;
          }

          case 'playback:updated': {
            setPlayback(msg.playback);
            break;
          }

          case 'queue:updated': {
            setQueue(msg.queue);
            break;
          }

          case 'participants:updated': {
            setParticipants(msg.participants);
            setHostId(msg.hostId);
            setHostLock(msg.hostLock);
            break;
          }

          case 'chat:message': {
            setMessages((prev) => {
              if (prev.some((m) => m.id === msg.message.id)) {
                return prev;
              }
              return [...prev, msg.message].slice(-80);
            });
            break;
          }

          case 'reaction:burst': {
            const burst = msg.reaction;
            setReactions((prev) => [...prev.slice(-14), burst]);
            window.setTimeout(() => {
              setReactions((prev) => prev.filter((item) => item.id !== burst.id));
            }, 2500);
            break;
          }

          case 'sync:pong': {
            setClockOffsetMs(
              estimateClockOffset(msg.clientSendMs, msg.serverNow, recvMs),
            );
            setPlayback(msg.playback);
            break;
          }

          case 'error:notice': {
            showNotice(msg.message);
            break;
          }
        }
      };

      socket.onclose = () => {
        if (pingTimerRef.current) {
          window.clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        if (isDisposed) {
          return;
        }
        setConnectionState('reconnecting');
        const delayMs = Math.min(1000 * 2 ** reconnectAttempt, 8000);
        reconnectAttempt += 1;
        reconnectTimerRef.current = window.setTimeout(connect, delayMs);
      };
    };

    connect();

    return () => {
      isDisposed = true;
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (pingTimerRef.current) {
        window.clearInterval(pingTimerRef.current);
      }
      if (noticeTimerRef.current) {
        window.clearTimeout(noticeTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [showNotice]);

  const switchRoom = useCallback(
    (nextRoomInput: string) => {
      const normalized = sanitizeRoomId(nextRoomInput);
      setRoomId(normalized);
      roomIdRef.current = normalized;

      try {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('room', normalized);
        window.history.replaceState({}, '', nextUrl.toString());
      } catch {
        // Ignore history errors
      }

      sendMessage({
        type: 'room:join',
        roomId: normalized,
        name: displayNameRef.current,
        clientId: clientIdRef.current,
        clientSendMs: Date.now(),
      });
    },
    [sendMessage],
  );

  const renameSelf = useCallback(
    (nextNameInput: string) => {
      const cleaned = nextNameInput.trim().replace(/\s+/g, ' ').slice(0, 28);
      if (!cleaned) {
        return;
      }
      setDisplayName(cleaned);
      displayNameRef.current = cleaned;
      try {
        window.localStorage.setItem(NAME_STORAGE_KEY, cleaned);
      } catch {
        // Ignore storage errors
      }
      sendMessage({ type: 'participant:rename', name: cleaned });
    },
    [sendMessage],
  );

  const toggleHostLock = useCallback(
    (locked: boolean) => {
      sendMessage({ type: 'host:toggleLock', hostLock: locked });
    },
    [sendMessage],
  );

  const transferHost = useCallback(
    (targetId: string) => {
      sendMessage({ type: 'host:transfer', targetId });
    },
    [sendMessage],
  );

  const playAt = useCallback(
    (seconds: number) => {
      sendMessage({ type: 'playback:play', currentTime: seconds });
    },
    [sendMessage],
  );

  const pauseAt = useCallback(
    (seconds: number) => {
      sendMessage({ type: 'playback:pause', currentTime: seconds });
    },
    [sendMessage],
  );

  const seekTo = useCallback(
    (seconds: number) => {
      sendMessage({ type: 'playback:seek', currentTime: seconds });
    },
    [sendMessage],
  );

  const setPlaybackRate = useCallback(
    (playbackRate: number, currentTime: number) => {
      sendMessage({ type: 'playback:rate', playbackRate, currentTime });
    },
    [sendMessage],
  );

  const reportDuration = useCallback(
    (duration: number) => {
      sendMessage({ type: 'playback:duration', duration });
    },
    [sendMessage],
  );

  const loadVideo = useCallback(
    (video: { videoId: string; title: string; author: string; duration?: number }) => {
      sendMessage({ type: 'playback:load', ...video });
    },
    [sendMessage],
  );

  const addToQueue = useCallback(
    (video: {
      videoId: string;
      title: string;
      author: string;
      duration?: number;
      playNow?: boolean;
    }) => {
      sendMessage({ type: 'queue:add', ...video });
    },
    [sendMessage],
  );

  const removeFromQueue = useCallback(
    (itemId: string) => {
      sendMessage({ type: 'queue:remove', itemId });
    },
    [sendMessage],
  );

  const playQueueItem = useCallback(
    (itemId: string) => {
      sendMessage({ type: 'queue:playItem', itemId });
    },
    [sendMessage],
  );

  const playNext = useCallback(() => {
    sendMessage({ type: 'queue:next' });
  }, [sendMessage]);

  const clearQueue = useCallback(() => {
    sendMessage({ type: 'queue:clear' });
  }, [sendMessage]);

  const sendChat = useCallback(
    (text: string) => {
      const cleaned = text.trim();
      if (!cleaned) {
        return;
      }
      sendMessage({ type: 'chat:send', text: cleaned });
    },
    [sendMessage],
  );

  const sendReaction = useCallback(
    (emoji: string) => {
      sendMessage({ type: 'reaction:send', emoji });
    },
    [sendMessage],
  );

  const requestResync = useCallback(() => {
    sendMessage({ type: 'sync:ping', clientSendMs: Date.now() });
  }, [sendMessage]);

  const isHost = hostId !== null && hostId === youId;
  const canControlPlayback = !hostLock || isHost;

  return {
    connectionState,
    roomId,
    youId,
    displayName,
    hostId,
    hostLock,
    isHost,
    canControlPlayback,
    playback,
    queue,
    participants,
    messages,
    reactions,
    clockOffsetMs,
    notice,
    clearNotice,
    switchRoom,
    renameSelf,
    toggleHostLock,
    transferHost,
    playAt,
    pauseAt,
    seekTo,
    setPlaybackRate,
    reportDuration,
    loadVideo,
    addToQueue,
    removeFromQueue,
    playQueueItem,
    playNext,
    clearQueue,
    sendChat,
    sendReaction,
    requestResync,
  };
}
