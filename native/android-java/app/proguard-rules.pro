# Keep WatchRoom JSON & WebView bridge classes intact if minification is enabled
-keepclassmembers class com.watchroom.app.ui.YouTubePlayerBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.watchroom.app.model.** { *; }
