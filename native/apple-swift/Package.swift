// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "WatchRoomApple",
    platforms: [
        .iOS(.v17),
        .macOS(.v14)
    ],
    products: [
        .library(
            name: "WatchRoomKit",
            targets: ["WatchRoomKit"]
        ),
        .executable(
            name: "WatchRoomApp",
            targets: ["WatchRoomApp"]
        )
    ],
    targets: [
        .target(
            name: "WatchRoomKit",
            path: "Sources/WatchRoomKit"
        ),
        .executableTarget(
            name: "WatchRoomApp",
            dependencies: ["WatchRoomKit"],
            path: "Sources/WatchRoomApp"
        ),
        .testTarget(
            name: "WatchRoomKitTests",
            dependencies: ["WatchRoomKit"],
            path: "Tests/WatchRoomKitTests"
        )
    ]
)
