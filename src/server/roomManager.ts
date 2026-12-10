import type {
  ChatMessage,
  Participant,
  PlaybackState,
  QueueItem,
  ReactionBurst,
  RoomState,
} from '../shared/types.ts';
import { computeEffectiveTime } from '../utils/syncMath.ts';
import {
  getYouTubeThumbnailUrl,
  isValidYouTubeId,
  sanitizeRoomId,
} from '../utils/youtube.ts';

const PARTICIPANT_COLORS = [
  '#E11D48',
  '#2563EB',
  '#059669',
  '#D97706',
  '#7C3AED',
  '#0891B2',
  '#DB2777',
  '#4F46E5',
];

const ALLOWED_RATES = new Set([0.5, 0.75, 1, 1.25, 1.5, 2]);
const ALLOWED_REACTIONS = new Set(['🔥', '👏', '😂', '❤️', '😮', '🍿']);
const MAX_CHAT_HISTORY = 80;
const MAX_QUEUE_LENGTH = 50;

export class RoomManager {
  private rooms = new Map<string, RoomState>();

  getOrCreateRoom(rawRoomId: string, nowMs = Date.now()): RoomState {
    const roomId = sanitizeRoomId(rawRoomId);
    const existing = this.rooms.get(roomId);
    if (existing) {
      return existing;
    }

    const initial: RoomState = {
      roomId,
      hostId: null,
      hostLock: false,
      playback: {
        videoId: null,
        title: 'No video loaded',
        author: '',
        duration: 0,
        isPlaying: false,
        currentTime: 0,
        lastUpdatedAt: nowMs,
        playbackRate: 1,
      },
      queue: [],
      participants: [],
      messages: [
        {
          id: `sys-welcome-${nowMs}`,
          senderId: 'system',
          senderName: 'System',
          senderColor: '#64748B',
          text: `Welcome to #${roomId}. Search YouTube or paste any video link above to watch together.`,
          timestamp: nowMs,
          kind: 'system',
        },
      ],
    };

    this.rooms.set(roomId, initial);
    return initial;
  }

  getRoom(rawRoomId: string): RoomState | undefined {
    return this.rooms.get(sanitizeRoomId(rawRoomId));
  }

  joinRoom(
    rawRoomId: string,
    clientId: string,
    rawName: string,
    nowMs = Date.now(),
  ): { room: RoomState; participant: Participant; isNew: boolean } {
    const room = this.getOrCreateRoom(rawRoomId, nowMs);
    const cleanName = this.sanitizeName(rawName, room.participants.length + 1);

    const existing = room.participants.find((p) => p.id === clientId);
    if (existing) {
      existing.name = cleanName;
      return { room, participant: existing, isNew: false };
    }

    const isHost = room.participants.length === 0 || room.hostId === null;
    if (isHost) {
      room.hostId = clientId;
    }

    const color =
      PARTICIPANT_COLORS[room.participants.length % PARTICIPANT_COLORS.length];

    const participant: Participant = {
      id: clientId,
      name: cleanName,
      color,
      isHost,
      joinedAt: nowMs,
    };

    room.participants.push(participant);
    this.pushSystemMessage(room, `${cleanName} joined the watch party`, nowMs);

    return { room, participant, isNew: true };
  }

  leaveRoom(
    rawRoomId: string,
    clientId: string,
    nowMs = Date.now(),
  ): { room: RoomState; leftName: string | null } | null {
    const room = this.getRoom(rawRoomId);
    if (!room) {
      return null;
    }

    const idx = room.participants.findIndex((p) => p.id === clientId);
    if (idx === -1) {
      return null;
    }

    const [removed] = room.participants.splice(idx, 1);

    if (room.hostId === clientId) {
      const nextHost = room.participants[0] ?? null;
      room.hostId = nextHost ? nextHost.id : null;
      for (const p of room.participants) {
        p.isHost = p.id === room.hostId;
      }
      if (nextHost) {
        this.pushSystemMessage(
          room,
          `${nextHost.name} is now the room host`,
          nowMs,
        );
      }
    }

    if (removed) {
      this.pushSystemMessage(room, `${removed.name} left the room`, nowMs);
    }

    return { room, leftName: removed?.name ?? null };
  }

