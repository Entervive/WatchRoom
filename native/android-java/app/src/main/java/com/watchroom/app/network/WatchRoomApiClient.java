package com.watchroom.app.network;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Handler;
import android.os.Looper;
import android.util.LruCache;
import android.widget.ImageView;

import com.watchroom.app.model.RoomModels;
import com.watchroom.app.util.YouTubeUtils;

import org.json.JSONObject;

import java.io.InputStream;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

public class WatchRoomApiClient {
    public interface HealthCallback {
        void onResult(boolean ok, long latencyMs, String message);
    }

    public interface SearchCallback {
        void onSuccess(List<RoomModels.YouTubeSearchResult> results);
        void onError(String message);
    }

    public interface VideoInfoCallback {
        void onResult(String videoId, String title, String author, double duration);
    }

    private final OkHttpClient httpClient;
    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final LruCache<String, Bitmap> thumbCache = new LruCache<>(64);

    public WatchRoomApiClient() {
        this.httpClient = new OkHttpClient.Builder()
                .connectTimeout(6, TimeUnit.SECONDS)
                .readTimeout(8, TimeUnit.SECONDS)
                .build();
    }

    public void checkHealth(String serverBaseUrl, HealthCallback callback) {
        String normalized = YouTubeUtils.normalizeServerUrl(serverBaseUrl);
        if (normalized == null) {
            mainHandler.post(() -> callback.onResult(false, 0, "Enter a valid http:// or https:// URL."));
            return;
        }
        executor.execute(() -> {
            long start = System.currentTimeMillis();
            Request req = new Request.Builder().url(normalized + "/api/health").get().build();
            try (Response resp = httpClient.newCall(req).execute()) {
                long latency = System.currentTimeMillis() - start;
                if (!resp.isSuccessful() || resp.body() == null) {
                    mainHandler.post(() -> callback.onResult(false, latency, "HTTP " + resp.code()));
                    return;
                }
                JSONObject json = new JSONObject(resp.body().string());
                boolean ok = json.optBoolean("ok", false);
                mainHandler.post(() -> callback.onResult(ok, latency, ok ? "Connected (" + latency + " ms)" : "Server not ready"));
            } catch (Exception e) {
                mainHandler.post(() -> callback.onResult(false, 0, e.getMessage() != null ? e.getMessage() : "Connection failed"));
            }
        });
    }

    public void searchYouTube(String serverBaseUrl, String query, SearchCallback callback) {
        executor.execute(() -> {
            try {
                String encoded = URLEncoder.encode(query, StandardCharsets.UTF_8.name());
                Request req = new Request.Builder()
                        .url(serverBaseUrl + "/api/youtube-search?q=" + encoded)
                        .get()
                        .build();
                try (Response resp = httpClient.newCall(req).execute()) {
                    if (resp.body() == null) {
                        mainHandler.post(() -> callback.onError("Empty response from server."));
                        return;
                    }
                    JSONObject json = new JSONObject(resp.body().string());
                    if (!resp.isSuccessful()) {
                        String err = json.optString("error", "Search failed.");
                        mainHandler.post(() -> callback.onError(err));
                        return;
                    }
                    List<RoomModels.YouTubeSearchResult> items =
                            RoomModels.YouTubeSearchResult.listFromJson(json.optJSONArray("results"));
                    mainHandler.post(() -> callback.onSuccess(items));
                }
            } catch (Exception e) {
                mainHandler.post(() -> callback.onError("Unable to reach YouTube search right now."));
            }
        });
    }

    public void fetchVideoInfo(String serverBaseUrl, String videoId, VideoInfoCallback callback) {
        executor.execute(() -> {
            String fallbackTitle = "YouTube Video (" + videoId + ")";
            String fallbackAuthor = "YouTube";
            Request req = new Request.Builder()
                    .url(serverBaseUrl + "/api/video-info?videoId=" + videoId)
                    .get()
                    .build();
            try (Response resp = httpClient.newCall(req).execute()) {
                if (resp.isSuccessful() && resp.body() != null) {
                    JSONObject json = new JSONObject(resp.body().string());
                    String title = json.optString("title", fallbackTitle);
                    String author = json.optString("author", fallbackAuthor);
                    double duration = json.optDouble("duration", 0);
                    mainHandler.post(() -> callback.onResult(videoId, title, author, duration));
                    return;
                }
            } catch (Exception ignored) {
                // Fall back cleanly
            }
            mainHandler.post(() -> callback.onResult(videoId, fallbackTitle, fallbackAuthor, 0));
        });
    }

    public void loadThumbnail(String url, ImageView target) {
        if (url == null || url.isEmpty()) {
            target.setImageDrawable(null);
            return;
        }
        target.setTag(url);
        Bitmap cached = thumbCache.get(url);
        if (cached != null) {
            target.setImageBitmap(cached);
            return;
        }
        target.setImageDrawable(null);
        executor.execute(() -> {
            Request req = new Request.Builder().url(url).get().build();
            try (Response resp = httpClient.newCall(req).execute()) {
                if (resp.isSuccessful() && resp.body() != null) {
                    try (InputStream is = resp.body().byteStream()) {
                        Bitmap bmp = BitmapFactory.decodeStream(is);
                        if (bmp != null) {
                            thumbCache.put(url, bmp);
                            mainHandler.post(() -> {
                                if (url.equals(target.getTag())) {
                                    target.setImageBitmap(bmp);
                                }
                            });
                        }
                    }
                }
            } catch (Exception ignored) {
                // Keep clean background placeholder
            }
        });
    }
}
