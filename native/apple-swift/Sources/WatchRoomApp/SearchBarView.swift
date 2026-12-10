import SwiftUI
import WatchRoomKit

struct SearchBarView: View {
    @ObservedObject var client: WatchRoomClient

    @State private var query = ""
    @State private var isLoading = false
    @State private var errorMessage: String?
    @State private var activeSearchQuery: String?
    @State private var results: [YouTubeSearchResult] = []
    @State private var queuedVideoIds: Set<String> = []

    private var detectedVideoId: String? {
        YouTubeUtils.extractYouTubeVideoID(query)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                HStack(spacing: 8) {
                    Image(systemName: "magnifyingglass")
                        .foregroundColor(CinemaTheme.textDim)
                    TextField("Search YouTube or paste a video link...", text: $query)
                        .textFieldStyle(.plain)
                        .foregroundColor(CinemaTheme.textPrimary)
                        .onSubmit {
                            submitPrimaryAction()
                        }
                    if !query.isEmpty {
                        Button {
                            query = ""
                            errorMessage = nil
                        } label: {
                            Image(systemName: "xmark.circle.fill")
                                .foregroundColor(CinemaTheme.textMuted)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, 12)
                .frame(height: 42)
                .background(CinemaTheme.panel, in: RoundedRectangle(cornerRadius: 10))
                .overlay(
                    RoundedRectangle(cornerRadius: 10)
                        .stroke(CinemaTheme.border, lineWidth: 1)
                )

                if let videoId = detectedVideoId {
                    Button("Queue") {
                        Task { await resolveDirectURL(videoId: videoId, playNow: false) }
                    }
                    .buttonStyle(.plain)
                    .font(.subheadline.weight(.medium))
                    .foregroundColor(CinemaTheme.textPrimary)
                    .padding(.horizontal, 14)
                    .frame(height: 42)
                    .background(CinemaTheme.elevated, in: RoundedRectangle(cornerRadius: 10))
                    .overlay(RoundedRectangle(cornerRadius: 10).stroke(CinemaTheme.border, lineWidth: 1))
                    .disabled(isLoading)

                    Button("Play Now") {
                        Task { await resolveDirectURL(videoId: videoId, playNow: true) }
                    }
                    .buttonStyle(.plain)
                    .font(.subheadline.weight(.semibold))
                    .foregroundColor(.white)
                    .padding(.horizontal, 14)
                    .frame(height: 42)
                    .background(CinemaTheme.accent, in: RoundedRectangle(cornerRadius: 10))
                    .disabled(isLoading || !client.canControlPlayback)
                    .opacity((isLoading || !client.canControlPlayback) ? 0.5 : 1)
                } else {
                    Button(action: submitPrimaryAction) {
                        Text(isLoading ? "Searching..." : "Search")
                            .font(.subheadline.weight(.semibold))
                            .foregroundColor(.white)
                            .padding(.horizontal, 16)
                            .frame(height: 42)
                            .background(CinemaTheme.accent, in: RoundedRectangle(cornerRadius: 10))
                    }
                    .buttonStyle(.plain)
                    .disabled(isLoading)
                }
            }

            if let errorMessage {
                Text(errorMessage)
                    .font(.caption.weight(.medium))
                    .foregroundColor(CinemaTheme.rose)
            }

            if isLoading || activeSearchQuery != nil {
                resultsDrawer
            }
        }
    }

    private var resultsDrawer: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text(
                    isLoading
                        ? "Searching YouTube for \"\(activeSearchQuery ?? "")\"..."
                        : "Results for \"\(activeSearchQuery ?? "")\" · \(results.count) videos"
                )
                .font(.caption.weight(.semibold))
                .foregroundColor(CinemaTheme.textPrimary)
                .lineLimit(1)

                Spacer()

