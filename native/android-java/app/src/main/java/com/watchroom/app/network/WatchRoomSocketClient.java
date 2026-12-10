package com.watchroom.app.network;

import android.os.Handler;
import android.os.Looper;

import com.watchroom.app.model.RoomModels;
import com.watchroom.app.util.SyncMath;
import com.watchroom.app.util.YouTubeUtils;

import org.json.JSONObject;

import java.util.List;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

public class WatchRoomSocketClient {
    public interface Listener {
        void onConnectionStateChanged(String stateLabel);
        void onRoomState(RoomModels.RoomSnapshot snapshot, String youId, long clockOffsetMs);
        void onPlaybackUpdated(RoomModels.PlaybackState playback);
        void onQueueUpdated(List<RoomModels.QueueItem> queue);
        void onParticipantsUpdated(List<RoomModels.Participant> participants, String hostId, boolean hostLock);
        void onChatMessage(RoomModels.ChatMessage message);
        void onReactionBurst(String emoji, String senderName, double xPercent);
        void onNotice(String message);
    }

    private final OkHttpClient client;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Listener listener;

    private WebSocket socket;
    private String serverBaseUrl;
    private String roomId;
    private String displayName;
    private String clientId;
    private int reconnectAttempt = 0;
    private boolean disposed = false;

    private final Runnable pingTask = new Runnable() {
        @Override
        public void run() {
            sendSyncPing();
            mainHandler.postDelayed(this, 15_000);
        }
    };

    private final Runnable reconnectTask = this::openSocket;

    public WatchRoomSocketClient(
            String serverBaseUrl,
            String roomId,
            String displayName,
            String clientId,
            Listener listener
    ) {
        this.serverBaseUrl = serverBaseUrl;
        this.roomId = roomId;
        this.displayName = displayName;
        this.clientId = clientId;
        this.listener = listener;
        this.client = new OkHttpClient.Builder()
                .pingInterval(25, TimeUnit.SECONDS)
                .build();
    }

    public void connect() {
        disposed = false;
        reconnectAttempt = 0;
        openSocket();
    }

    public void updateConnectionTarget(String nextServerBaseUrl, String nextRoomId, String nextDisplayName) {
        this.serverBaseUrl = nextServerBaseUrl;
        this.roomId = nextRoomId;
        this.displayName = nextDisplayName;
        reconnectAttempt = 0;
        closeSocketOnly();
        openSocket();
    }

    public void dispose() {
        disposed = true;
        mainHandler.removeCallbacks(pingTask);
        mainHandler.removeCallbacks(reconnectTask);
        closeSocketOnly();
    }

    private void closeSocketOnly() {
        mainHandler.removeCallbacks(pingTask);
        if (socket != null) {
            socket.close(1000, "Client closing");
            socket = null;
        }
    }

    private void openSocket() {
        if (disposed) return;
        String wsUrl = YouTubeUtils.toWebSocketUrl(serverBaseUrl);
        if (wsUrl == null) {
            mainHandler.post(() -> listener.onConnectionStateChanged("Invalid URL"));
            return;
        }
        mainHandler.post(() -> listener.onConnectionStateChanged(reconnectAttempt == 0 ? "Connecting..." : "Reconnecting..."));

        Request req = new Request.Builder().url(wsUrl).build();
        socket = client.newWebSocket(req, new WebSocketListener() {
            @Override
            public void onOpen(WebSocket webSocket, Response response) {
                reconnectAttempt = 0;
                mainHandler.post(() -> {
                    listener.onConnectionStateChanged("Live sync active");
                    joinRoom(roomId, displayName);
                    mainHandler.removeCallbacks(pingTask);
                    mainHandler.postDelayed(pingTask, 15_000);
                });
            }

            @Override
            public void onMessage(WebSocket webSocket, String text) {
                handleMessage(text);
            }

            @Override
            public void onFailure(WebSocket webSocket, Throwable t, Response response) {
                scheduleReconnect();
            }

            @Override
            public void onClosed(WebSocket webSocket, int code, String reason) {
                scheduleReconnect();
            }
        });
    }

    private void scheduleReconnect() {
        if (disposed) return;
        mainHandler.removeCallbacks(pingTask);
        long delayMs = Math.min((long) (1000 * Math.pow(2, reconnectAttempt)), 8000L);
        reconnectAttempt += 1;
        mainHandler.post(() -> {
            listener.onConnectionStateChanged("Reconnecting...");
            mainHandler.removeCallbacks(reconnectTask);
            mainHandler.postDelayed(reconnectTask, delayMs);
        });
    }

