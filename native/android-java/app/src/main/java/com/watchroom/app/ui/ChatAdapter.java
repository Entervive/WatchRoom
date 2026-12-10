package com.watchroom.app.ui;

import android.graphics.Color;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import com.watchroom.app.R;
import com.watchroom.app.model.RoomModels;

import java.util.ArrayList;
import java.util.List;

public class ChatAdapter extends RecyclerView.Adapter<ChatAdapter.Holder> {
    private final List<RoomModels.ChatMessage> items = new ArrayList<>();

    public void setMessages(List<RoomModels.ChatMessage> next) {
        items.clear();
        if (next != null) {
            items.addAll(next);
        }
        notifyDataSetChanged();
    }

    public void addMessage(RoomModels.ChatMessage msg) {
        for (RoomModels.ChatMessage existing : items) {
            if (existing.id != null && existing.id.equals(msg.id)) {
                return;
            }
        }
        items.add(msg);
        if (items.size() > 80) {
            items.remove(0);
        }
        notifyDataSetChanged();
    }

    @NonNull
    @Override
    public Holder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View v = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_chat_message, parent, false);
        return new Holder(v);
    }

    @Override
    public void onBindViewHolder(@NonNull Holder holder, int position) {
        RoomModels.ChatMessage msg = items.get(position);
        if ("system".equals(msg.kind)) {
            holder.sender.setVisibility(View.GONE);
            holder.body.setText(msg.text);
            holder.body.setTextColor(Color.parseColor("#7E8796"));
        } else {
            holder.sender.setVisibility(View.VISIBLE);
            holder.sender.setText(msg.senderName);
            try {
                holder.sender.setTextColor(Color.parseColor(msg.senderColor));
            } catch (IllegalArgumentException ignored) {
                holder.sender.setTextColor(Color.WHITE);
            }
            holder.body.setText(msg.text);
            holder.body.setTextColor(Color.parseColor("#E2E8F0"));
        }
    }

    @Override
    public int getItemCount() {
        return items.size();
    }

    static class Holder extends RecyclerView.ViewHolder {
        final TextView sender;
        final TextView body;

        Holder(@NonNull View itemView) {
            super(itemView);
            sender = itemView.findViewById(R.id.tvChatSender);
            body = itemView.findViewById(R.id.tvChatBody);
        }
    }
}
