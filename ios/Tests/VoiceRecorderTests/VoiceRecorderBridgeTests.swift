import AVFoundation
import Capacitor
import XCTest
@testable import VoiceRecorder

final class VoiceRecorderBridgeTests: XCTestCase {
    private final class TestVoiceRecorder: VoiceRecorder {
        private(set) var notifiedEvents: [String] = []

        override func notifyListeners(_ eventName: String, data: [String: Any]?) {
            notifiedEvents.append(eventName)
        }
    }

    private struct Rejection {
        let message: String
        let code: String?
        let error: Error?
        let data: [String: Any]?
    }

    private final class PluginCallSpy {
        private final class Storage {
            var resolvedData: [String: Any]?
            var rejected: Rejection?
        }

        let call: CAPPluginCall
        private let storage: Storage

        init(
            options: [String: Any] = [:],
            methodName: String = "test",
            onResolve: (() -> Void)? = nil,
            onReject: (() -> Void)? = nil
        ) {
            let storage = Storage()
            self.storage = storage
            call = CAPPluginCall(
                callbackId: "callback",
                methodName: methodName,
                options: options,
                success: { result, _ in
                    storage.resolvedData = result?.data
                    onResolve?()
                },
                error: { error in
                    storage.rejected = Rejection(
                        message: error?.message ?? "Unknown error",
                        code: error?.code,
                        error: error?.error,
                        data: error?.data
                    )
                    onReject?()
                }
            )
        }

        var resolvedData: [String: Any]? {
            return storage.resolvedData
        }

        var rejected: Rejection? {
            return storage.rejected
        }

        var resolvedValue: Any? {
            return resolvedData?["value"]
        }

        var resolvedPayload: [String: Any]? {
            return resolvedValue as? [String: Any]
        }
    }

    private func makePlugin(
        platform: VoiceRecorderServiceFixtures.FakePlatform = VoiceRecorderServiceFixtures.FakePlatform(),
        recorder: VoiceRecorderServiceFixtures.FakeRecorder = VoiceRecorderServiceFixtures.FakeRecorder(),
        permissionGranted: Bool = true,
        permissionRequester: PermissionRequester? = nil,
        permissionStatusProvider: PermissionStatusProvider? = nil
    ) -> (TestVoiceRecorder, VoiceRecorderServiceFixtures.FakePlatform, VoiceRecorderServiceFixtures.FakeRecorder) {
        let service = VoiceRecorderServiceFixtures.makeService(
            platform: platform,
            recorder: recorder,
            permissionGranted: permissionGranted
        )
        let plugin = TestVoiceRecorder()
        plugin.configureForTesting(
            service: service,
            permissionRequester: permissionRequester,
            permissionStatusProvider: permissionStatusProvider
        )
        return (plugin, platform, recorder)
    }

    func testCanDeviceVoiceRecordResolvesValue() {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        platform.canRecord = true
        let recorder = VoiceRecorderServiceFixtures.FakeRecorder()
        let (plugin, _, _) = makePlugin(platform: platform, recorder: recorder)
        let callSpy = PluginCallSpy()

        plugin.canDeviceVoiceRecord(callSpy.call)

        XCTAssertEqual(callSpy.resolvedValue as? Bool, true)
        XCTAssertNil(callSpy.rejected)
    }

    func testHasAudioRecordingPermissionResolvesValue() {
        let (plugin, _, _) = makePlugin(permissionGranted: false)
        let callSpy = PluginCallSpy()

        plugin.hasAudioRecordingPermission(callSpy.call)

        XCTAssertEqual(callSpy.resolvedValue as? Bool, false)
        XCTAssertNil(callSpy.rejected)
    }

    func testRequestAudioRecordingPermissionResolvesSuccess() {
        let expectation = expectation(description: "permission resolve")
        let plugin = TestVoiceRecorder()
        plugin.configureForTesting(
            service: nil,
            permissionRequester: { completion in
                completion(true)
            }
        )
        let callSpy = PluginCallSpy(onResolve: { expectation.fulfill() })

        plugin.requestAudioRecordingPermission(callSpy.call)

        wait(for: [expectation], timeout: 1.0)
        XCTAssertEqual(callSpy.resolvedValue as? Bool, true)
        XCTAssertNil(callSpy.rejected)
    }

