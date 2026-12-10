package com.watchroom.app.ui;

import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.LayoutInflater;
import android.view.View;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;

import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.google.android.material.tabs.TabLayout;
import com.watchroom.app.R;
import com.watchroom.app.model.RoomModels;
import com.watchroom.app.network.WatchRoomApiClient;
import com.watchroom.app.network.WatchRoomSocketClient;
import com.watchroom.app.util.ServerConfigStore;
import com.watchroom.app.util.SyncMath;
import com.watchroom.app.util.YouTubeUtils;

import java.util.List;

public class MainActivity extends AppCompatActivity implements WatchRoomSocketClient.Listener {
    private static final double[] RATES = new double[]{0.5, 1.0, 1.25, 1.5, 2.0};

    private ServerConfigStore configStore;
    private WatchRoomApiClient apiClient;
    private WatchRoomSocketClient socketClient;
    private YouTubePlayerBridge playerBridge;

    private SearchResultsAdapter searchAdapter;
    private QueueAdapter queueAdapter;
    private ChatAdapter chatAdapter;
    private ParticipantsAdapter participantsAdapter;

    private String youId;
    private String hostId;
    private boolean hostLock = false;
    private long clockOffsetMs = 0;
    private String connectionLabel = "Connecting...";
    private RoomModels.PlaybackState currentPlayback = new RoomModels.PlaybackState();
    private List<RoomModels.QueueItem> currentQueue;
    private List<RoomModels.Participant> currentParticipants;

    private boolean isMuted = false;
    private boolean isScrubbing = false;
    private int lastPlayerState = -1;
    private double lastKnownYTTime = 0;
    private long suppressEventsUntilMs = 0;
    private String endedHandledForVideoId = null;

    private TextView tvRoomSlug;
    private TextView tvRoomMeta;
    private TextView tvNotice;
    private EditText etSearchQuery;
    private Button btnSearchOrQueue;
    private Button btnPlayNowLink;
    private LinearLayout searchResultsDrawer;
    private TextView tvSearchStatus;
    private LinearLayout stageEmptyOverlay;
    private TextView tvStageOverlayTitle;
    private TextView tvStageOverlaySubtitle;
    private FrameLayout reactionOverlay;
    private TextView tvTimeCurrent;
    private TextView tvTimeDuration;
    private SeekBar seekTimeline;
    private Button btnPlayPause;
    private Button btnNext;
    private Button btnSpeed;
    private Button btnMute;
    private TextView tvNowPlayingMeta;
    private LinearLayout panelQueue;
    private LinearLayout panelChat;
    private LinearLayout panelViewers;
    private RecyclerView rvChat;
    private EditText etChatInput;
    private EditText etDisplayName;
    private LinearLayout hostLockContainer;
    private Button btnToggleHostLock;
    private TabLayout tabLayoutPanels;

