import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { RoomManager } from './src/server/roomManager.ts';
import type {
  ClientToServerMessage,
  ServerToClientMessage,
} from './src/shared/types.ts';
import {
  extractSearchResults,
  extractYtInitialData,
  type YouTubeSearchResult,
} from './src/server/youtubeSearch.ts';
import {
  getYouTubeThumbnailUrl,
  isValidYouTubeId,
  sanitizeRoomId,
} from './src/utils/youtube.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface ClientConnection {
  ws: WebSocket;
  clientId: string;
  roomId: string | null;
  isAlive: boolean;
}

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.use(express.json({ limit: '64kb' }));

const roomManager = new RoomManager();
const connections = new Map<WebSocket, ClientConnection>();
const roomSockets = new Map<string, Set<WebSocket>>();

function sendToSocket(ws: WebSocket, payload: ServerToClientMessage) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastToRoom(
  roomId: string,
  payload: ServerToClientMessage,
  excludeWs?: WebSocket,
) {
  const sockets = roomSockets.get(roomId);
  if (!sockets) {
    return;
  }
  const encoded = JSON.stringify(payload);
  for (const clientWs of sockets) {
    if (clientWs !== excludeWs && clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(encoded);
    }
  }
}

function detachSocketFromRoom(conn: ClientConnection) {
  if (!conn.roomId) {
    return;
  }
  const prevRoomId = conn.roomId;
  conn.roomId = null;

  const sockets = roomSockets.get(prevRoomId);
  if (sockets) {
    sockets.delete(conn.ws);
    if (sockets.size === 0) {
      roomSockets.delete(prevRoomId);
    }
  }

  const leaveResult = roomManager.leaveRoom(prevRoomId, conn.clientId);
  if (leaveResult) {
    broadcastToRoom(prevRoomId, {
      type: 'participants:updated',
      participants: leaveResult.room.participants,
      hostId: leaveResult.room.hostId,
      hostLock: leaveResult.room.hostLock,
    });
    const lastMsg =
      leaveResult.room.messages[leaveResult.room.messages.length - 1];
    if (lastMsg) {
      broadcastToRoom(prevRoomId, { type: 'chat:message', message: lastMsg });
    }
  }
}

app.use('/api', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'watchroom',
    timestamp: Date.now(),
  });
});

const searchCache = new Map<string, { expiresAt: number; results: YouTubeSearchResult[] }>();

