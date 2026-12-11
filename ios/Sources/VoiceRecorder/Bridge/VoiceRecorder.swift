import Foundation
import AVFoundation
import Capacitor

typealias PermissionRequester = (@escaping (Bool) -> Void) -> Void
typealias PermissionStatusProvider = () -> AVAudioSession.RecordPermission

/// Capacitor bridge for the VoiceRecorder plugin.
@objc(VoiceRecorder)
public class VoiceRecorder: CAPPlugin, CAPBridgedPlugin {
    /// Plugin identifier used by Capacitor.
    public let identifier = "VoiceRecorder"
    /// JavaScript name used for the plugin proxy.
    public let jsName = "VoiceRecorder"
    /// Supported plugin methods exposed to the JS layer.
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "canDeviceVoiceRecord", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAudioRecordingPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hasAudioRecordingPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startRecording", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopRecording", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pauseRecording", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resumeRecording", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getCurrentStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getCurrentAmplitude", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getSupportedFormats", returnType: CAPPluginReturnPromise)
    ]

    /// Service layer that performs recording operations.
    private var service: VoiceRecorderService?
    /// Permission requester used by the bridge.
    private var permissionRequester: PermissionRequester = { completion in
        // swiftlint:disable:next todo
        // TODO(capacitor-ios-17): replace with AVAudioApplication.requestRecordPermission(completionHandler:) once the Capacitor iOS minimum is 17.
        AVAudioSession.sharedInstance().requestRecordPermission(completion)
    }
    /// Permission status provider used by the bridge.
    private var permissionStatusProvider: PermissionStatusProvider = {
        // swiftlint:disable:next todo
        // TODO(capacitor-ios-17): replace with AVAudioApplication.shared.recordPermission once the Capacitor iOS minimum is 17.
        AVAudioSession.sharedInstance().recordPermission
    }

    /// Initializes dependencies after the plugin loads.
    override public func load() {
        super.load()
        service = VoiceRecorderService(
            platform: DefaultRecorderPlatform(),
            permissionChecker: { [weak self] in
                self?.doesUserGaveAudioRecordingPermission() ?? false
            }
        )
    }

    func configureForTesting(
        service: VoiceRecorderService?,
        permissionRequester: PermissionRequester? = nil,
        permissionStatusProvider: PermissionStatusProvider? = nil
    ) {
        self.service = service
        if let permissionRequester = permissionRequester {
            self.permissionRequester = permissionRequester
        }
        if let permissionStatusProvider = permissionStatusProvider {
            self.permissionStatusProvider = permissionStatusProvider
        }
    }

    /// Returns whether the device can record audio.
    @objc func canDeviceVoiceRecord(_ call: CAPPluginCall) {
        let canRecord = service?.canDeviceVoiceRecord() ?? false
        call.resolve(ResponseGenerator.fromBoolean(canRecord))
    }

    /// Requests microphone permission from the user.
    @objc func requestAudioRecordingPermission(_ call: CAPPluginCall) {
        permissionRequester { granted in
            if granted {
                call.resolve(ResponseGenerator.successResponse())
            } else {
                call.resolve(ResponseGenerator.failResponse())
            }
        }
    }

    /// Returns whether the app has microphone permission.
    @objc func hasAudioRecordingPermission(_ call: CAPPluginCall) {
        let hasPermission = service?.hasAudioRecordingPermission() ?? false
        call.resolve(ResponseGenerator.fromBoolean(hasPermission))
    }

    /// Starts a recording session with optional file output.
    @objc func startRecording(_ call: CAPPluginCall) {
        guard let service = service else {
            call.reject(ErrorCodes.failedToRecord, ErrorCodes.failedToRecord)
            return
        }

        var format: RecordingFormat?
        // getString returns nil for a value that is not a string, so read the raw value to reject it as well.
        if let rawFormat = call.options["format"], !(rawFormat is NSNull) {
            guard let value = rawFormat as? String, let parsed = RecordingFormat(rawValue: value) else {
                call.reject(ErrorCodes.formatNotSupported, ErrorCodes.formatNotSupported)
                return
            }
            format = parsed
        }
        let directory: String? = call.getString("directory")
        let subDirectory: String? = call.getString("subDirectory")
        let recordOptions = RecordOptions(directory: directory, subDirectory: subDirectory, format: format)
        do {
            try service.startRecording(
                options: recordOptions,
                onInterruptionBegan: { [weak self] in
                    self?.notifyListeners("voiceRecordingInterrupted", data: [:])
                },
                onInterruptionEnded: { [weak self] in
                    self?.notifyListeners("voiceRecordingInterruptionEnded", data: [:])
                }
            )
            call.resolve(ResponseGenerator.successResponse())
        } catch let error as VoiceRecorderServiceError {
            call.reject(error.code, error.code, error.underlyingError ?? error)
        } catch {
            call.reject(ErrorCodes.failedToRecord, ErrorCodes.failedToRecord, error)
        }
    }

    /// Lists the formats that `startRecording` can be asked to produce.
    @objc func getSupportedFormats(_ call: CAPPluginCall) {
        let formats = service?.getSupportedFormats() ?? []
        call.resolve(["formats": formats.map { $0.rawValue }])
    }

    /// Stops recording and returns the audio payload.
    @objc func stopRecording(_ call: CAPPluginCall) {
        guard let service = service else {
            call.reject(ErrorCodes.failedToFetchRecording, ErrorCodes.failedToFetchRecording)
            return
        }

        service.stopRecording { result in
            DispatchQueue.main.async {
                switch result {
                case .success(let recordData):
                    call.resolve(ResponseGenerator.dataResponse(RecordDataMapper.toDictionary(recordData)))
                case .failure(let error):
                    call.reject(error.code, error.code, error.underlyingError ?? error)
                }
            }
        }
    }

    /// Pauses a recording session if supported.
    @objc func pauseRecording(_ call: CAPPluginCall) {
        guard let service = service else {
            call.reject(ErrorCodes.recordingHasNotStarted, ErrorCodes.recordingHasNotStarted)
            return
        }

        do {
            call.resolve(ResponseGenerator.fromBoolean(try service.pauseRecording()))
        } catch let error as VoiceRecorderServiceError {
            call.reject(error.code, error.code, error.underlyingError ?? error)
        } catch {
            call.reject(ErrorCodes.failedToRecord, ErrorCodes.failedToRecord, error)
        }
    }

    /// Resumes a paused recording session if supported.
    @objc func resumeRecording(_ call: CAPPluginCall) {
        guard let service = service else {
            call.reject(ErrorCodes.recordingHasNotStarted, ErrorCodes.recordingHasNotStarted)
            return
        }

        do {
            call.resolve(ResponseGenerator.fromBoolean(try service.resumeRecording()))
        } catch let error as VoiceRecorderServiceError {
            call.reject(error.code, error.code, error.underlyingError ?? error)
        } catch {
            call.reject(ErrorCodes.failedToRecord, ErrorCodes.failedToRecord, error)
        }
    }

    /// Returns the current recording status.
    @objc func getCurrentStatus(_ call: CAPPluginCall) {
        let status = service?.getCurrentStatus() ?? .NONE
        call.resolve(ResponseGenerator.statusResponse(status))
    }

    /// Returns the current input amplitude.
    @objc func getCurrentAmplitude(_ call: CAPPluginCall) {
        call.resolve(ResponseGenerator.dataResponse(service?.getCurrentAmplitude() ?? 0))
    }

    /// Returns whether AVAudioSession reports granted permission.
    func doesUserGaveAudioRecordingPermission() -> Bool {
        return permissionStatusProvider() == AVAudioSession.RecordPermission.granted
    }
}