    func testStartRecordingResolvesAndNotifiesInterruptionEvents() {
        let (plugin, _, recorder) = makePlugin()
        let callSpy = PluginCallSpy(options: [
            "directory": "CACHE",
            "subDirectory": "voice-tests"
        ])

        plugin.startRecording(callSpy.call)

        XCTAssertEqual(callSpy.resolvedValue as? Bool, true)
        XCTAssertEqual(recorder.options?.directory, "CACHE")
        XCTAssertEqual(recorder.options?.subDirectory, "voice-tests")

        recorder.onInterruptionBegan?()
        recorder.onInterruptionEnded?()
        XCTAssertEqual(
            plugin.notifiedEvents,
            ["voiceRecordingInterrupted", "voiceRecordingInterruptionEnded"]
        )
    }

    func testStartRecordingRejectsDeviceCannotRecordWithCanonicalCode() {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        platform.canRecord = false
        let recorder = VoiceRecorderServiceFixtures.FakeRecorder()
        let (plugin, _, _) = makePlugin(platform: platform, recorder: recorder)
        let callSpy = PluginCallSpy()

        plugin.startRecording(callSpy.call)

        XCTAssertEqual(callSpy.rejected?.message, "DEVICE_CANNOT_VOICE_RECORD")
        XCTAssertEqual(callSpy.rejected?.code, "DEVICE_CANNOT_VOICE_RECORD")
        XCTAssertNil(callSpy.resolvedData)
    }

    func testStopRecordingResolvesBase64WithoutUri() {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        platform.base64Payload = "BASE64"
        platform.durationMs = 1234
        let recorder = VoiceRecorderServiceFixtures.FakeRecorder()
        let (plugin, _, _) = makePlugin(platform: platform, recorder: recorder)
        let startCall = PluginCallSpy()
        plugin.startRecording(startCall.call)

        let stopExpectation = expectation(description: "stop resolve")
        let stopCall = PluginCallSpy(onResolve: { stopExpectation.fulfill() })

        plugin.stopRecording(stopCall.call)

        wait(for: [stopExpectation], timeout: 1.0)
        guard let payload = stopCall.resolvedPayload else {
            XCTFail("Expected base64 payload")
            return
        }
        XCTAssertEqual(payload["recordDataBase64"] as? String, "BASE64")
        XCTAssertEqual(payload["mimeType"] as? String, "audio/mp4")
        XCTAssertEqual(payload["fileExtension"] as? String, "m4a")
        XCTAssertEqual(payload["msDuration"] as? Int, 1234)
        XCTAssertNil(payload["uri"])
        XCTAssertNil(stopCall.rejected)
    }

    func testStopRecordingResolvesFileUri() {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        platform.durationMs = 2000
        let recorder = VoiceRecorderServiceFixtures.FakeRecorder()
        let (plugin, _, _) = makePlugin(platform: platform, recorder: recorder)
        let startCall = PluginCallSpy(options: [
            "directory": "CACHE"
        ])
        plugin.startRecording(startCall.call)

        let stopExpectation = expectation(description: "stop resolve normalized")
        let stopCall = PluginCallSpy(onResolve: { stopExpectation.fulfill() })

        plugin.stopRecording(stopCall.call)

        wait(for: [stopExpectation], timeout: 1.0)
        guard let payload = stopCall.resolvedPayload else {
            XCTFail("Expected file payload")
            return
        }
        XCTAssertEqual(payload["msDuration"] as? Int, 2000)
        XCTAssertEqual(payload["mimeType"] as? String, "audio/mp4")
        XCTAssertEqual(payload["fileExtension"] as? String, "m4a")
        XCTAssertNil(payload["recordDataBase64"])
        let uri = payload["uri"] as? String
        XCTAssertTrue(uri?.hasPrefix("file://") == true)
    }

    func testStopRecordingRejectsOnFailure() {
        let recorder = VoiceRecorderServiceFixtures.FakeRecorder()
        recorder.stopSuccess = false
        let (plugin, _, _) = makePlugin(recorder: recorder)
        let startCall = PluginCallSpy()
        plugin.startRecording(startCall.call)

        let stopExpectation = expectation(description: "stop reject")
        let stopCall = PluginCallSpy(onReject: { stopExpectation.fulfill() })

        plugin.stopRecording(stopCall.call)

        wait(for: [stopExpectation], timeout: 1.0)
        XCTAssertEqual(stopCall.rejected?.code, ErrorCodes.failedToMergeRecording)
        XCTAssertEqual(stopCall.rejected?.message, ErrorCodes.failedToMergeRecording)
    }

