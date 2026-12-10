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
import com.watchroom.app.util.SyncMath;

import java.util.ArrayList;
import java.util.List;

public class QueueAdapter extends RecyclerView.Adapter<QueueAdapter.Holder> {
    public interface Listener {
        void onPlayItem(String itemId);
        void onRemoveItem(String itemId);
    }

    private final List<RoomModels.QueueItem> items = new ArrayList<>();
    private final WatchRoomApiClient apiClient;
    private final Listener listener;
    private boolean canControlPlayback = true;

    public QueueAdapter(WatchRoomApiClient apiClient, Listener listener) {
        this.apiClient = apiClient;
        this.listener = listener;
    }

    public void update(List<RoomModels.QueueItem> next, boolean canControl) {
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
        View v = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_queue, parent, false);
        return new Holder(v);
    }

    @Override
    public void onBindViewHolder(@NonNull Holder holder, int position) {
        RoomModels.QueueItem item = items.get(position);
        holder.index.setText(String.valueOf(position + 1));
        holder.title.setText(item.title);
        String meta = item.author;
        if (item.duration > 0) {
            meta += " · " + SyncMath.formatTimestamp(item.duration);
        }
        holder.meta.setText(meta);
        apiClient.loadThumbnail(item.thumbnailUrl, holder.thumb);

        holder.playBtn.setVisibility(canControlPlayback ? View.VISIBLE : View.GONE);
        holder.removeBtn.setVisibility(canControlPlayback ? View.VISIBLE : View.GONE);
        holder.playBtn.setOnClickListener(v -> listener.onPlayItem(item.id));
        holder.removeBtn.setOnClickListener(v -> listener.onRemoveItem(item.id));
    }

    @Override
    public int getItemCount() {
        return items.size();
    }

    static class Holder extends RecyclerView.ViewHolder {
        final TextView index;
        final ImageView thumb;
        final TextView title;
        final TextView meta;
        final Button playBtn;
        final Button removeBtn;

        Holder(@NonNull View itemView) {
            super(itemView);
            index = itemView.findViewById(R.id.tvQueueIndex);
            thumb = itemView.findViewById(R.id.ivQueueThumb);
            title = itemView.findViewById(R.id.tvQueueTitle);
            meta = itemView.findViewById(R.id.tvQueueMeta);
            playBtn = itemView.findViewById(R.id.btnQueuePlay);
            removeBtn = itemView.findViewById(R.id.btnQueueRemove);
        }
    }
}
