package com.watchroom.app.ui;

import android.annotation.SuppressLint;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;

public class YouTubePlayerBridge {
    public interface Events {
        void onPlayerReady();
        void onStateChanged(int ytState, double currentTimeSec, double durationSec);
        void onError(int errorCode);
    }

    private final WebView webView;
    private final Events events;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private boolean ready = false;
    private String loadedVideoId = null;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    public YouTubePlayerBridge(WebView webView, Events events) {
        this.webView = webView;
        this.events = events;

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.setWebChromeClient(new WebChromeClient());
        webView.setBackgroundColor(0xFF07090C);
        webView.addJavascriptInterface(this, "AndroidYouTube");
    }

    public void initialize(String serverOrigin, String initialVideoId) {
        ready = false;
        loadedVideoId = initialVideoId;
        String safeId = initialVideoId == null ? "" : initialVideoId.replace("'", "");
        String safeOrigin = serverOrigin.replace("'", "");

        String html = "<!doctype html><html><head>"
                + "<meta name='viewport' content='width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no'>"
                + "<style>html,body,#player{margin:0;padding:0;width:100%;height:100%;background:#07090C;overflow:hidden;}</style>"
                + "</head><body><div id='player'></div>"
                + "<script src='https://www.youtube.com/iframe_api'></script>"
                + "<script>"
                + "function onYouTubeIframeAPIReady() {"
                + "  window.wrPlayer = new YT.Player('player', {"
                + "    videoId: '" + safeId + "',"
                + "    playerVars: { autoplay: 0, controls: 1, enablejsapi: 1, modestbranding: 1, playsinline: 1, rel: 0, origin: '" + safeOrigin + "' },"
                + "    events: {"
                + "      onReady: function(){ AndroidYouTube.postReady(); },"
                + "      onStateChange: function(ev){"
                + "        var t = 0, d = 0;"
                + "        try { t = ev.target.getCurrentTime() || 0; d = ev.target.getDuration() || 0; } catch(e) {}"
                + "        AndroidYouTube.postState(ev.data, t, d);"
                + "      },"
                + "      onError: function(ev){ AndroidYouTube.postError(ev.data); }"
                + "    }"
                + "  });"
                + "}"
                + "</script></body></html>";

        webView.loadDataWithBaseURL(serverOrigin, html, "text/html", "UTF-8", null);
    }

    public boolean isReady() {
        return ready;
    }

    public String getLoadedVideoId() {
        return loadedVideoId;
    }

    public void loadVideo(String videoId, double startSeconds, boolean autoplay) {
        loadedVideoId = videoId;
        String safeId = videoId.replace("'", "");
        if (autoplay) {
            eval("window.wrPlayer && window.wrPlayer.loadVideoById({videoId:'" + safeId + "',startSeconds:" + startSeconds + "});");
        } else {
            eval("window.wrPlayer && window.wrPlayer.cueVideoById({videoId:'" + safeId + "',startSeconds:" + startSeconds + "});");
        }
    }

    public void play() {
        eval("window.wrPlayer && window.wrPlayer.playVideo();");
    }

    public void pause() {
        eval("window.wrPlayer && window.wrPlayer.pauseVideo();");
    }

    public void seekTo(double seconds) {
        eval("window.wrPlayer && window.wrPlayer.seekTo(" + seconds + ", true);");
    }

    public void setPlaybackRate(double rate) {
        eval("window.wrPlayer && window.wrPlayer.setPlaybackRate(" + rate + ");");
    }

    public void setMuted(boolean muted) {
        eval(muted ? "window.wrPlayer && window.wrPlayer.mute();" : "window.wrPlayer && window.wrPlayer.unMute();");
    }

    private void eval(String js) {
        mainHandler.post(() -> webView.evaluateJavascript(js, null));
    }

    @JavascriptInterface
    public void postReady() {
        mainHandler.post(() -> {
            ready = true;
            events.onPlayerReady();
        });
    }

    @JavascriptInterface
    public void postState(int state, double time, double duration) {
        mainHandler.post(() -> events.onStateChanged(state, time, duration));
    }

    @JavascriptInterface
    public void postError(int code) {
        mainHandler.post(() -> events.onError(code));
    }
}
