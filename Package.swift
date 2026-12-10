// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "IndependoCapacitorVoiceRecorder",
    platforms: [.iOS(.v16)],
    products: [
        .library(
            name: "IndependoCapacitorVoiceRecorder",
            targets: ["VoiceRecorder"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor.git", from: "9.0.0")
    ],
    targets: [
        .target(
            name: "VoiceRecorder",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor")
            ],
            path: "ios/Sources/VoiceRecorder"),
        .testTarget(
            name: "VoiceRecorderTests",
            dependencies: ["VoiceRecorder"],
            path: "ios/Tests/VoiceRecorderTests")
    ]
)
