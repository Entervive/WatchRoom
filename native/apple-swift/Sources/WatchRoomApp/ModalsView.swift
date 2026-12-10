import SwiftUI
import WatchRoomKit

struct SwitchRoomSheet: View {
    @ObservedObject var client: WatchRoomClient
    @Environment(\.dismiss) private var dismiss
    @State private var roomInput = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Switch Watch Room")
                .font(.title3.weight(.bold))
                .foregroundColor(CinemaTheme.textPrimary)

            Text("Enter any room slug to join an existing room or start a fresh watch party.")
                .font(.subheadline)
                .foregroundColor(CinemaTheme.textMuted)

            TextField("Room slug (e.g. movie-night)", text: $roomInput)
                .textFieldStyle(.plain)
                .foregroundColor(CinemaTheme.textPrimary)
                .padding(.horizontal, 12)
                .frame(height: 44)
                .background(CinemaTheme.panel, in: RoundedRectangle(cornerRadius: 10))
                .overlay(RoundedRectangle(cornerRadius: 10).stroke(CinemaTheme.border, lineWidth: 1))
                .onSubmit(joinRoom)

            HStack {
                Button("Random Room") {
                    let suffix = Int.random(in: 1000...9999)
                    roomInput = "party-\(suffix)"
                }
                .buttonStyle(.plain)
                .font(.subheadline.weight(.medium))
                .foregroundColor(CinemaTheme.textMuted)

                Spacer()

                Button("Cancel") { dismiss() }
                    .buttonStyle(.plain)
                    .font(.subheadline.weight(.medium))
                    .foregroundColor(CinemaTheme.textMuted)
                    .padding(.horizontal, 12)
                    .frame(height: 40)

                Button("Join Room", action: joinRoom)
                    .buttonStyle(.plain)
                    .font(.subheadline.weight(.semibold))
                    .foregroundColor(.white)
                    .padding(.horizontal, 16)
                    .frame(height: 40)
                    .background(CinemaTheme.accent, in: RoundedRectangle(cornerRadius: 8))
            }
        }
        .padding(20)
        .frame(minWidth: 340, maxWidth: 460)
        .background(CinemaTheme.canvas)
        .onAppear {
            roomInput = client.roomId
        }
    }

    private func joinRoom() {
        client.switchRoom(roomInput)
        dismiss()
    }
}

struct ServerSettingsSheet: View {
    @ObservedObject var client: WatchRoomClient
    @Environment(\.dismiss) private var dismiss

    @State private var serverInput = ""
    @State private var isTesting = false
    @State private var statusMessage: String?
    @State private var statusIsError = false

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Server Settings")
                .font(.title3.weight(.bold))
                .foregroundColor(CinemaTheme.textPrimary)

            Text("By default WatchRoom connects to your live server URL. You can override it with any WatchRoom deployment or local server.")
                .font(.subheadline)
                .foregroundColor(CinemaTheme.textMuted)

            VStack(alignment: .leading, spacing: 6) {
                Text("WatchRoom Server URL")
                    .font(.caption.weight(.semibold))
                    .foregroundColor(CinemaTheme.textMuted)

                TextField("https://...", text: $serverInput)
                    .textFieldStyle(.plain)
                    .font(.system(.subheadline, design: .monospaced))
                    .foregroundColor(CinemaTheme.textPrimary)
                    .padding(.horizontal, 12)
                    .frame(height: 44)
                    .background(CinemaTheme.panel, in: RoundedRectangle(cornerRadius: 10))
                    .overlay(RoundedRectangle(cornerRadius: 10).stroke(CinemaTheme.border, lineWidth: 1))
                    #if os(iOS)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .keyboardType(.URL)
                    #endif
            }

            if let statusMessage {
                Text(statusMessage)
                    .font(.caption.weight(.medium))
                    .foregroundColor(statusIsError ? CinemaTheme.rose : CinemaTheme.emerald)
            }

            HStack(spacing: 10) {
                Button(isTesting ? "Testing..." : "Test Connection") {
                    Task { await runHealthCheck() }
                }
                .buttonStyle(.plain)
                .font(.subheadline.weight(.medium))
                .foregroundColor(CinemaTheme.textPrimary)
                .padding(.horizontal, 14)
                .frame(height: 40)
                .background(CinemaTheme.elevated, in: RoundedRectangle(cornerRadius: 8))
                .overlay(RoundedRectangle(cornerRadius: 8).stroke(CinemaTheme.border, lineWidth: 1))
                .disabled(isTesting)

                Button("Reset Default") {
                    serverInput = WatchRoomDefaults.defaultServerURL
                    client.resetServerURLToDefault()
                    statusIsError = false
                    statusMessage = "Restored default live server URL."
                }
                .buttonStyle(.plain)
                .font(.subheadline.weight(.medium))
                .foregroundColor(CinemaTheme.textMuted)
                .padding(.horizontal, 10)
                .frame(height: 40)

                Spacer()

                Button("Cancel") { dismiss() }
                    .buttonStyle(.plain)
                    .font(.subheadline.weight(.medium))
                    .foregroundColor(CinemaTheme.textMuted)
                    .padding(.horizontal, 10)
                    .frame(height: 40)

                Button("Save & Connect") {
                    if client.updateServerURL(serverInput) {
                        dismiss()
                    } else {
                        statusIsError = true
                        statusMessage = "Enter a valid http:// or https:// WatchRoom server URL."
                    }
                }
                .buttonStyle(.plain)
                .font(.subheadline.weight(.semibold))
                .foregroundColor(.white)
                .padding(.horizontal, 16)
                .frame(height: 40)
                .background(CinemaTheme.accent, in: RoundedRectangle(cornerRadius: 8))
            }
        }
        .padding(20)
        .frame(minWidth: 360, maxWidth: 520)
        .background(CinemaTheme.canvas)
        .onAppear {
            serverInput = client.serverURL
        }
    }

    private func runHealthCheck() async {
        isTesting = true
        let result = await client.testServerHealth(url: serverInput)
        switch result {
        case .success(let latencyMs):
            statusIsError = false
            statusMessage = "Connected cleanly to WatchRoom server (\(latencyMs) ms)."
        case .failure(let error):
            statusIsError = true
            statusMessage = error.localizedDescription
        }
        isTesting = false
    }
}
