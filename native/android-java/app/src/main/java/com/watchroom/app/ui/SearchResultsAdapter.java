package com.watchroom.app.ui;

import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import com.watchroom.app.R;
import com.watchroom.app.model.RoomModels;
import com.watchroom.app.network.WatchRoomApiClient;
import com.watchroom.app.util.YouTubeUtils;

import java.util.ArrayList;
import java.util.List;

public class SearchResultsAdapter extends RecyclerView.Adapter<SearchResultsAdapter.Holder> {
    public interface Listener {
        void onPlayResult(RoomModels.YouTubeSearchResult item);
        void onQueueResult(RoomModels.YouTubeSearchResult item);
    }

    private final List<RoomModels.YouTubeSearchResult> items = new ArrayList<>();
    private final WatchRoomApiClient apiClient;
    private final Listener listener;
    private boolean canControlPlayback = true;

    public SearchResultsAdapter(WatchRoomApiClient apiClient, Listener listener) {
        this.apiClient = apiClient;
        this.listener = listener;
    }

    public void update(List<RoomModels.YouTubeSearchResult> next, boolean canControl) {
        items.clear();
        if (next != null) {
            items.addAll(next);
        }
        this.canControlPlayback = canControl;
        notifyDataSetChanged();
    }

    @NonNull
    @Override
    public Holder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View view = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_search_result, parent, false);
        return new Holder(view);
    }

    @Override
    public void onBindViewHolder(@NonNull Holder holder, int position) {
        RoomModels.YouTubeSearchResult item = items.get(position);
        holder.title.setText(item.title);
        holder.meta.setText(item.author + " · " + item.durationText);
        apiClient.loadThumbnail(YouTubeUtils.getThumbnailUrl(item.videoId), holder.thumb);

        holder.playBtn.setEnabled(canControlPlayback);
        holder.playBtn.setAlpha(canControlPlayback ? 1f : 0.45f);
        holder.playBtn.setOnClickListener(v -> listener.onPlayResult(item));
        holder.queueBtn.setOnClickListener(v -> {
            listener.onQueueResult(item);
            holder.queueBtn.setText("Queued");
        });
    }

    @Override
    public int getItemCount() {
        return items.size();
    }

    static class Holder extends RecyclerView.ViewHolder {
        final ImageView thumb;
        final TextView title;
        final TextView meta;
        final Button playBtn;
        final Button queueBtn;

        Holder(@NonNull View itemView) {
            super(itemView);
            thumb = itemView.findViewById(R.id.ivSearchThumb);
            title = itemView.findViewById(R.id.tvSearchTitle);
            meta = itemView.findViewById(R.id.tvSearchMeta);
            playBtn = itemView.findViewById(R.id.btnResultPlay);
            queueBtn = itemView.findViewById(R.id.btnResultQueue);
        }
    }
}
