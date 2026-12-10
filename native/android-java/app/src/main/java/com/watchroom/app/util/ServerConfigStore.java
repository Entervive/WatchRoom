package com.watchroom.app.util;

import android.content.Context;
import android.content.SharedPreferences;

import java.util.UUID;

public class ServerConfigStore {
    public static final String DEFAULT_SERVER_URL =
            "https://ais-pre-shdcheimyb32nkimksrpj7-946489157756.europe-west2.run.app";

    private static final String PREFS_NAME = "watchroom_prefs";
    private static final String KEY_SERVER_URL = "server_url";
    private static final String KEY_ROOM_ID = "room_id";
    private static final String KEY_DISPLAY_NAME = "display_name";
    private static final String KEY_CLIENT_ID = "client_id";

    private final SharedPreferences prefs;

    public ServerConfigStore(Context context) {
        this.prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public String getServerUrl() {
        String stored = prefs.getString(KEY_SERVER_URL, DEFAULT_SERVER_URL);
        String normalized = YouTubeUtils.normalizeServerUrl(stored);
        return normalized != null ? normalized : DEFAULT_SERVER_URL;
    }

    public boolean setServerUrl(String rawUrl) {
        String normalized = YouTubeUtils.normalizeServerUrl(rawUrl);
        if (normalized == null) {
            return false;
        }
        prefs.edit().putString(KEY_SERVER_URL, normalized).apply();
        return true;
    }

    public String resetServerUrl() {
        prefs.edit().putString(KEY_SERVER_URL, DEFAULT_SERVER_URL).apply();
        return DEFAULT_SERVER_URL;
    }

    public String getRoomId() {
        return YouTubeUtils.sanitizeRoomId(prefs.getString(KEY_ROOM_ID, "main-lounge"));
    }

    public void setRoomId(String roomId) {
        prefs.edit().putString(KEY_ROOM_ID, YouTubeUtils.sanitizeRoomId(roomId)).apply();
    }

    public String getDisplayName() {
        String saved = prefs.getString(KEY_DISPLAY_NAME, null);
        if (saved != null && !saved.trim().isEmpty()) {
            return saved.trim();
        }
        int suffix = 100 + (int) (Math.random() * 900);
        String fallback = "Viewer " + suffix;
        prefs.edit().putString(KEY_DISPLAY_NAME, fallback).apply();
        return fallback;
    }

    public void setDisplayName(String displayName) {
        String cleaned = displayName == null ? "" : displayName.trim().replaceAll("\\s+", " ");
        if (cleaned.length() > 28) {
            cleaned = cleaned.substring(0, 28);
        }
        if (!cleaned.isEmpty()) {
            prefs.edit().putString(KEY_DISPLAY_NAME, cleaned).apply();
        }
    }

    public String getOrCreateClientId() {
        String existing = prefs.getString(KEY_CLIENT_ID, null);
        if (existing != null && existing.matches("^[a-zA-Z0-9_-]{4,40}$")) {
            return existing;
        }
        String generated = "android-" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        prefs.edit().putString(KEY_CLIENT_ID, generated).apply();
        return generated;
    }

    public void saveClientId(String clientId) {
        if (clientId != null && !clientId.isEmpty()) {
            prefs.edit().putString(KEY_CLIENT_ID, clientId).apply();
        }
    }
}
