export interface PlaybackState {
  videoId: string | null;
  title: string;
  author: string;
  duration: number;
  isPlaying: boolean;
  currentTime: number;
  lastUpdatedAt: number;
  playbackRate: number;
}

export interface QueueItem {
  id: string;
  videoId: string;
  title: string;
  author: string;
  thumbnailUrl: string;
  duration: number;
  addedBy: string;
  addedAt: number;
}

export interface Participant {
  id: string;
  name: string;
  color: string;
  isHost: boolean;
  joinedAt: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  text: string;
  timestamp: number;
  kind: 'chat' | 'system';
}

export interface ReactionBurst {
  id: string;
  emoji: string;
  senderName: string;
  xPercent: number;
  createdAt: number;
}

export interface RoomState {
  roomId: string;
  hostId: string | null;
  hostLock: boolean;
  playback: PlaybackState;
  queue: QueueItem[];
  participants: Participant[];
  messages: ChatMessage[];
}

export type ClientToServerMessage =
  | { type: 'room:join'; roomId: string; name: string; clientId: string; clientSendMs?: number }
  | { type: 'participant:rename'; name: string }
  | { type: 'host:toggleLock'; hostLock: boolean }
  | { type: 'host:transfer'; targetId: string }
  | { type: 'playback:play'; currentTime: number }
  | { type: 'playback:pause'; currentTime: number }
  | { type: 'playback:seek'; currentTime: number }
  | { type: 'playback:rate'; playbackRate: number; currentTime: number }
  | { type: 'playback:duration'; duration: number }
  | { type: 'playback:load'; videoId: string; title: string; author: string; duration?: number }
  | { type: 'queue:add'; videoId: string; title: string; author: string; duration?: number; playNow?: boolean }
  | { type: 'queue:remove'; itemId: string }
  | { type: 'queue:playItem'; itemId: string }
  | { type: 'queue:next' }
  | { type: 'queue:clear' }
  | { type: 'chat:send'; text: string }
  | { type: 'reaction:send'; emoji: string }
  | { type: 'sync:ping'; clientSendMs: number };

export type ServerToClientMessage =
  | { type: 'room:state'; state: RoomState; serverNow: number; youId: string; clientSendMs?: number }
  | { type: 'playback:updated'; playback: PlaybackState; serverNow: number; actorName?: string }
  | { type: 'queue:updated'; queue: QueueItem[] }
  | { type: 'participants:updated'; participants: Participant[]; hostId: string | null; hostLock: boolean }
  | { type: 'chat:message'; message: ChatMessage }
  | { type: 'reaction:burst'; reaction: ReactionBurst }
  | { type: 'sync:pong'; clientSendMs: number; serverNow: number; playback: PlaybackState }
  | { type: 'error:notice'; message: string };