                Button("Close") {
                    activeSearchQuery = nil
                    results = []
                    errorMessage = nil
                }
                .buttonStyle(.plain)
                .font(.caption.weight(.medium))
                .foregroundColor(CinemaTheme.textMuted)
            }

            if isLoading {
                HStack {
                    ProgressView()
                        .tint(CinemaTheme.accent)
                    Text("Loading YouTube results...")
                        .font(.caption)
                        .foregroundColor(CinemaTheme.textMuted)
                }
                .frame(maxWidth: .infinity, alignment: .center)
                .padding(.vertical, 20)
            } else if results.isEmpty {
                Text("No matching videos found. Try another query or paste a direct link.")
                    .font(.caption)
                    .foregroundColor(CinemaTheme.textMuted)
                    .frame(maxWidth: .infinity, alignment: .center)
                    .padding(.vertical, 16)
            } else {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 12) {
                        ForEach(results) { item in
                            searchCard(item)
                        }
                    }
                }
            }
        }
        .padding(12)
        .background(CinemaTheme.panel, in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(CinemaTheme.border, lineWidth: 1))
    }

    private func searchCard(_ item: YouTubeSearchResult) -> some View {
        let wasQueued = queuedVideoIds.contains(item.videoId)
        return VStack(alignment: .leading, spacing: 8) {
            if let url = YouTubeUtils.thumbnailURL(for: item.videoId) {
                AsyncImage(url: url) { phase in
                    if let img = phase.image {
                        img.resizable().scaledToFill()
                    } else {
                        CinemaTheme.elevated
                    }
                }
                .frame(width: 220, height: 124)
                .clipped()
            }

            VStack(alignment: .leading, spacing: 4) {
                Text(item.title)
                    .font(.caption.weight(.semibold))
                    .foregroundColor(CinemaTheme.textPrimary)
                    .lineLimit(2)
                    .frame(height: 32, alignment: .topLeading)

                Text("\(item.author) · \(item.durationText)")
                    .font(.caption2)
                    .foregroundColor(CinemaTheme.textMuted)
                    .lineLimit(1)

                HStack(spacing: 8) {
                    Button {
                        client.addToQueue(
                            videoId: item.videoId,
                            title: item.title,
                            author: item.author,
                            duration: item.duration,
                            playNow: true
                        )
                        activeSearchQuery = nil
                        results = []
                    } label: {
                        Label("Play", systemImage: "play.fill")
                            .font(.caption.weight(.semibold))
                            .foregroundColor(.white)
                            .frame(maxWidth: .infinity, minHeight: 34)
                            .background(CinemaTheme.accent, in: RoundedRectangle(cornerRadius: 7))
                    }
                    .buttonStyle(.plain)
                    .disabled(!client.canControlPlayback)
                    .opacity(client.canControlPlayback ? 1 : 0.45)

                    Button {
                        client.addToQueue(
                            videoId: item.videoId,
                            title: item.title,
                            author: item.author,
                            duration: item.duration,
                            playNow: false
                        )
                        queuedVideoIds.insert(item.videoId)
                    } label: {
                        Label(wasQueued ? "Queued" : "Queue", systemImage: wasQueued ? "checkmark" : "text.badge.plus")
                            .font(.caption.weight(.medium))
                            .foregroundColor(wasQueued ? CinemaTheme.emerald : CinemaTheme.textPrimary)
                            .padding(.horizontal, 10)
                            .frame(minHeight: 34)
                            .background(CinemaTheme.elevated, in: RoundedRectangle(cornerRadius: 7))
                            .overlay(RoundedRectangle(cornerRadius: 7).stroke(CinemaTheme.border, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                }
                .padding(.top, 4)
            }
            .padding(.horizontal, 10)
            .padding(.bottom, 10)
        }
        .frame(width: 220)
        .background(CinemaTheme.header, in: RoundedRectangle(cornerRadius: 10))
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(CinemaTheme.border, lineWidth: 1))
    }

    private func submitPrimaryAction() {
        if let videoId = detectedVideoId {
            Task { await resolveDirectURL(videoId: videoId, playNow: false) }
            return
        }
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            errorMessage = "Enter a search term or paste a YouTube link."
            return
        }
        Task { await runSearch(trimmed) }
    }

    private func resolveDirectURL(videoId: String, playNow: Bool) async {
        errorMessage = nil
        isLoading = true
        let info = await client.fetchVideoInfo(videoId: videoId)
        client.addToQueue(
            videoId: info.videoId,
            title: info.title,
            author: info.author,
            duration: info.duration ?? 0,
            playNow: playNow
        )
        query = ""
        isLoading = false
    }

    private func runSearch(_ term: String) async {
        errorMessage = nil
        isLoading = true
        activeSearchQuery = term
        results = []
        do {
            results = try await client.searchYouTube(query: term)
        } catch {
            errorMessage = error.localizedDescription
            activeSearchQuery = nil
        }
        isLoading = false
    }
}
