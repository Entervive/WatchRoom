package com.watchroom.app.ui;

import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import com.watchroom.app.R;
import com.watchroom.app.model.RoomModels;

import java.util.ArrayList;
import java.util.List;

public class ParticipantsAdapter extends RecyclerView.Adapter<ParticipantsAdapter.Holder> {
    public interface Listener {
        void onTransferHost(String targetId);
    }

    private final List<RoomModels.Participant> items = new ArrayList<>();
    private final Listener listener;
    private String youId = "";
    private boolean youAreHost = false;

    public ParticipantsAdapter(Listener listener) {
        this.listener = listener;
    }

    public void update(List<RoomModels.Participant> next, String youId, boolean youAreHost) {
        items.clear();
        if (next != null) {
            items.addAll(next);
        }
        this.youId = youId == null ? "" : youId;
        this.youAreHost = youAreHost;
        notifyDataSetChanged();
    }

    @NonNull
    @Override
    public Holder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View v = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_participant, parent, false);
        return new Holder(v);
    }

    @Override
    public void onBindViewHolder(@NonNull Holder holder, int position) {
        RoomModels.Participant p = items.get(position);
        boolean isSelf = youId.equals(p.id);
        holder.name.setText(p.name);
        holder.role.setText((p.isHost ? "Host" : "Viewer") + (isSelf ? " · You" : ""));
        if (youAreHost && !p.isHost) {
            holder.makeHostBtn.setVisibility(View.VISIBLE);
            holder.makeHostBtn.setOnClickListener(v -> listener.onTransferHost(p.id));
        } else {
            holder.makeHostBtn.setVisibility(View.GONE);
        }
    }

    @Override
    public int getItemCount() {
        return items.size();
    }

    static class Holder extends RecyclerView.ViewHolder {
        final TextView name;
        final TextView role;
        final Button makeHostBtn;

        Holder(@NonNull View itemView) {
            super(itemView);
            name = itemView.findViewById(R.id.tvParticipantName);
            role = itemView.findViewById(R.id.tvParticipantRole);
            makeHostBtn = itemView.findViewById(R.id.btnMakeHost);
        }
    }
}
