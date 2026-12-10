import SwiftUI
import WatchRoomKit
#if os(iOS)
import UIKit
#elseif os(macOS)
import AppKit
#endif

struct RoomWorkspaceView: View {
    @ObservedObject var client: WatchRoomClient
    @Binding var showRoomModal: Bool
    @Binding var showServerModal: Bool
    @Binding var theaterMode: Bool

    @State private var copiedInvite = false
    #if os(iOS)
    @Environment(\.horizontalSizeClass) private var sizeClass
    #endif

    var body: some View {
        VStack(spacing: 0) {
            topHeader

            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    roomStatusRow
                    SearchBarView(client: client)

                    if shouldUseSplitLayout {
                        HStack(alignment: .top, spacing: 18) {
                            YouTubeStageView(
                                client: client,
                                theaterMode: theaterMode,
                                onToggleTheater: { theaterMode.toggle() }
                            )
                            .frame(maxWidth: .infinity)

                            if !theaterMode {
                                SidebarPanelsView(client: client)
                                    .frame(width: 360, height: 560)
                            }
                        }
                    } else {
                        VStack(spacing: 16) {
                            YouTubeStageView(
                                client: client,
                                theaterMode: false,
                                onToggleTheater: {}
                            )
                            SidebarPanelsView(client: client)
                                .frame(height: 460)
                        }
                    }
                }
                .padding(16)
                .frame(maxWidth: 1440)
                .frame(maxWidth: .infinity)
            }
        }
        .background(CinemaTheme.canvas.ignoresSafeArea())
        .sheet(isPresented: $showRoomModal) {
            SwitchRoomSheet(client: client)
        }
        .sheet(isPresented: $showServerModal) {
            ServerSettingsSheet(client: client)
        }
    }

    private var shouldUseSplitLayout: Bool {
        #if os(macOS)
        return true
        #elseif os(iOS)
        return sizeClass == .regular
        #else
        return false
        #endif
    }

    private var topHeader: some View {
        HStack(spacing: 16) {
            Text("WatchRoom")
                .font(.title3.weight(.bold))
                .foregroundColor(.white)

            Spacer()

            HStack(spacing: 14) {
                Button("Switch Room") { showRoomModal = true }
                Button("Resync Clock") { client.requestResync() }
                Button("Server") { showServerModal = true }
            }
            .buttonStyle(.plain)
            .font(.subheadline.weight(.medium))
            .foregroundColor(CinemaTheme.textMuted)

            Button(action: copyInvite) {
                Label(copiedInvite ? "Invite Copied" : "Copy Invite", systemImage: copiedInvite ? "checkmark" : "square.and.arrow.up")
                    .font(.caption.weight(.semibold))
                    .foregroundColor(.white)
                    .padding(.horizontal, 14)
                    .frame(height: 36)
                    .background(CinemaTheme.accent, in: RoundedRectangle(cornerRadius: 8))
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .background(CinemaTheme.header)
        .overlay(alignment: .bottom) {
            Rectangle().fill(CinemaTheme.subtleBorder).frame(height: 1)
        }
    }

    private var roomStatusRow: some View {
        HStack(spacing: 8) {
            Button {
                showRoomModal = true
            } label: {
                Text("#\(client.roomId)")
                    .font(.system(.subheadline, design: .monospaced).weight(.semibold))
                    .foregroundColor(.white)
            }
            .buttonStyle(.plain)

            Text("·")
                .foregroundColor(CinemaTheme.textMuted)
            Text("\(client.participants.count) \(client.participants.count == 1 ? "viewer" : "viewers")")
                .monospacedDigit()
                .foregroundColor(CinemaTheme.textMuted)
            Text("·")
                .foregroundColor(CinemaTheme.textMuted)
            Text(client.connectionState.label)
                .foregroundColor(client.connectionState == .connected ? CinemaTheme.emerald : CinemaTheme.amber)

            Spacer()

            if let notice = client.notice {
                Text(notice)
                    .font(.caption.weight(.medium))
                    .foregroundColor(CinemaTheme.amber)
            }
        }
        .font(.caption)
    }

    private func copyInvite() {
        let link = client.inviteURLString
        #if os(iOS)
        UIPasteboard.general.string = link
        #elseif os(macOS)
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(link, forType: .string)
        #endif
        copiedInvite = true
        Task {
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            copiedInvite = false
        }
    }
}