    private void handleMessage(String raw) {
        try {
            JSONObject msg = new JSONObject(raw);
            String type = msg.optString("type");
            long recvMs = System.currentTimeMillis();

            switch (type) {
                case "room:state": {
                    JSONObject stateJson = msg.optJSONObject("state");
                    if (stateJson == null) return;
                    RoomModels.RoomSnapshot snapshot = new RoomModels.RoomSnapshot();
                    snapshot.roomId = stateJson.optString("roomId", roomId);
                    snapshot.hostId = stateJson.isNull("hostId") ? null : stateJson.optString("hostId", null);
                    snapshot.hostLock = stateJson.optBoolean("hostLock", false);
                    snapshot.playback = RoomModels.PlaybackState.fromJson(stateJson.optJSONObject("playback"));
                    snapshot.queue = RoomModels.QueueItem.listFromJson(stateJson.optJSONArray("queue"));
                    snapshot.participants = RoomModels.Participant.listFromJson(stateJson.optJSONArray("participants"));
                    snapshot.messages = RoomModels.ChatMessage.listFromJson(stateJson.optJSONArray("messages"));

                    String assignedId = msg.optString("youId", clientId);
                    this.clientId = assignedId;
                    long offset = 0;
                    if (msg.has("clientSendMs") && msg.has("serverNow")) {
                        offset = SyncMath.estimateClockOffset(msg.optLong("clientSendMs"), msg.optLong("serverNow"), recvMs);
                    }
                    long finalOffset = offset;
                    mainHandler.post(() -> listener.onRoomState(snapshot, assignedId, finalOffset));
                    break;
                }
                case "playback:updated": {
                    RoomModels.PlaybackState playback = RoomModels.PlaybackState.fromJson(msg.optJSONObject("playback"));
                    mainHandler.post(() -> listener.onPlaybackUpdated(playback));
                    break;
                }
                case "queue:updated": {
                    List<RoomModels.QueueItem> queue = RoomModels.QueueItem.listFromJson(msg.optJSONArray("queue"));
                    mainHandler.post(() -> listener.onQueueUpdated(queue));
                    break;
                }
                case "participants:updated": {
                    List<RoomModels.Participant> list = RoomModels.Participant.listFromJson(msg.optJSONArray("participants"));
                    String hostId = msg.isNull("hostId") ? null : msg.optString("hostId", null);
                    boolean hostLock = msg.optBoolean("hostLock", false);
                    mainHandler.post(() -> listener.onParticipantsUpdated(list, hostId, hostLock));
                    break;
                }
                case "chat:message": {
                    JSONObject m = msg.optJSONObject("message");
                    if (m != null) {
                        RoomModels.ChatMessage chat = RoomModels.ChatMessage.fromJson(m);
                        mainHandler.post(() -> listener.onChatMessage(chat));
                    }
                    break;
                }
                case "reaction:burst": {
                    JSONObject r = msg.optJSONObject("reaction");
                    if (r != null) {
                        String emoji = r.optString("emoji", "🔥");
                        String sender = r.optString("senderName", "");
                        double x = r.optDouble("xPercent", 50);
                        mainHandler.post(() -> listener.onReactionBurst(emoji, sender, x));
                    }
                    break;
                }
                case "sync:pong": {
                    RoomModels.PlaybackState playback = RoomModels.PlaybackState.fromJson(msg.optJSONObject("playback"));
                    mainHandler.post(() -> listener.onPlaybackUpdated(playback));
                    break;
                }
                case "error:notice": {
                    String notice = msg.optString("message", "");
                    if (!notice.isEmpty()) {
                        mainHandler.post(() -> listener.onNotice(notice));
                    }
                    break;
                }
            }
        } catch (Exception ignored) {
            // Ignore malformed payload
        }
    }

    public void joinRoom(String targetRoomId, String name) {
        this.roomId = YouTubeUtils.sanitizeRoomId(targetRoomId);
        this.displayName = name;
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", "room:join");
            obj.put("roomId", this.roomId);
            obj.put("name", name);
            obj.put("clientId", clientId);
            obj.put("clientSendMs", System.currentTimeMillis());
            send(obj);
        } catch (Exception ignored) {}
    }

    public void sendSyncPing() {
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", "sync:ping");
            obj.put("clientSendMs", System.currentTimeMillis());
            send(obj);
        } catch (Exception ignored) {}
    }

    public void playAt(double currentTime) {
        sendSimplePlayback("playback:play", currentTime);
    }

    public void pauseAt(double currentTime) {
        sendSimplePlayback("playback:pause", currentTime);
    }

    public void seekTo(double currentTime) {
        sendSimplePlayback("playback:seek", currentTime);
    }

    private void sendSimplePlayback(String type, double currentTime) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", type);
            obj.put("currentTime", currentTime);
            send(obj);
        } catch (Exception ignored) {}
    }

    public void setPlaybackRate(double rate, double currentTime) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", "playback:rate");
            obj.put("playbackRate", rate);
            obj.put("currentTime", currentTime);
            send(obj);
        } catch (Exception ignored) {}
    }

    public void reportDuration(double duration) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", "playback:duration");
            obj.put("duration", duration);
            send(obj);
        } catch (Exception ignored) {}
    }

    public void addToQueue(String videoId, String title, String author, double duration, boolean playNow) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", "queue:add");
            obj.put("videoId", videoId);
            obj.put("title", title);
            obj.put("author", author);
            obj.put("duration", duration);
            obj.put("playNow", playNow);
            send(obj);
        } catch (Exception ignored) {}
    }

    public void removeFromQueue(String itemId) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", "queue:remove");
            obj.put("itemId", itemId);
            send(obj);
        } catch (Exception ignored) {}
    }

    public void playQueueItem(String itemId) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", "queue:playItem");
            obj.put("itemId", itemId);
            send(obj);
        } catch (Exception ignored) {}
    }

    public void playNext() {
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", "queue:next");
            send(obj);
        } catch (Exception ignored) {}
    }

    public void sendChat(String text) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", "chat:send");
            obj.put("text", text);
            send(obj);
        } catch (Exception ignored) {}
    }

    public void sendReaction(String emoji) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", "reaction:send");
            obj.put("emoji", emoji);
            send(obj);
        } catch (Exception ignored) {}
    }

    public void renameSelf(String nextName) {
        this.displayName = nextName;
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", "participant:rename");
            obj.put("name", nextName);
            send(obj);
        } catch (Exception ignored) {}
    }

    public void toggleHostLock(boolean locked) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", "host:toggleLock");
            obj.put("hostLock", locked);
            send(obj);
        } catch (Exception ignored) {}
    }

    public void transferHost(String targetId) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", "host:transfer");
            obj.put("targetId", targetId);
            send(obj);
        } catch (Exception ignored) {}
    }

    private void send(JSONObject obj) {
        if (socket != null) {
            socket.send(obj.toString());
        }
    }
}