  renameParticipant(
    rawRoomId: string,
    clientId: string,
    rawName: string,
  ): { room: RoomState; participant: Participant } | null {
    const room = this.getRoom(rawRoomId);
    if (!room) {
      return null;
    }
    const participant = room.participants.find((p) => p.id === clientId);
    if (!participant) {
      return null;
    }
    participant.name = this.sanitizeName(rawName, 1);
    return { room, participant };
  }

  toggleHostLock(
    rawRoomId: string,
    clientId: string,
    hostLock: boolean,
    nowMs = Date.now(),
  ): { ok: true; room: RoomState } | { ok: false; error: string } {
    const room = this.getRoom(rawRoomId);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }
    if (room.hostId !== clientId) {
      return { ok: false, error: 'Only the host can change playback permissions.' };
    }
    room.hostLock = Boolean(hostLock);
    this.pushSystemMessage(
      room,
      room.hostLock
        ? 'Host enabled Host-Only playback controls'
        : 'Host unlocked playback controls for everyone',
      nowMs,
    );
    return { ok: true, room };
  }

  transferHost(
    rawRoomId: string,
    clientId: string,
    targetId: string,
    nowMs = Date.now(),
  ): { ok: true; room: RoomState } | { ok: false; error: string } {
    const room = this.getRoom(rawRoomId);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }
    if (room.hostId !== clientId) {
      return { ok: false, error: 'Only the current host can transfer host role.' };
    }
    const target = room.participants.find((p) => p.id === targetId);
    if (!target) {
      return { ok: false, error: 'Participant not found.' };
    }
    room.hostId = target.id;
    for (const p of room.participants) {
      p.isHost = p.id === target.id;
    }
    this.pushSystemMessage(room, `${target.name} is now the room host`, nowMs);
    return { ok: true, room };
  }

  canControlPlayback(room: RoomState, clientId: string): boolean {
    if (!room.hostLock) {
      return true;
    }
    return room.hostId === clientId;
  }

  play(
    rawRoomId: string,
    clientId: string,
    currentTime: number,
    nowMs = Date.now(),
  ): { ok: true; playback: PlaybackState; actorName: string } | { ok: false; error: string } {
    const room = this.getRoom(rawRoomId);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }
    if (!this.canControlPlayback(room, clientId)) {
      return { ok: false, error: 'Playback is locked to the host.' };
    }
    const actor = room.participants.find((p) => p.id === clientId);
    const safeTime = this.clampTime(currentTime, room.playback.duration);

    room.playback = {
      ...room.playback,
      isPlaying: true,
      currentTime: safeTime,
      lastUpdatedAt: nowMs,
    };

    return { ok: true, playback: room.playback, actorName: actor?.name ?? 'Viewer' };
  }

  pause(
    rawRoomId: string,
    clientId: string,
    currentTime: number,
    nowMs = Date.now(),
  ): { ok: true; playback: PlaybackState; actorName: string } | { ok: false; error: string } {
    const room = this.getRoom(rawRoomId);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }
    if (!this.canControlPlayback(room, clientId)) {
      return { ok: false, error: 'Playback is locked to the host.' };
    }
    const actor = room.participants.find((p) => p.id === clientId);
    const safeTime = this.clampTime(currentTime, room.playback.duration);

    room.playback = {
      ...room.playback,
      isPlaying: false,
      currentTime: safeTime,
      lastUpdatedAt: nowMs,
    };

    return { ok: true, playback: room.playback, actorName: actor?.name ?? 'Viewer' };
  }

  seek(
    rawRoomId: string,
    clientId: string,
    currentTime: number,
    nowMs = Date.now(),
  ): { ok: true; playback: PlaybackState; actorName: string } | { ok: false; error: string } {
    const room = this.getRoom(rawRoomId);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }
    if (!this.canControlPlayback(room, clientId)) {
      return { ok: false, error: 'Playback is locked to the host.' };
    }
    const actor = room.participants.find((p) => p.id === clientId);
    const safeTime = this.clampTime(currentTime, room.playback.duration);

    room.playback = {
      ...room.playback,
      currentTime: safeTime,
      lastUpdatedAt: nowMs,
    };

    return { ok: true, playback: room.playback, actorName: actor?.name ?? 'Viewer' };
  }

  setPlaybackRate(
    rawRoomId: string,
    clientId: string,
    rate: number,
    currentTime: number,
    nowMs = Date.now(),
  ): { ok: true; playback: PlaybackState; actorName: string } | { ok: false; error: string } {
    const room = this.getRoom(rawRoomId);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }
    if (!this.canControlPlayback(room, clientId)) {
      return { ok: false, error: 'Playback is locked to the host.' };
    }
    if (!ALLOWED_RATES.has(rate)) {
      return { ok: false, error: 'Unsupported playback rate.' };
    }
    const actor = room.participants.find((p) => p.id === clientId);
    const safeTime = this.clampTime(currentTime, room.playback.duration);

    room.playback = {
      ...room.playback,
      playbackRate: rate,
      currentTime: safeTime,
      lastUpdatedAt: nowMs,
    };

    return { ok: true, playback: room.playback, actorName: actor?.name ?? 'Viewer' };
  }

  updateDuration(rawRoomId: string, duration: number): PlaybackState | null {
    const room = this.getRoom(rawRoomId);
    if (!room || !Number.isFinite(duration) || duration <= 0) {
      return null;
    }
    if (Math.abs(room.playback.duration - duration) < 1) {
      return null;
    }
    room.playback = {
      ...room.playback,
      duration: Math.round(duration),
    };
    return room.playback;
  }

  loadVideo(
    rawRoomId: string,
    clientId: string,
    payload: { videoId: string; title: string; author: string; duration?: number },
    nowMs = Date.now(),
  ): { ok: true; playback: PlaybackState; actorName: string } | { ok: false; error: string } {
    const room = this.getRoom(rawRoomId);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }
    if (!this.canControlPlayback(room, clientId)) {
      return { ok: false, error: 'Playback is locked to the host.' };
    }
    if (!isValidYouTubeId(payload.videoId)) {
      return { ok: false, error: 'Invalid YouTube video ID.' };
    }

    const actor = room.participants.find((p) => p.id === clientId);
    const actorName = actor?.name ?? 'Viewer';

    room.playback = {
      videoId: payload.videoId,
      title: payload.title.trim().slice(0, 140) || `YouTube Video (${payload.videoId})`,
      author: payload.author.trim().slice(0, 80) || 'YouTube',
      duration: payload.duration && payload.duration > 0 ? Math.round(payload.duration) : 0,
      isPlaying: true,
      currentTime: 0,
      lastUpdatedAt: nowMs,
      playbackRate: 1,
    };

    this.pushSystemMessage(room, `${actorName} started "${room.playback.title}"`, nowMs);
    return { ok: true, playback: room.playback, actorName };
  }

  addToQueue(
    rawRoomId: string,
    clientId: string,
    payload: {
      videoId: string;
      title: string;
      author: string;
      duration?: number;
      playNow?: boolean;
    },
    nowMs = Date.now(),
  ):
    | { ok: true; queue: QueueItem[]; playback?: PlaybackState; actorName: string }
    | { ok: false; error: string } {
    const room = this.getRoom(rawRoomId);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }
    if (!isValidYouTubeId(payload.videoId)) {
      return { ok: false, error: 'Invalid YouTube video ID.' };
    }
    if (room.queue.length >= MAX_QUEUE_LENGTH && !payload.playNow) {
      return { ok: false, error: 'Queue is full (50 videos max).' };
    }

    const actor = room.participants.find((p) => p.id === clientId);
    const actorName = actor?.name ?? 'Viewer';
    const cleanTitle =
      payload.title.trim().slice(0, 140) || `YouTube Video (${payload.videoId})`;
    const cleanAuthor = payload.author.trim().slice(0, 80) || 'YouTube';
    const cleanDuration =
      payload.duration && payload.duration > 0 ? Math.round(payload.duration) : 0;

    if (payload.playNow) {
      const loaded = this.loadVideo(
        rawRoomId,
        clientId,
        {
          videoId: payload.videoId,
          title: cleanTitle,
          author: cleanAuthor,
          duration: cleanDuration,
        },
        nowMs,
      );
      if (!loaded.ok) {
        return loaded;
      }
      return {
        ok: true,
        queue: room.queue,
        playback: loaded.playback,
        actorName,
      };
    }

    const item: QueueItem = {
      id: `q-${nowMs}-${Math.random().toString(36).slice(2, 8)}`,
      videoId: payload.videoId,
      title: cleanTitle,
      author: cleanAuthor,
      thumbnailUrl: getYouTubeThumbnailUrl(payload.videoId),
      duration: cleanDuration,
      addedBy: actorName,
      addedAt: nowMs,
    };

    room.queue.push(item);
    this.pushSystemMessage(room, `${actorName} queued "${cleanTitle}"`, nowMs);
    return { ok: true, queue: room.queue, actorName };
  }

  removeFromQueue(
    rawRoomId: string,
    clientId: string,
    itemId: string,
  ): { ok: true; queue: QueueItem[] } | { ok: false; error: string } {
    const room = this.getRoom(rawRoomId);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }
    if (!this.canControlPlayback(room, clientId)) {
      return { ok: false, error: 'Queue controls are locked to the host.' };
    }
    room.queue = room.queue.filter((item) => item.id !== itemId);
    return { ok: true, queue: room.queue };
  }

  playQueueItem(
    rawRoomId: string,
    clientId: string,
    itemId: string,
    nowMs = Date.now(),
  ):
    | { ok: true; queue: QueueItem[]; playback: PlaybackState; actorName: string }
    | { ok: false; error: string } {
    const room = this.getRoom(rawRoomId);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }
    if (!this.canControlPlayback(room, clientId)) {
      return { ok: false, error: 'Playback is locked to the host.' };
    }
    const idx = room.queue.findIndex((item) => item.id === itemId);
    if (idx === -1) {
      return { ok: false, error: 'Queued video not found.' };
    }
    const [selected] = room.queue.splice(idx, 1);
    const loaded = this.loadVideo(
      rawRoomId,
      clientId,
      {
        videoId: selected.videoId,
        title: selected.title,
        author: selected.author,
        duration: selected.duration,
      },
      nowMs,
    );
    if (!loaded.ok) {
      return loaded;
    }
    return {
      ok: true,
      queue: room.queue,
      playback: loaded.playback,
      actorName: loaded.actorName,
    };
  }

  playNext(
    rawRoomId: string,
    clientId: string,
    nowMs = Date.now(),
  ):
    | { ok: true; queue: QueueItem[]; playback: PlaybackState | null; actorName: string }
    | { ok: false; error: string } {
    const room = this.getRoom(rawRoomId);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }
    if (!this.canControlPlayback(room, clientId)) {
      return { ok: false, error: 'Playback is locked to the host.' };
    }
    const nextItem = room.queue.shift();
    if (!nextItem) {
      const actor = room.participants.find((p) => p.id === clientId);
      const current = computeEffectiveTime(room.playback, nowMs);
      room.playback = {
        ...room.playback,
        isPlaying: false,
        currentTime: current,
        lastUpdatedAt: nowMs,
      };
      return {
        ok: true,
        queue: room.queue,
        playback: room.playback,
        actorName: actor?.name ?? 'Viewer',
      };
    }

    const loaded = this.loadVideo(
      rawRoomId,
      clientId,
      {
        videoId: nextItem.videoId,
        title: nextItem.title,
        author: nextItem.author,
        duration: nextItem.duration,
      },
      nowMs,
    );
    if (!loaded.ok) {
      return loaded;
    }

    return {
      ok: true,
      queue: room.queue,
      playback: loaded.playback,
      actorName: loaded.actorName,
    };
  }

  clearQueue(
    rawRoomId: string,
    clientId: string,
    nowMs = Date.now(),
  ): { ok: true; queue: QueueItem[] } | { ok: false; error: string } {
    const room = this.getRoom(rawRoomId);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }
    if (!this.canControlPlayback(room, clientId)) {
      return { ok: false, error: 'Queue controls are locked to the host.' };
    }
    room.queue = [];
    const actor = room.participants.find((p) => p.id === clientId);
    this.pushSystemMessage(
      room,
      `${actor?.name ?? 'Viewer'} cleared the queue`,
      nowMs,
    );
    return { ok: true, queue: room.queue };
  }

  addChatMessage(
    rawRoomId: string,
    clientId: string,
    rawText: string,
    nowMs = Date.now(),
  ): { ok: true; message: ChatMessage } | { ok: false; error: string } {
    const room = this.getRoom(rawRoomId);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }
    const text = rawText.trim().slice(0, 400);
    if (!text) {
      return { ok: false, error: 'Message cannot be empty.' };
    }
    const sender = room.participants.find((p) => p.id === clientId);
    const message: ChatMessage = {
      id: `msg-${nowMs}-${Math.random().toString(36).slice(2, 8)}`,
      senderId: clientId,
      senderName: sender?.name ?? 'Viewer',
      senderColor: sender?.color ?? '#64748B',
      text,
      timestamp: nowMs,
      kind: 'chat',
    };

    room.messages.push(message);
    if (room.messages.length > MAX_CHAT_HISTORY) {
      room.messages.splice(0, room.messages.length - MAX_CHAT_HISTORY);
    }

    return { ok: true, message };
  }

  createReaction(
    rawRoomId: string,
    clientId: string,
    emoji: string,
    nowMs = Date.now(),
  ): ReactionBurst | null {
    const room = this.getRoom(rawRoomId);
    if (!room || !ALLOWED_REACTIONS.has(emoji)) {
      return null;
    }
    const sender = room.participants.find((p) => p.id === clientId);
    return {
      id: `rx-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
      emoji,
      senderName: sender?.name ?? 'Viewer',
      xPercent: 18 + Math.floor(Math.random() * 64),
      createdAt: nowMs,
    };
  }

  getRoomSnapshot(rawRoomId: string, nowMs = Date.now()): RoomState | null {
    const room = this.getRoom(rawRoomId);
    if (!room) {
      return null;
    }
    return {
      ...room,
      playback: {
        ...room.playback,
        currentTime: computeEffectiveTime(room.playback, nowMs),
        lastUpdatedAt: nowMs,
      },
      queue: [...room.queue],
      participants: [...room.participants],
      messages: [...room.messages],
    };
  }

  private pushSystemMessage(room: RoomState, text: string, nowMs: number) {
    room.messages.push({
      id: `sys-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
      senderId: 'system',
      senderName: 'System',
      senderColor: '#64748B',
      text,
      timestamp: nowMs,
      kind: 'system',
    });
    if (room.messages.length > MAX_CHAT_HISTORY) {
      room.messages.splice(0, room.messages.length - MAX_CHAT_HISTORY);
    }
  }

  private sanitizeName(raw: string, fallbackIndex: number): string {
    const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 28);
    return cleaned || `Guest ${fallbackIndex}`;
  }

  private clampTime(seconds: number, duration: number): number {
    if (!Number.isFinite(seconds) || seconds < 0) {
      return 0;
    }
    if (duration > 0) {
      return Math.min(seconds, duration);
    }
    return seconds;
  }
}
