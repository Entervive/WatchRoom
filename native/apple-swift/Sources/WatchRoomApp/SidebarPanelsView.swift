import SwiftUI
import WatchRoomKit

struct SidebarPanelsView: View {
    enum Tab: String, CaseIterable {
        case queue = "Queue"
        case chat = "Chat"
        case viewers = "Viewers"
    }

    @ObservedObject var client: WatchRoomClient
    @State private var selectedTab: Tab = .queue
    @State private var chatInput = ""
    @State private var nameDraft = ""

    var body: some View {
        VStack(spacing: 0) {
            // Segmented Tab Strip
            HStack(spacing: 4) {
                tabButton(.queue, title: "Queue (\(client.queue.count))")
                tabButton(.chat, title: "Chat")
                tabButton(.viewers, title: "Viewers (\(client.participants.count))")
            }
            .padding(6)
            .background(CinemaTheme.header)
            .overlay(alignment: .bottom) {
                Rectangle().fill(CinemaTheme.border).frame(height: 1)
            }

            switch selectedTab {
            case .queue:
                queuePanel
            case .chat:
                chatPanel
            case .viewers:
                viewersPanel
            }
        }
        .background(CinemaTheme.panel, in: RoundedRectangle(cornerRadius: 12))
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(CinemaTheme.border, lineWidth: 1)
        )
        .onAppear {
            nameDraft = client.displayName
        }
        .onChange(of: client.displayName) { _, next in
            nameDraft = next
        }
    }

    private func tabButton(_ tab: Tab, title: String) -> some View {
        let isActive = selectedTab == tab
        return Button {
            selectedTab = tab
        } label: {
            Text(title)
                .font(.caption.weight(.semibold))
                .foregroundColor(isActive ? .white : CinemaTheme.textMuted)
                .frame(maxWidth: .infinity, minHeight: 36)
                .background(
                    isActive ? CinemaTheme.elevated : Color.clear,
                    in: RoundedRectangle(cornerRadius: 8)
                )
        }
        .buttonStyle(.plain)
    }

    private var queuePanel: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Up Next · \(client.queue.count) \(client.queue.count == 1 ? "video" : "videos")")
                    .font(.caption.weight(.medium))
                    .foregroundColor(CinemaTheme.textMuted)
                Spacer()
                if !client.queue.isEmpty && client.canControlPlayback {
                    Button("Clear queue") {
                        client.clearQueue()
                    }
                    .buttonStyle(.plain)
                    .font(.caption.weight(.medium))
                    .foregroundColor(CinemaTheme.rose)
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .overlay(alignment: .bottom) {
                Rectangle().fill(CinemaTheme.subtleBorder).frame(height: 1)
            }

            if client.queue.isEmpty {
                VStack(spacing: 6) {
                    Spacer()
                    Text("Queue is empty")
                        .font(.subheadline.weight(.semibold))
                        .foregroundColor(CinemaTheme.textPrimary)
                    Text("Search YouTube or paste a link above to line up the next video.")
                        .font(.caption)
                        .foregroundColor(CinemaTheme.textMuted)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 24)
                    Spacer()
                }
            } else {
                ScrollView {
                    LazyVStack(spacing: 0) {
                        ForEach(Array(client.queue.enumerated()), id: \.element.id) { index, item in
                            HStack(alignment: .top, spacing: 10) {
                                Text("\(index + 1)")
                                    .font(.system(.caption, design: .monospaced))
                                    .monospacedDigit()
                                    .foregroundColor(CinemaTheme.textDim)
                                    .padding(.top, 14)
                                    .frame(width: 18)

                                if let thumbURL = URL(string: item.thumbnailUrl) {
                                    AsyncImage(url: thumbURL) { phase in
                                        if let img = phase.image {
                                            img.resizable().scaledToFill()
                                        } else {
                                            CinemaTheme.elevated
                                        }
                                    }
                                    .frame(width: 84, height: 48)
                                    .clipShape(RoundedRectangle(cornerRadius: 6))
                                }

                                VStack(alignment: .leading, spacing: 2) {
                                    Text(item.title)
                                        .font(.caption.weight(.semibold))
                                        .foregroundColor(CinemaTheme.textPrimary)
                                        .lineLimit(2)
                                    Text(item.duration > 0 ? "\(item.author) · \(SyncMath.formatTimestamp(item.duration))" : item.author)
                                        .font(.caption2)
                                        .foregroundColor(CinemaTheme.textMuted)
                                        .lineLimit(1)
                                    Text("Added by \(item.addedBy)")
                                        .font(.caption2)
                                        .foregroundColor(CinemaTheme.textDim)
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)

                                if client.canControlPlayback {
                                    HStack(spacing: 4) {
                                        Button {
                                            client.playQueueItem(itemId: item.id)
                                        } label: {
                                            Image(systemName: "play.fill")
                                                .foregroundColor(CinemaTheme.textPrimary)
                                                .frame(width: 34, height: 34)
                                        }
                                        .buttonStyle(.plain)

                                        Button {
                                            client.removeFromQueue(itemId: item.id)
                                        } label: {
                                            Image(systemName: "trash")
                                                .foregroundColor(CinemaTheme.textMuted)
                                                .frame(width: 34, height: 34)
                                        }
                                        .buttonStyle(.plain)
                                    }
                                }
                            }
                            .padding(.horizontal, 12)
                            .padding(.vertical, 10)
                            Divider().overlay(CinemaTheme.subtleBorder)
                        }
                    }
                }
            }
        }
    }

    private var chatPanel: some View {
        VStack(spacing: 0) {
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 10) {
                        ForEach(client.messages) { msg in
                            if msg.kind == .system {
                                Text(msg.text)
                                    .font(.caption)
                                    .foregroundColor(CinemaTheme.textMuted)
                                    .id(msg.id)
                            } else {
                                VStack(alignment: .leading, spacing: 2) {
                                    HStack(spacing: 6) {
                                        Text(msg.senderName)
                                            .font(.caption.weight(.semibold))
                                            .foregroundColor(Color(cssHex: msg.senderColor))
                                        Text(Date(timeIntervalSince1970: msg.timestamp / 1000.0), style: .time)
                                            .font(.system(.caption2, design: .monospaced))
                                            .foregroundColor(CinemaTheme.textDim)
                                    }
                                    Text(msg.text)
                                        .font(.subheadline)
                                        .foregroundColor(CinemaTheme.textPrimary)
                                }
                                .id(msg.id)
                            }
                        }
                    }
                    .padding(12)
                }
                .onChange(of: client.messages.count) { _, _ in
                    if let lastId = client.messages.last?.id {
                        withAnimation(.easeOut(duration: 0.15)) {
                            proxy.scrollTo(lastId, anchor: .bottom)
                        }
                    }
                }
            }

            HStack(spacing: 8) {
                TextField("Message the watch room...", text: $chatInput)
                    .textFieldStyle(.plain)
                    .foregroundColor(CinemaTheme.textPrimary)
                    .padding(.horizontal, 12)
                    .frame(height: 40)
                    .background(CinemaTheme.panel, in: RoundedRectangle(cornerRadius: 8))
                    .overlay(RoundedRectangle(cornerRadius: 8).stroke(CinemaTheme.border, lineWidth: 1))
                    .onSubmit(sendChat)

                Button(action: sendChat) {
                    Image(systemName: "paperplane.fill")
                        .foregroundColor(.white)
                        .frame(width: 40, height: 40)
                        .background(CinemaTheme.accent, in: RoundedRectangle(cornerRadius: 8))
                }
                .buttonStyle(.plain)
            }
            .padding(10)
            .background(CinemaTheme.header)
            .overlay(alignment: .top) {
                Rectangle().fill(CinemaTheme.border).frame(height: 1)
            }
        }
    }

    private var viewersPanel: some View {
        VStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 6) {
                Text("Your Display Name")
                    .font(.caption.weight(.medium))
                    .foregroundColor(CinemaTheme.textMuted)
                HStack(spacing: 8) {
                    TextField("Display name", text: $nameDraft)
                        .textFieldStyle(.plain)
                        .foregroundColor(CinemaTheme.textPrimary)
                        .padding(.horizontal, 10)
                        .frame(height: 36)
                        .background(CinemaTheme.header, in: RoundedRectangle(cornerRadius: 8))
                        .overlay(RoundedRectangle(cornerRadius: 8).stroke(CinemaTheme.border, lineWidth: 1))
                        .onSubmit { client.renameSelf(nameDraft) }

                    Button("Save Name") {
                        client.renameSelf(nameDraft)
                    }
                    .buttonStyle(.plain)
                    .font(.caption.weight(.semibold))
                    .foregroundColor(CinemaTheme.textPrimary)
                    .padding(.horizontal, 12)
                    .frame(height: 36)
                    .background(CinemaTheme.elevated, in: RoundedRectangle(cornerRadius: 8))
                    .overlay(RoundedRectangle(cornerRadius: 8).stroke(CinemaTheme.border, lineWidth: 1))
                }
            }
            .padding(12)
            .overlay(alignment: .bottom) {
                Rectangle().fill(CinemaTheme.subtleBorder).frame(height: 1)
            }

            if client.isHost {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Host-Only Controls")
                            .font(.caption.weight(.semibold))
                            .foregroundColor(CinemaTheme.textPrimary)
                        Text("Restrict play, pause, and skip to you")
                            .font(.caption2)
                            .foregroundColor(CinemaTheme.textMuted)
                    }
                    Spacer()
                    Button {
                        client.toggleHostLock(!client.hostLock)
                    } label: {
                        Label(client.hostLock ? "Locked" : "Shared", systemImage: client.hostLock ? "lock.fill" : "lock.open")
                            .font(.caption.weight(.semibold))
                            .foregroundColor(client.hostLock ? CinemaTheme.rose : CinemaTheme.textPrimary)
                            .padding(.horizontal, 12)
                            .frame(height: 34)
                            .background(CinemaTheme.elevated, in: RoundedRectangle(cornerRadius: 8))
                            .overlay(RoundedRectangle(cornerRadius: 8).stroke(CinemaTheme.border, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .overlay(alignment: .bottom) {
                    Rectangle().fill(CinemaTheme.subtleBorder).frame(height: 1)
                }
            }

            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(client.participants) { person in
                        let isSelf = person.id == client.youId
                        HStack(spacing: 10) {
                            Text(String(person.name.prefix(2)).uppercased())
                                .font(.caption.weight(.bold))
                                .foregroundColor(.white)
                                .frame(width: 34, height: 34)
                                .background(Color(cssHex: person.color), in: RoundedRectangle(cornerRadius: 8))

                            VStack(alignment: .leading, spacing: 2) {
                                Text(person.name)
                                    .font(.subheadline.weight(.medium))
                                    .foregroundColor(CinemaTheme.textPrimary)
                                Text("\(person.isHost ? "Host" : "Viewer")\(isSelf ? " · You" : "")")
                                    .font(.caption2)
                                    .foregroundColor(CinemaTheme.textMuted)
                            }
                            Spacer()

                            if person.isHost {
                                Image(systemName: "crown.fill")
                                    .foregroundColor(CinemaTheme.amber)
                            } else if client.isHost {
                                Button("Make Host") {
                                    client.transferHost(to: person.id)
                                }
                                .buttonStyle(.plain)
                                .font(.caption2.weight(.semibold))
                                .foregroundColor(CinemaTheme.textPrimary)
                                .padding(.horizontal, 10)
                                .frame(height: 32)
                                .background(CinemaTheme.elevated, in: RoundedRectangle(cornerRadius: 7))
                                .overlay(RoundedRectangle(cornerRadius: 7).stroke(CinemaTheme.border, lineWidth: 1))
                            }
                        }
                        .padding(.horizontal, 12)
                        .padding(.vertical, 10)
                        Divider().overlay(CinemaTheme.subtleBorder)
                    }
                }
            }
        }
    }

    private func sendChat() {
        let trimmed = chatInput.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        client.sendChat(trimmed)
        chatInput = ""
    }
}
