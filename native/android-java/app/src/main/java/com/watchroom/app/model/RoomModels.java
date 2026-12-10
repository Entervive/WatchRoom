package com.watchroom.app.model;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

public final class RoomModels {
    private RoomModels() {}

    public static class PlaybackState {
        public String videoId;
        public String title = "Ready to watch together";
        public String author = "";
        public double duration = 0;
        public boolean isPlaying = false;
        public double currentTime = 0;
        public double lastUpdatedAt = System.currentTimeMillis();
        public double playbackRate = 1.0;

        public static PlaybackState fromJson(JSONObject obj) {
            PlaybackState p = new PlaybackState();
            if (obj == null) {
                return p;
            }
            p.videoId = obj.isNull("videoId") ? null : obj.optString("videoId", null);
            p.title = obj.optString("title", "Ready to watch together");
            p.author = obj.optString("author", "");
            p.duration = obj.optDouble("duration", 0);
            p.isPlaying = obj.optBoolean("isPlaying", false);
            p.currentTime = obj.optDouble("currentTime", 0);
            p.lastUpdatedAt = obj.optDouble("lastUpdatedAt", System.currentTimeMillis());
            p.playbackRate = obj.optDouble("playbackRate", 1.0);
            return p;
        }
    }

    public static class QueueItem {
        public String id;
        public String videoId;
        public String title;
        public String author;
        public String thumbnailUrl;
        public double duration;
        public String addedBy;

        public static List<QueueItem> listFromJson(JSONArray arr) {
            List<QueueItem> list = new ArrayList<>();
            if (arr == null) return list;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                QueueItem item = new QueueItem();
                item.id = o.optString("id");
                item.videoId = o.optString("videoId");
                item.title = o.optString("title");
                item.author = o.optString("author");
                item.thumbnailUrl = o.optString("thumbnailUrl");
                item.duration = o.optDouble("duration", 0);
                item.addedBy = o.optString("addedBy");
                list.add(item);
            }
            return list;
        }
    }

    public static class Participant {
        public String id;
        public String name;
        public String color;
        public boolean isHost;

        public static List<Participant> listFromJson(JSONArray arr) {
            List<Participant> list = new ArrayList<>();
            if (arr == null) return list;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                Participant p = new Participant();
                p.id = o.optString("id");
                p.name = o.optString("name");
                p.color = o.optString("color", "#E11D48");
                p.isHost = o.optBoolean("isHost", false);
                list.add(p);
            }
            return list;
        }
    }

    public static class ChatMessage {
        public String id;
        public String senderName;
        public String senderColor;
        public String text;
        public long timestamp;
        public String kind;

        public static ChatMessage fromJson(JSONObject o) {
            ChatMessage m = new ChatMessage();
            m.id = o.optString("id");
            m.senderName = o.optString("senderName");
            m.senderColor = o.optString("senderColor", "#F1F5F9");
            m.text = o.optString("text");
            m.timestamp = o.optLong("timestamp", System.currentTimeMillis());
            m.kind = o.optString("kind", "chat");
            return m;
        }

        public static List<ChatMessage> listFromJson(JSONArray arr) {
            List<ChatMessage> list = new ArrayList<>();
            if (arr == null) return list;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o != null) list.add(fromJson(o));
            }
            return list;
        }
    }

    public static class YouTubeSearchResult {
        public String videoId;
        public String title;
        public String author;
        public double duration;
        public String durationText;
        public String viewCountText;

        public static List<YouTubeSearchResult> listFromJson(JSONArray arr) {
            List<YouTubeSearchResult> list = new ArrayList<>();
            if (arr == null) return list;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                YouTubeSearchResult item = new YouTubeSearchResult();
                item.videoId = o.optString("videoId");
                item.title = o.optString("title");
                item.author = o.optString("author");
                item.duration = o.optDouble("duration", 0);
                item.durationText = o.optString("durationText", "");
                item.viewCountText = o.optString("viewCountText", "");
                list.add(item);
            }
            return list;
        }
    }

    public static class RoomSnapshot {
        public String roomId = "main-lounge";
        public String hostId;
        public boolean hostLock;
        public PlaybackState playback = new PlaybackState();
        public List<QueueItem> queue = new ArrayList<>();
        public List<Participant> participants = new ArrayList<>();
        public List<ChatMessage> messages = new ArrayList<>();
    }
}
