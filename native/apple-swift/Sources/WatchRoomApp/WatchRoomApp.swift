import SwiftUI
import WatchRoomKit

@main
struct WatchRoomAppleApp: App {
    @StateObject private var client = WatchRoomClient()
    @State private var showRoomModal = false
    @State private var showServerModal = false
    @State private var theaterMode = false

    var body: some Scene {
        WindowGroup("WatchRoom") {
            RoomWorkspaceView(
                client: client,
                showRoomModal: $showRoomModal,
                showServerModal: $showServerModal,
                theaterMode: $theaterMode
            )
            .preferredColorScheme(.dark)
            .onAppear {
                client.connect()
            }
            .onOpenURL { url in
                if let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
                   let roomParam = components.queryItems?.first(where: { $0.name == "room" })?.value {
                    client.switchRoom(roomParam)
                }
            }
        }
        #if os(macOS)
        .defaultSize(width: 1280, height: 820)
        .commands {
            CommandGroup(after: .appSettings) {
                Button("Switch Room...") {
                    showRoomModal = true
                }
                .keyboardShortcut("r", modifiers: [.command])

                Button("Server Settings...") {
                    showServerModal = true
                }
                .keyboardShortcut(",", modifiers: [.command])

                Button("Resync Clock") {
                    client.requestResync()
                }
                .keyboardShortcut("k", modifiers: [.command])
            }
        }
        #endif
    }
}