    func testPauseRecordingRejectsWhenServiceMissing() {
        let plugin = TestVoiceRecorder()
        plugin.configureForTesting(service: nil)
        let callSpy = PluginCallSpy()

        plugin.pauseRecording(callSpy.call)

        XCTAssertEqual(callSpy.rejected?.message, "RECORDING_HAS_NOT_STARTED")
        XCTAssertEqual(callSpy.rejected?.code, ErrorCodes.recordingHasNotStarted)
        XCTAssertNil(callSpy.resolvedData)
    }

    func testGetCurrentStatusResolvesStatus() {
        let (plugin, _, _) = makePlugin()
        let startCall = PluginCallSpy()
        plugin.startRecording(startCall.call)
        let statusCall = PluginCallSpy()

        plugin.getCurrentStatus(statusCall.call)

        let statusPayload = statusCall.resolvedData?["status"] as? String
        XCTAssertEqual(statusPayload, CurrentRecordingStatus.RECORDING.rawValue)
    }

    func testGetCurrentAmplitudeResolvesValue() {
        let (plugin, _, recorder) = makePlugin()
        recorder.amplitude = 0.42
        let startCall = PluginCallSpy()
        plugin.startRecording(startCall.call)
        let amplitudeCall = PluginCallSpy()

        plugin.getCurrentAmplitude(amplitudeCall.call)

        XCTAssertEqual(amplitudeCall.resolvedData?["value"] as? Double, 0.42)
    }

    func testStartRecordingRejectsAnUnknownFormatBeforeStarting() {
        let (plugin, _, recorder) = makePlugin()
        let callSpy = PluginCallSpy(options: ["format": "mp3"])

        plugin.startRecording(callSpy.call)

        XCTAssertEqual(callSpy.rejected?.message, "FORMAT_NOT_SUPPORTED")
        XCTAssertEqual(callSpy.rejected?.code, "FORMAT_NOT_SUPPORTED")
        XCTAssertNil(callSpy.resolvedData)
        XCTAssertNil(recorder.options)
    }

    func testStartRecordingRejectsAFormatThatIsNotAString() {
        let (plugin, _, recorder) = makePlugin()
        let callSpy = PluginCallSpy(options: ["format": 1])

        plugin.startRecording(callSpy.call)

        XCTAssertEqual(callSpy.rejected?.code, "FORMAT_NOT_SUPPORTED")
        XCTAssertNil(recorder.options)
    }

    func testStartRecordingTreatsANullFormatAsOmitted() {
        let (plugin, _, recorder) = makePlugin()
        let callSpy = PluginCallSpy(options: ["format": NSNull()])

        plugin.startRecording(callSpy.call)

        XCTAssertEqual(callSpy.resolvedValue as? Bool, true)
        XCTAssertNil(recorder.options?.format)
    }

    func testStartRecordingPassesTheRequestedFormat() {
        let (plugin, _, recorder) = makePlugin()
        let callSpy = PluginCallSpy(options: ["format": "m4a"])

        plugin.startRecording(callSpy.call)

        XCTAssertEqual(callSpy.resolvedValue as? Bool, true)
        XCTAssertEqual(recorder.options?.format, .m4a)
    }

    func testGetSupportedFormatsResolvesM4a() {
        let (plugin, _, _) = makePlugin()
        let callSpy = PluginCallSpy()

        plugin.getSupportedFormats(callSpy.call)

        XCTAssertEqual(callSpy.resolvedData?["formats"] as? [String], ["m4a"])
    }

    func testGetSupportedFormatsIsEmptyWhenTheDeviceCannotRecord() {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        platform.canRecord = false
        let (plugin, _, _) = makePlugin(platform: platform)
        let callSpy = PluginCallSpy()

        plugin.getSupportedFormats(callSpy.call)

        XCTAssertEqual(callSpy.resolvedData?["formats"] as? [String], [])
    }
}