app.get('/api/youtube-search', async (req, res) => {
  const rawQuery = typeof req.query.q === 'string' ? req.query.q : '';
  const query = rawQuery.trim().replace(/\s+/g, ' ').slice(0, 120);
  if (!query) {
    res.status(400).json({ error: 'Enter a search query.' });
    return;
  }

  const cacheKey = query.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json({ query, results: cached.results });
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);

  try {
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
      query,
    )}&sp=EgIQAQ%3D%3D`;
    const response = await fetch(searchUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });

    if (!response.ok) {
      res.status(502).json({ error: 'YouTube search is temporarily unavailable.' });
      return;
    }

    const html = await response.text();
    const ytInitialData = extractYtInitialData(html);
    if (!ytInitialData) {
      res.status(502).json({ error: 'Unable to parse YouTube search results.' });
      return;
    }

    const results = extractSearchResults(ytInitialData, 12);
    if (searchCache.size >= 50) {
      const oldestKey = searchCache.keys().next().value;
      if (oldestKey) {
        searchCache.delete(oldestKey);
      }
    }
    searchCache.set(cacheKey, {
      expiresAt: Date.now() + 120_000,
      results,
    });

    res.json({ query, results });
  } catch {
    res.status(502).json({ error: 'YouTube search request timed out.' });
  } finally {
    clearTimeout(timeout);
  }
});

app.get('/api/video-info', async (req, res) => {
  const videoId = typeof req.query.videoId === 'string' ? req.query.videoId.trim() : '';
  if (!isValidYouTubeId(videoId)) {
    res.status(400).json({ error: 'Invalid YouTube video ID.' });
    return;
  }

  const fallback = {
    videoId,
    title: `YouTube Video (${videoId})`,
    author: 'YouTube',
    duration: 0,
    thumbnailUrl: getYouTubeThumbnailUrl(videoId),
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`,
    )}&format=json`;
    const response = await fetch(oembedUrl, { signal: controller.signal });
    if (!response.ok) {
      res.json(fallback);
      return;
    }
    const data = (await response.json()) as { title?: string; author_name?: string };
    res.json({
      videoId,
      title: typeof data.title === 'string' && data.title.trim() ? data.title.trim() : fallback.title,
      author:
        typeof data.author_name === 'string' && data.author_name.trim()
          ? data.author_name.trim()
          : fallback.author,
      duration: 0,
      thumbnailUrl: getYouTubeThumbnailUrl(videoId),
    });
  } catch {
    res.json(fallback);
  } finally {
    clearTimeout(timeout);
  }
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  const conn: ClientConnection = {
    ws,
    clientId: `u-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    roomId: null,
    isAlive: true,
  };
  connections.set(ws, conn);

  ws.on('pong', () => {
    conn.isAlive = true;
  });

  ws.on('message', (raw) => {
    let msg: ClientToServerMessage;
    try {
      msg = JSON.parse(raw.toString()) as ClientToServerMessage;
    } catch {
      sendToSocket(ws, { type: 'error:notice', message: 'Malformed message.' });
      return;
    }

    if (!msg || typeof msg.type !== 'string') {
      return;
    }

    const nowMs = Date.now();

    if (msg.type === 'room:join') {
      const targetRoomId = sanitizeRoomId(msg.roomId || 'main-lounge');
      if (conn.roomId && conn.roomId !== targetRoomId) {
        detachSocketFromRoom(conn);
      }

      if (msg.clientId && /^[a-zA-Z0-9_-]{4,40}$/.test(msg.clientId)) {
        conn.clientId = msg.clientId;
      }

      conn.roomId = targetRoomId;
      let sockets = roomSockets.get(targetRoomId);
      if (!sockets) {
        sockets = new Set();
        roomSockets.set(targetRoomId, sockets);
      }
      sockets.add(ws);

      const { room, isNew } = roomManager.joinRoom(
        targetRoomId,
        conn.clientId,
        msg.name || 'Guest',
        nowMs,
      );

      const snapshot = roomManager.getRoomSnapshot(targetRoomId, nowMs) ?? room;
      sendToSocket(ws, {
        type: 'room:state',
        state: snapshot,
        serverNow: nowMs,
        youId: conn.clientId,
        clientSendMs: msg.clientSendMs,
      });

      broadcastToRoom(
        targetRoomId,
        {
          type: 'participants:updated',
          participants: room.participants,
          hostId: room.hostId,
          hostLock: room.hostLock,
        },
        ws,
      );

      if (isNew) {
        const lastMsg = room.messages[room.messages.length - 1];
        if (lastMsg) {
          broadcastToRoom(targetRoomId, { type: 'chat:message', message: lastMsg }, ws);
        }
      }
      return;
    }

    if (!conn.roomId) {
      sendToSocket(ws, { type: 'error:notice', message: 'Join a room first.' });
      return;
    }

    const roomId = conn.roomId;

    switch (msg.type) {
      case 'sync:ping': {
        const snapshot = roomManager.getRoomSnapshot(roomId, nowMs);
        if (snapshot) {
          sendToSocket(ws, {
            type: 'sync:pong',
            clientSendMs: msg.clientSendMs,
            serverNow: nowMs,
            playback: snapshot.playback,
          });
        }
        break;
      }

      case 'participant:rename': {
        const res = roomManager.renameParticipant(roomId, conn.clientId, msg.name);
        if (res) {
          broadcastToRoom(roomId, {
            type: 'participants:updated',
            participants: res.room.participants,
            hostId: res.room.hostId,
            hostLock: res.room.hostLock,
          });
        }
        break;
      }

      case 'host:toggleLock': {
        const res = roomManager.toggleHostLock(roomId, conn.clientId, msg.hostLock, nowMs);
        if (!res.ok) {
          sendToSocket(ws, { type: 'error:notice', message: res.error });
          return;
        }
        broadcastToRoom(roomId, {
          type: 'participants:updated',
          participants: res.room.participants,
          hostId: res.room.hostId,
          hostLock: res.room.hostLock,
        });
        const lastMsg = res.room.messages[res.room.messages.length - 1];
        if (lastMsg) {
          broadcastToRoom(roomId, { type: 'chat:message', message: lastMsg });
        }
        break;
      }

      case 'host:transfer': {
        const res = roomManager.transferHost(roomId, conn.clientId, msg.targetId, nowMs);
        if (!res.ok) {
          sendToSocket(ws, { type: 'error:notice', message: res.error });
          return;
        }
        broadcastToRoom(roomId, {
          type: 'participants:updated',
          participants: res.room.participants,
          hostId: res.room.hostId,
          hostLock: res.room.hostLock,
        });
        const lastMsg = res.room.messages[res.room.messages.length - 1];
        if (lastMsg) {
          broadcastToRoom(roomId, { type: 'chat:message', message: lastMsg });
        }
        break;
      }

      case 'playback:play': {
        const res = roomManager.play(roomId, conn.clientId, msg.currentTime, nowMs);
        if (!res.ok) {
          sendToSocket(ws, { type: 'error:notice', message: res.error });
          return;
        }
        broadcastToRoom(roomId, {
          type: 'playback:updated',
          playback: res.playback,
          serverNow: nowMs,
          actorName: res.actorName,
        });
        break;
      }

      case 'playback:pause': {
        const res = roomManager.pause(roomId, conn.clientId, msg.currentTime, nowMs);
        if (!res.ok) {
          sendToSocket(ws, { type: 'error:notice', message: res.error });
          return;
        }
        broadcastToRoom(roomId, {
          type: 'playback:updated',
          playback: res.playback,
          serverNow: nowMs,
          actorName: res.actorName,
        });
        break;
      }

      case 'playback:seek': {
        const res = roomManager.seek(roomId, conn.clientId, msg.currentTime, nowMs);
        if (!res.ok) {
          sendToSocket(ws, { type: 'error:notice', message: res.error });
          return;
        }
        broadcastToRoom(roomId, {
          type: 'playback:updated',
          playback: res.playback,
          serverNow: nowMs,
          actorName: res.actorName,
        });
        break;
      }

      case 'playback:rate': {
        const res = roomManager.setPlaybackRate(
          roomId,
          conn.clientId,
          msg.playbackRate,
          msg.currentTime,
          nowMs,
        );
        if (!res.ok) {
          sendToSocket(ws, { type: 'error:notice', message: res.error });
          return;
        }
        broadcastToRoom(roomId, {
          type: 'playback:updated',
          playback: res.playback,
          serverNow: nowMs,
          actorName: res.actorName,
        });
        break;
      }

      case 'playback:duration': {
        const updated = roomManager.updateDuration(roomId, msg.duration);
        if (updated) {
          broadcastToRoom(roomId, {
            type: 'playback:updated',
            playback: updated,
            serverNow: nowMs,
          });
        }
        break;
      }

      case 'playback:load': {
        const res = roomManager.loadVideo(roomId, conn.clientId, msg, nowMs);
        if (!res.ok) {
          sendToSocket(ws, { type: 'error:notice', message: res.error });
          return;
        }
        broadcastToRoom(roomId, {
          type: 'playback:updated',
          playback: res.playback,
          serverNow: nowMs,
          actorName: res.actorName,
        });
        const room = roomManager.getRoom(roomId);
        const lastMsg = room?.messages[room.messages.length - 1];
        if (lastMsg) {
          broadcastToRoom(roomId, { type: 'chat:message', message: lastMsg });
        }
        break;
      }

      case 'queue:add': {
        const res = roomManager.addToQueue(roomId, conn.clientId, msg, nowMs);
        if (!res.ok) {
          sendToSocket(ws, { type: 'error:notice', message: res.error });
          return;
        }
        if (res.playback) {
          broadcastToRoom(roomId, {
            type: 'playback:updated',
            playback: res.playback,
            serverNow: nowMs,
            actorName: res.actorName,
          });
        }
        broadcastToRoom(roomId, { type: 'queue:updated', queue: res.queue });
        const room = roomManager.getRoom(roomId);
        const lastMsg = room?.messages[room.messages.length - 1];
        if (lastMsg) {
          broadcastToRoom(roomId, { type: 'chat:message', message: lastMsg });
        }
        break;
      }

      case 'queue:remove': {
        const res = roomManager.removeFromQueue(roomId, conn.clientId, msg.itemId);
        if (!res.ok) {
          sendToSocket(ws, { type: 'error:notice', message: res.error });
          return;
        }
        broadcastToRoom(roomId, { type: 'queue:updated', queue: res.queue });
        break;
      }

      case 'queue:playItem': {
        const res = roomManager.playQueueItem(roomId, conn.clientId, msg.itemId, nowMs);
        if (!res.ok) {
          sendToSocket(ws, { type: 'error:notice', message: res.error });
          return;
        }
        broadcastToRoom(roomId, { type: 'queue:updated', queue: res.queue });
        broadcastToRoom(roomId, {
          type: 'playback:updated',
          playback: res.playback,
          serverNow: nowMs,
          actorName: res.actorName,
        });
        const room = roomManager.getRoom(roomId);
        const lastMsg = room?.messages[room.messages.length - 1];
        if (lastMsg) {
          broadcastToRoom(roomId, { type: 'chat:message', message: lastMsg });
        }
        break;
      }

      case 'queue:next': {
        const res = roomManager.playNext(roomId, conn.clientId, nowMs);
        if (!res.ok) {
          sendToSocket(ws, { type: 'error:notice', message: res.error });
          return;
        }
        broadcastToRoom(roomId, { type: 'queue:updated', queue: res.queue });
        if (res.playback) {
          broadcastToRoom(roomId, {
            type: 'playback:updated',
            playback: res.playback,
            serverNow: nowMs,
            actorName: res.actorName,
          });
        }
        const room = roomManager.getRoom(roomId);
        const lastMsg = room?.messages[room.messages.length - 1];
        if (lastMsg && res.playback?.isPlaying) {
          broadcastToRoom(roomId, { type: 'chat:message', message: lastMsg });
        }
        break;
      }

      case 'queue:clear': {
        const res = roomManager.clearQueue(roomId, conn.clientId, nowMs);
        if (!res.ok) {
          sendToSocket(ws, { type: 'error:notice', message: res.error });
          return;
        }
        broadcastToRoom(roomId, { type: 'queue:updated', queue: res.queue });
        const room = roomManager.getRoom(roomId);
        const lastMsg = room?.messages[room.messages.length - 1];
        if (lastMsg) {
          broadcastToRoom(roomId, { type: 'chat:message', message: lastMsg });
        }
        break;
      }

      case 'chat:send': {
        const res = roomManager.addChatMessage(roomId, conn.clientId, msg.text, nowMs);
        if (!res.ok) {
          sendToSocket(ws, { type: 'error:notice', message: res.error });
          return;
        }
        broadcastToRoom(roomId, { type: 'chat:message', message: res.message });
        break;
      }

      case 'reaction:send': {
        const reaction = roomManager.createReaction(roomId, conn.clientId, msg.emoji, nowMs);
        if (reaction) {
          broadcastToRoom(roomId, { type: 'reaction:burst', reaction });
        }
        break;
      }
    }
  });

  ws.on('close', () => {
    detachSocketFromRoom(conn);
    connections.delete(ws);
  });
});

const heartbeat = setInterval(() => {
  for (const [ws, conn] of connections.entries()) {
    if (!conn.isAlive) {
      detachSocketFromRoom(conn);
      connections.delete(ws);
      ws.terminate();
      continue;
    }
    conn.isAlive = false;
    ws.ping();
  }
}, 30_000);

wss.on('close', () => {
  clearInterval(heartbeat);
});

async function startServer() {
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    process.env.npm_lifecycle_event === 'start';

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`WatchRoom server listening on http://localhost:${PORT}`);
  });
}

startServer();