    private final Handler clockHandler = new Handler(Looper.getMainLooper());
    private final Runnable clockTicker = new Runnable() {
        @Override
        public void run() {
            updateClockAndDrift();
            clockHandler.postDelayed(this, 250);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        configStore = new ServerConfigStore(this);
        apiClient = new WatchRoomApiClient();
        youId = configStore.getOrCreateClientId();

        handleDeepLinkIntent(getIntent());
        bindViews();
        setupAdapters();
        setupPlayerBridge();
        setupInteractions();

        socketClient = new WatchRoomSocketClient(
                configStore.getServerUrl(),
                configStore.getRoomId(),
                configStore.getDisplayName(),
                youId,
                this
        );
        socketClient.connect();
        clockHandler.post(clockTicker);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleDeepLinkIntent(intent);
        if (socketClient != null) {
            socketClient.joinRoom(configStore.getRoomId(), configStore.getDisplayName());
        }
    }

    private void handleDeepLinkIntent(Intent intent) {
        if (intent == null || intent.getData() == null) return;
        Uri data = intent.getData();
        String roomParam = data.getQueryParameter("room");
        if (roomParam != null && !roomParam.trim().isEmpty()) {
            configStore.setRoomId(roomParam);
        }
    }

    private void bindViews() {
        tvRoomSlug = findViewById(R.id.tvRoomSlug);
        tvRoomMeta = findViewById(R.id.tvRoomMeta);
        tvNotice = findViewById(R.id.tvNotice);
        etSearchQuery = findViewById(R.id.etSearchQuery);
        btnSearchOrQueue = findViewById(R.id.btnSearchOrQueue);
        btnPlayNowLink = findViewById(R.id.btnPlayNowLink);
        searchResultsDrawer = findViewById(R.id.searchResultsDrawer);
        tvSearchStatus = findViewById(R.id.tvSearchStatus);
        stageEmptyOverlay = findViewById(R.id.stageEmptyOverlay);
        tvStageOverlayTitle = findViewById(R.id.tvStageOverlayTitle);
        tvStageOverlaySubtitle = findViewById(R.id.tvStageOverlaySubtitle);
        reactionOverlay = findViewById(R.id.reactionOverlay);
        tvTimeCurrent = findViewById(R.id.tvTimeCurrent);
        tvTimeDuration = findViewById(R.id.tvTimeDuration);
        seekTimeline = findViewById(R.id.seekTimeline);
        btnPlayPause = findViewById(R.id.btnPlayPause);
        btnNext = findViewById(R.id.btnNext);
        btnSpeed = findViewById(R.id.btnSpeed);
        btnMute = findViewById(R.id.btnMute);
        tvNowPlayingMeta = findViewById(R.id.tvNowPlayingMeta);
        panelQueue = findViewById(R.id.panelQueue);
        panelChat = findViewById(R.id.panelChat);
        panelViewers = findViewById(R.id.panelViewers);
        rvChat = findViewById(R.id.rvChat);
        etChatInput = findViewById(R.id.etChatInput);
        etDisplayName = findViewById(R.id.etDisplayName);
        hostLockContainer = findViewById(R.id.hostLockContainer);
        btnToggleHostLock = findViewById(R.id.btnToggleHostLock);
        tabLayoutPanels = findViewById(R.id.tabLayoutPanels);

        tvRoomSlug.setText("#" + configStore.getRoomId());
        etDisplayName.setText(configStore.getDisplayName());
    }

    private void setupAdapters() {
        RecyclerView rvSearch = findViewById(R.id.rvSearchResults);
        rvSearch.setLayoutManager(new LinearLayoutManager(this, LinearLayoutManager.HORIZONTAL, false));
        searchAdapter = new SearchResultsAdapter(apiClient, new SearchResultsAdapter.Listener() {
            @Override
            public void onPlayResult(RoomModels.YouTubeSearchResult item) {
                socketClient.addToQueue(item.videoId, item.title, item.author, item.duration, true);
                searchResultsDrawer.setVisibility(View.GONE);
            }

            @Override
            public void onQueueResult(RoomModels.YouTubeSearchResult item) {
                socketClient.addToQueue(item.videoId, item.title, item.author, item.duration, false);
            }
        });
        rvSearch.setAdapter(searchAdapter);

        RecyclerView rvQueue = findViewById(R.id.rvQueue);
        rvQueue.setLayoutManager(new LinearLayoutManager(this));
        queueAdapter = new QueueAdapter(apiClient, new QueueAdapter.Listener() {
            @Override
            public void onPlayItem(String itemId) {
                socketClient.playQueueItem(itemId);
            }

            @Override
            public void onRemoveItem(String itemId) {
                socketClient.removeFromQueue(itemId);
            }
        });
        rvQueue.setAdapter(queueAdapter);

        rvChat.setLayoutManager(new LinearLayoutManager(this));
        chatAdapter = new ChatAdapter();
        rvChat.setAdapter(chatAdapter);

        RecyclerView rvParticipants = findViewById(R.id.rvParticipants);
        rvParticipants.setLayoutManager(new LinearLayoutManager(this));
        participantsAdapter = new ParticipantsAdapter(targetId -> socketClient.transferHost(targetId));
        rvParticipants.setAdapter(participantsAdapter);
    }

    private void setupPlayerBridge() {
        WebView webView = findViewById(R.id.webViewYouTube);
        playerBridge = new YouTubePlayerBridge(webView, new YouTubePlayerBridge.Events() {
            @Override
            public void onPlayerReady() {
                playerBridge.setMuted(isMuted);
                reconcilePlayer();
            }

            @Override
            public void onStateChanged(int ytState, double currentTimeSec, double durationSec) {
                lastPlayerState = ytState;
                lastKnownYTTime = currentTimeSec;
                if (durationSec > 0 && currentPlayback.duration == 0) {
                    socketClient.reportDuration(durationSec);
                }
                if (ytState == 0 && currentPlayback.videoId != null && canControlPlayback()) {
                    if (!currentPlayback.videoId.equals(endedHandledForVideoId)) {
                        endedHandledForVideoId = currentPlayback.videoId;
                        socketClient.playNext();
                    }
                    return;
                }
                if (System.currentTimeMillis() < suppressEventsUntilMs || !canControlPlayback()) {
                    return;
                }
                if (ytState == 1 && !currentPlayback.isPlaying) {
                    socketClient.playAt(currentTimeSec);
                } else if (ytState == 2 && currentPlayback.isPlaying) {
                    socketClient.pauseAt(currentTimeSec);
                }
            }

            @Override
            public void onError(int errorCode) {
                stageEmptyOverlay.setVisibility(View.VISIBLE);
                tvStageOverlayTitle.setText("Video unavailable in embed");
                tvStageOverlaySubtitle.setText("Error code " + errorCode + ". Try another video or watch on YouTube.");
            }
        });
    }

    private void setupInteractions() {
        findViewById(R.id.btnServerSettings).setOnClickListener(v -> showServerSettingsDialog());
        findViewById(R.id.btnShareInvite).setOnClickListener(v -> shareRoomInvite());
        findViewById(R.id.tvRoomSlug).setOnClickListener(v -> showRoomSwitcherDialog());
        findViewById(R.id.tvSwitchRoom).setOnClickListener(v -> showRoomSwitcherDialog());
        findViewById(R.id.btnCloseSearch).setOnClickListener(v -> searchResultsDrawer.setVisibility(View.GONE));

        etSearchQuery.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) {}
            @Override
            public void afterTextChanged(Editable s) {
                String detected = YouTubeUtils.extractYouTubeVideoId(s.toString());
                if (detected != null) {
                    btnSearchOrQueue.setText("Queue");
                    btnPlayNowLink.setVisibility(View.VISIBLE);
                } else {
                    btnSearchOrQueue.setText("Search");
                    btnPlayNowLink.setVisibility(View.GONE);
                }
            }
        });

        btnSearchOrQueue.setOnClickListener(v -> handleSearchOrQueue(false));
        btnPlayNowLink.setOnClickListener(v -> handleSearchOrQueue(true));

        btnPlayPause.setOnClickListener(v -> togglePlayPause());
        btnNext.setOnClickListener(v -> socketClient.playNext());
        btnSpeed.setOnClickListener(v -> cyclePlaybackRate());
        btnMute.setOnClickListener(v -> {
            isMuted = !isMuted;
            btnMute.setText(isMuted ? "Muted" : "Audio");
            playerBridge.setMuted(isMuted);
        });
        findViewById(R.id.btnResync).setOnClickListener(v -> socketClient.sendSyncPing());

        findViewById(R.id.btnReactFire).setOnClickListener(v -> socketClient.sendReaction("🔥"));
        findViewById(R.id.btnReactClap).setOnClickListener(v -> socketClient.sendReaction("👏"));
        findViewById(R.id.btnReactLaugh).setOnClickListener(v -> socketClient.sendReaction("😂"));
        findViewById(R.id.btnReactHeart).setOnClickListener(v -> socketClient.sendReaction("❤️"));

        seekTimeline.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar seekBar, int progress, boolean fromUser) {
                if (fromUser) {
                    tvTimeCurrent.setText(SyncMath.formatTimestamp(progress));
                }
            }

            @Override
            public void onStartTrackingTouch(SeekBar seekBar) {
                isScrubbing = true;
            }

            @Override
            public void onStopTrackingTouch(SeekBar seekBar) {
                isScrubbing = false;
                if (canControlPlayback() && currentPlayback.videoId != null) {
                    double target = seekBar.getProgress();
                    suppressEventsUntilMs = System.currentTimeMillis() + 700;
                    playerBridge.seekTo(target);
                    lastKnownYTTime = target;
                    socketClient.seekTo(target);
                }
            }
        });

        tabLayoutPanels.addTab(tabLayoutPanels.newTab().setText("Queue (0)"));
        tabLayoutPanels.addTab(tabLayoutPanels.newTab().setText("Chat"));
        tabLayoutPanels.addTab(tabLayoutPanels.newTab().setText("Viewers (0)"));
        tabLayoutPanels.addOnTabSelectedListener(new TabLayout.OnTabSelectedListener() {
            @Override
            public void onTabSelected(TabLayout.Tab tab) {
                int pos = tab.getPosition();
                panelQueue.setVisibility(pos == 0 ? View.VISIBLE : View.GONE);
                panelChat.setVisibility(pos == 1 ? View.VISIBLE : View.GONE);
                panelViewers.setVisibility(pos == 2 ? View.VISIBLE : View.GONE);
            }
            @Override public void onTabUnselected(TabLayout.Tab tab) {}
            @Override public void onTabReselected(TabLayout.Tab tab) {}
        });

        findViewById(R.id.btnSendChat).setOnClickListener(v -> {
            String text = etChatInput.getText().toString().trim();
            if (!text.isEmpty()) {
                socketClient.sendChat(text);
                etChatInput.setText("");
            }
        });

        findViewById(R.id.btnSaveName).setOnClickListener(v -> {
            String nextName = etDisplayName.getText().toString().trim();
            if (!nextName.isEmpty()) {
                configStore.setDisplayName(nextName);
                socketClient.renameSelf(nextName);
            }
        });

        btnToggleHostLock.setOnClickListener(v -> socketClient.toggleHostLock(!hostLock));
    }

    private void handleSearchOrQueue(boolean playNow) {
        String raw = etSearchQuery.getText().toString().trim();
        if (raw.isEmpty()) {
            onNotice("Enter a search term or paste a YouTube link.");
            return;
        }
        String videoId = YouTubeUtils.extractYouTubeVideoId(raw);
        if (videoId != null) {
            apiClient.fetchVideoInfo(configStore.getServerUrl(), videoId, (id, title, author, duration) -> {
                socketClient.addToQueue(id, title, author, duration, playNow);
                etSearchQuery.setText("");
            });
            return;
        }

        searchResultsDrawer.setVisibility(View.VISIBLE);
        tvSearchStatus.setText("Searching YouTube for \"" + raw + "\"...");
        apiClient.searchYouTube(configStore.getServerUrl(), raw, new WatchRoomApiClient.SearchCallback() {
            @Override
            public void onSuccess(List<RoomModels.YouTubeSearchResult> results) {
                tvSearchStatus.setText("Results for \"" + raw + "\" · " + results.size());
                searchAdapter.update(results, canControlPlayback());
            }

            @Override
            public void onError(String message) {
                tvSearchStatus.setText(message);
                searchAdapter.update(null, canControlPlayback());
            }
        });
    }

    private void togglePlayPause() {
        if (!canControlPlayback() || currentPlayback.videoId == null) return;
        double nowMs = System.currentTimeMillis() + clockOffsetMs;
        double effective = SyncMath.computeEffectiveTime(currentPlayback, nowMs);
        suppressEventsUntilMs = System.currentTimeMillis() + 700;
        if (currentPlayback.isPlaying) {
            playerBridge.pause();
            socketClient.pauseAt(effective);
        } else {
            playerBridge.play();
            socketClient.playAt(effective);
        }
    }

    private void cyclePlaybackRate() {
        if (!canControlPlayback() || currentPlayback.videoId == null) return;
        int nextIdx = 1;
        for (int i = 0; i < RATES.length; i++) {
            if (Math.abs(RATES[i] - currentPlayback.playbackRate) < 0.05) {
                nextIdx = (i + 1) % RATES.length;
                break;
            }
        }
        double nextRate = RATES[nextIdx];
        double nowMs = System.currentTimeMillis() + clockOffsetMs;
        double effective = SyncMath.computeEffectiveTime(currentPlayback, nowMs);
        socketClient.setPlaybackRate(nextRate, effective);
    }

    private void showRoomSwitcherDialog() {
        View view = LayoutInflater.from(this).inflate(R.layout.dialog_room_switcher, null);
        EditText etRoomSlug = view.findViewById(R.id.etRoomSlug);
        etRoomSlug.setText(configStore.getRoomId());

        new AlertDialog.Builder(this)
                .setTitle("Switch Watch Room")
                .setView(view)
                .setPositiveButton("Join Room", (d, w) -> {
                    String next = YouTubeUtils.sanitizeRoomId(etRoomSlug.getText().toString());
                    configStore.setRoomId(next);
                    tvRoomSlug.setText("#" + next);
                    socketClient.joinRoom(next, configStore.getDisplayName());
                })
                .setNegativeButton("Cancel", null)
                .show();
    }

    private void showServerSettingsDialog() {
        View view = LayoutInflater.from(this).inflate(R.layout.dialog_server_settings, null);
        EditText etUrl = view.findViewById(R.id.etServerUrl);
        TextView tvResult = view.findViewById(R.id.tvServerTestResult);
        Button btnTest = view.findViewById(R.id.btnTestServer);
        Button btnReset = view.findViewById(R.id.btnResetServer);

        etUrl.setText(configStore.getServerUrl());

        btnTest.setOnClickListener(v -> {
            tvResult.setVisibility(View.VISIBLE);
            tvResult.setTextColor(Color.parseColor("#9BA3B0"));
            tvResult.setText("Checking /api/health...");
            apiClient.checkHealth(etUrl.getText().toString(), (ok, latencyMs, message) -> {
                tvResult.setTextColor(Color.parseColor(ok ? "#34D399" : "#FB7185"));
                tvResult.setText(message);
            });
        });

        btnReset.setOnClickListener(v -> {
            String def = configStore.resetServerUrl();
            etUrl.setText(def);
            tvResult.setVisibility(View.VISIBLE);
            tvResult.setTextColor(Color.parseColor("#34D399"));
            tvResult.setText("Restored default live server URL.");
        });

        new AlertDialog.Builder(this)
                .setTitle("Server Settings")
                .setView(view)
                .setPositiveButton("Save & Connect", (d, w) -> {
                    if (configStore.setServerUrl(etUrl.getText().toString())) {
                        socketClient.updateConnectionTarget(
                                configStore.getServerUrl(),
                                configStore.getRoomId(),
                                configStore.getDisplayName()
                        );
                    } else {
                        onNotice("Enter a valid http:// or https:// server URL.");
                    }
                })
                .setNegativeButton("Cancel", null)
                .show();
    }

    private void shareRoomInvite() {
        String link = configStore.getServerUrl() + "/?room=" + configStore.getRoomId();
        Intent share = new Intent(Intent.ACTION_SEND);
        share.setType("text/plain");
        share.putExtra(Intent.EXTRA_TEXT, link);
        startActivity(Intent.createChooser(share, "Share WatchRoom Invite"));
    }

    private boolean isHost() {
        return hostId != null && hostId.equals(youId);
    }

    private boolean canControlPlayback() {
        return !hostLock || isHost();
    }

    private void reconcilePlayer() {
        if (currentPlayback.videoId == null || currentPlayback.videoId.isEmpty()) {
            stageEmptyOverlay.setVisibility(View.VISIBLE);
            tvStageOverlayTitle.setText(R.string.ready_title);
            tvStageOverlaySubtitle.setText(R.string.ready_subtitle);
            return;
        }
        stageEmptyOverlay.setVisibility(View.GONE);

        if (!playerBridge.isReady() && playerBridge.getLoadedVideoId() == null) {
            playerBridge.initialize(configStore.getServerUrl(), currentPlayback.videoId);
            return;
        }
        if (!playerBridge.isReady()) {
            return;
        }

        double nowMs = System.currentTimeMillis() + clockOffsetMs;
        double expected = SyncMath.computeEffectiveTime(currentPlayback, nowMs);
        suppressEventsUntilMs = System.currentTimeMillis() + 900;

        if (!currentPlayback.videoId.equals(playerBridge.getLoadedVideoId())) {
            endedHandledForVideoId = null;
            playerBridge.loadVideo(currentPlayback.videoId, expected, currentPlayback.isPlaying);
            playerBridge.setPlaybackRate(currentPlayback.playbackRate);
            lastKnownYTTime = expected;
            return;
        }

        playerBridge.setPlaybackRate(currentPlayback.playbackRate);
        if (SyncMath.shouldCorrectDrift(lastKnownYTTime, expected, 1.8)) {
            playerBridge.seekTo(expected);
            lastKnownYTTime = expected;
        }
        if (currentPlayback.isPlaying && lastPlayerState != 1 && lastPlayerState != 3) {
            playerBridge.play();
        } else if (!currentPlayback.isPlaying && lastPlayerState == 1) {
            playerBridge.pause();
        }
    }

    private void updateClockAndDrift() {
        double nowMs = System.currentTimeMillis() + clockOffsetMs;
        double expected = SyncMath.computeEffectiveTime(currentPlayback, nowMs);
        if (!isScrubbing) {
            tvTimeCurrent.setText(SyncMath.formatTimestamp(expected));
            int max = (int) Math.max(currentPlayback.duration, Math.max(Math.ceil(expected), 100));
            seekTimeline.setMax(max);
            seekTimeline.setProgress((int) Math.floor(expected));
        }

        if (playerBridge.isReady() && currentPlayback.isPlaying && currentPlayback.videoId != null) {
            if (SyncMath.shouldCorrectDrift(lastKnownYTTime, expected, 2.2)) {
                suppressEventsUntilMs = System.currentTimeMillis() + 700;
                playerBridge.seekTo(expected);
                lastKnownYTTime = expected;
            } else {
                lastKnownYTTime += 0.25 * currentPlayback.playbackRate;
            }
        }
    }

    private void refreshControlsUI() {
        boolean hasVideo = currentPlayback.videoId != null && !currentPlayback.videoId.isEmpty();
        btnPlayPause.setText(currentPlayback.isPlaying ? "Pause" : "Play");
        btnPlayPause.setEnabled(hasVideo && canControlPlayback());
        btnNext.setEnabled(currentQueue != null && !currentQueue.isEmpty() && canControlPlayback());
        btnSpeed.setText(currentPlayback.playbackRate + "x");
        btnSpeed.setEnabled(hasVideo && canControlPlayback());
        seekTimeline.setEnabled(hasVideo && canControlPlayback());
        tvTimeDuration.setText(currentPlayback.duration > 0 ? SyncMath.formatTimestamp(currentPlayback.duration) : "LIVE");
        tvNowPlayingMeta.setText(currentPlayback.title + (hostLock ? " · Host-only controls" : ""));

        int viewerCount = currentParticipants == null ? 0 : currentParticipants.size();
        tvRoomMeta.setText(viewerCount + (viewerCount == 1 ? " viewer" : " viewers") + " · " + connectionLabel);

        hostLockContainer.setVisibility(isHost() ? View.VISIBLE : View.GONE);
        btnToggleHostLock.setText(hostLock ? "Locked" : "Shared");
    }

    // MARK: - Socket Listener

    @Override
    public void onConnectionStateChanged(String stateLabel) {
        connectionLabel = stateLabel;
        refreshControlsUI();
    }

    @Override
    public void onRoomState(RoomModels.RoomSnapshot snapshot, String assignedId, long clockOffsetMs) {
        this.youId = assignedId;
        this.configStore.saveClientId(assignedId);
        this.configStore.setRoomId(snapshot.roomId);
        this.hostId = snapshot.hostId;
        this.hostLock = snapshot.hostLock;
        this.clockOffsetMs = clockOffsetMs;
        this.currentPlayback = snapshot.playback;
        this.currentQueue = snapshot.queue;
        this.currentParticipants = snapshot.participants;

        tvRoomSlug.setText("#" + snapshot.roomId);
        queueAdapter.update(snapshot.queue, canControlPlayback());
        chatAdapter.setMessages(snapshot.messages);
        participantsAdapter.update(snapshot.participants, youId, isHost());
        TabLayout.Tab qTab = tabLayoutPanels.getTabAt(0);
        if (qTab != null) qTab.setText("Queue (" + snapshot.queue.size() + ")");
        TabLayout.Tab vTab = tabLayoutPanels.getTabAt(2);
        if (vTab != null) vTab.setText("Viewers (" + snapshot.participants.size() + ")");

        reconcilePlayer();
        refreshControlsUI();
    }

    @Override
    public void onPlaybackUpdated(RoomModels.PlaybackState playback) {
        this.currentPlayback = playback;
        reconcilePlayer();
        refreshControlsUI();
    }

    @Override
    public void onQueueUpdated(List<RoomModels.QueueItem> queue) {
        this.currentQueue = queue;
        queueAdapter.update(queue, canControlPlayback());
        TabLayout.Tab qTab = tabLayoutPanels.getTabAt(0);
        if (qTab != null) qTab.setText("Queue (" + queue.size() + ")");
        refreshControlsUI();
    }

    @Override
    public void onParticipantsUpdated(List<RoomModels.Participant> participants, String hostId, boolean hostLock) {
        this.currentParticipants = participants;
        this.hostId = hostId;
        this.hostLock = hostLock;
        participantsAdapter.update(participants, youId, isHost());
        queueAdapter.update(currentQueue, canControlPlayback());
        TabLayout.Tab vTab = tabLayoutPanels.getTabAt(2);
        if (vTab != null) vTab.setText("Viewers (" + participants.size() + ")");
        refreshControlsUI();
    }

    @Override
    public void onChatMessage(RoomModels.ChatMessage message) {
        chatAdapter.addMessage(message);
        rvChat.scrollToPosition(Math.max(0, chatAdapter.getItemCount() - 1));
    }

    @Override
    public void onReactionBurst(String emoji, String senderName, double xPercent) {
        TextView badge = new TextView(this);
        badge.setText(emoji + " " + senderName);
        badge.setTextColor(Color.WHITE);
        badge.setTextSize(14f);
        badge.setPadding(16, 8, 16, 8);
        badge.setBackgroundColor(Color.argb(180, 11, 13, 16));
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT
        );
        int width = Math.max(1, reactionOverlay.getWidth());
        params.leftMargin = (int) Math.max(12, Math.min(width - 140, width * (xPercent / 100.0)));
        params.topMargin = Math.max(20, reactionOverlay.getHeight() / 2);
        reactionOverlay.addView(badge, params);
        badge.animate().translationYBy(-90f).alpha(0f).setDuration(2000)
                .withEndAction(() -> reactionOverlay.removeView(badge)).start();
    }

    @Override
    public void onNotice(String message) {
        tvNotice.setText(message);
        tvNotice.setVisibility(View.VISIBLE);
        clockHandler.postDelayed(() -> tvNotice.setVisibility(View.GONE), 4000);
    }

    @Override
    protected void onDestroy() {
        clockHandler.removeCallbacks(clockTicker);
        if (socketClient != null) {
            socketClient.dispose();
        }
        super.onDestroy();
    }
}
