# Opt-in m4a Recording Format and Recording Metadata — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

## Context

Each platform returns a different audio format today: Android ADTS `.aac`, iOS `.m4a`, and web whatever `MediaRecorder` probes first. Apps that sync recordings across devices must convert them. Issue #513 (https://github.com/independo-gmbh/capacitor-voice-recorder/issues/513) specifies the fix:
- an opt-in `format: 'm4a'` (AAC-LC in MP4);
- a `getSupportedFormats()` capability query;
- a new error, `FORMAT_NOT_SUPPORTED`;
- best-effort recording metadata (`codecs`, `sampleRate`, `channels`, `averageBitrate`, `sizeBytes`).

It ships as a 9.x minor release.

**Goal:** Callers can request `m4a` and get exactly that format on iOS, Android and supporting browsers, or a `FORMAT_NOT_SUPPORTED` rejection. Every result carries metadata.

**Architecture:** The format is a closed enum, parsed at each bridge. Unknown values are rejected there. Each platform maps the format to an output spec: encoder settings, MIME type and extension. Metadata is read from the final file after stop, inside its own try/catch. Fields that fail become `null`, and the recording is never lost.

**Tech Stack:** TypeScript (Jest + ts-jest), Android Java (JUnit 4, Mockito, `MediaRecorder`, `MediaExtractor`, `MediaCodecList`), iOS Swift (XCTest, `AVAudioRecorder`, `AVAudioFile`).

**Spec:** GitHub issue #513 body (local copy: `/private/tmp/claude-501/-Users-konstantin-WebstormProjects-capacitor-voice-recorder/b87c0f87-6105-4040-a77d-da4bb758031e/scratchpad/issue-body.md`). At execution start, copy this plan to `docs/superpowers/plans/2026-12-11-recording-format.md`.

## Global Constraints

- Floors stay at iOS 16 and Android minSdk 26. No new dependencies on any platform.
- `RecordingFormat = 'm4a'` only. Values are case-sensitive, so `'M4A'` is unknown and rejected.
- m4a output:
  - container MP4, codec AAC-LC (`mp4a.40.2`);
  - extension `m4a`, `mimeType` `audio/mp4` (bare);
  - targets 44100 Hz, mono, 64000 bps. Keep the bitrate in one constant per platform, because the listening test may change it.
- Without `format`, output, MIME strings, bitrate and extension stay byte-for-byte unchanged on every platform:
  - Android: ADTS, 96 kbps, `.aac`, `audio/aac`;
  - iOS: no bitrate key;
  - web: the probe key returned as `mimeType`, codec parameters included.
- Metadata fields are always present. Unknown values are `null`, never omitted:
  - Android writes `JSONObject.NULL`, because `put(key, null)` removes the key.
  - iOS writes `NSNull()`.
- `averageBitrate = round(sizeBytes * 8000 / msDuration)`. It is `null` when `msDuration` is not finite or is `<= 0`.
- Metadata extraction never fails a recording. Only evidence that a requested format was not produced fails it, with `FAILED_TO_FETCH_RECORDING`.
- A rejected format request leaves no active microphone, no temporary file and no reserved session. An immediate retry with the default format succeeds.
- Start-error precedence on all platforms:
  1. unknown format (rejected at the bridge);
  2. `DEVICE_CANNOT_VOICE_RECORD`;
  3. `FORMAT_NOT_SUPPORTED`;
  4. `MISSING_PERMISSION`;
  5. the existing checks.
- Release: `feat:` commits with no `BREAKING CHANGE` footer. The PR description lists the TypeScript effects: new required nullable result fields, a new required plugin method, and a new error-union member.
- Branch `feat/recording-format` from `dev`; open the PR to `dev`.

## Review Focus

1. **Android base64 path when metadata reading throws.** `stopRecording` still returns the audio, with null metadata. `finally` deletes the temp file, so a throw that escapes would lose the recording. The test is in Task 5.
2. **Chrome advertises `audio/mp4;codecs="mp4a.40.2"` but `recorder.mimeType` reports Opus.** `startRecording` rejects with `FORMAT_NOT_SUPPORTED`, the tracks are stopped and the reservation is released. A default retry then succeeds. The test is in Task 3.
3. **Firefox (no MP4) with `format: 'm4a'`.** The call rejects with `FORMAT_NOT_SUPPORTED`, and `getUserMedia` is never called. The test is in Task 3.
4. **Zero or NaN duration.** `averageBitrate` is `null`, not `Infinity` or `NaN`. Tests are in Tasks 2, 5 and 7.
5. **Native null fields.** Keys are present with JSON `null` and are not dropped by the bridge. Tests are in Tasks 5 and 7, in the mapper tests.

---

### Task 1: `FORMAT_NOT_SUPPORTED` error code on every platform

**Files:**
- Modify: `test/contract/voice-recorder-contract.json` (`errors`).
- Modify: `src/core/error-codes.ts` (`VOICE_RECORDER_ERROR_CODES`).
- Modify: `src/definitions.ts`:
  - add the code to the `VoiceRecorderErrorCode` union;
  - add a row to the error table in the `startRecording` JSDoc.
- Modify: `src/platform/web/predefined-web-responses.ts`. Add `formatNotSupportedError = () => codedError('FORMAT_NOT_SUPPORTED')`.
- Modify: `android/.../core/ErrorCodes.java`. Add `FORMAT_NOT_SUPPORTED`.
- Modify: `ios/Sources/VoiceRecorder/Core/ErrorCodes.swift`. Add `formatNotSupported`.
- Test: `test/contract/error-codes.test.ts`. It already enforces all five sources.

**Interfaces:**
- Produces:
  - `formatNotSupportedError(): VoiceRecorderError` (web);
  - `ErrorCodes.FORMAT_NOT_SUPPORTED` (Java);
  - `ErrorCodes.formatNotSupported` (Swift).

- [ ] **Step 1:** Add `"FORMAT_NOT_SUPPORTED"` to the contract JSON `errors`.
- [ ] **Step 2:** Run `pnpm test -- test/contract`. Expected: FAIL in `error-codes.test.ts`. Every source mismatches.
- [ ] **Step 3:** Add the code to the other five files listed above.
- [ ] **Step 4:** Run `pnpm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: add FORMAT_NOT_SUPPORTED error code`.

### Task 2: Web recording metadata

**Files:**
- Modify: `src/definitions.ts`. Add `RecordingMetadata` exactly as in spec Step 2, with the spec's JSDoc. `Base64RecordingValue` and `UriRecordingValue` both `extends RecordingMetadata`.
- Create: `src/core/recording-metadata.ts`.
- Modify: `src/core/recording-contract.ts`. `normalizeRecordingData` copies the five fields on both branches and turns `undefined` into `null`.
- Modify: `src/platform/web/get-blob-duration.ts`. Return the decoded info; keep `base64ToArrayBuffer`.
- Modify: `src/platform/web/VoiceRecorderImpl.ts`:
  - `createSession` passes `recorder.mimeType` to `saveRecording`;
  - `saveRecording` builds the metadata.
- Modify: `test/contract/voice-recorder-contract.json`. Add `"metadataFields": ["codecs","sampleRate","channels","averageBitrate","sizeBytes"]` and `"metadataAbsence": "null-when-unknown"`.
- Modify: `test/contract/contract-vectors.test.ts`. Assert the new keys exactly.
- Modify: `test/contract/record-data-keys.test.ts`. Add `metadata fields appear in src/definitions.ts`.
- Test: `test/core/recording-metadata.test.ts` (new).
- Test: `test/web/voice-recorder-service.test.ts`.
- Test: `test/web/voice-recorder-impl.test.ts`. Update the `get-blob-duration` mock to return `{ durationSeconds: 1.5, channels: 1 }`.

**Interfaces:**
- Produces, in `src/core/recording-metadata.ts`:
  - `calculateAverageBitrate(sizeBytes: number, msDuration: number): number | null`.
  - `parseCodecsParameter(mimeType: string | null | undefined): string | null`. It returns the `codecs=` value, with quotes removed and whitespace trimmed, or `null`.
  - `resolveCodecs(probeKey: string, recorderMimeType: string | null | undefined): string | null`. It prefers the recorder's codecs parameter, then the probe key's, then `null`.
- Produces, in `get-blob-duration.ts`: `default async function getBlobAudioInfo(blob: Blob | string): Promise<{ durationSeconds: number; channels: number | null }>`. It renames the existing default export; update every import.

Steps:

- [ ] **Step 1: Write the failing tests.**
  - `test/core/recording-metadata.test.ts`:
    - `calculateAverageBitrate(8000, 1000) === 64000`;
    - `calculateAverageBitrate(1, 3) === 3` (rounding);
    - `0`, `-1` and `NaN` durations return `null`.
    - `parseCodecsParameter('audio/mp4;codecs="mp4a.40.2"') === 'mp4a.40.2'`;
    - `parseCodecsParameter('audio/webm;codecs=opus') === 'opus'`;
    - `parseCodecsParameter('audio/aac') === null`.
    - `resolveCodecs('audio/webm;codecs=opus', 'audio/webm;codecs=vorbis') === 'vorbis'`;
    - `resolveCodecs('audio/webm;codecs=opus', '') === 'opus'`.
  - `voice-recorder-impl.test.ts`, recording flow:
    - The result includes `sizeBytes === blob.size`, `channels === 1` and `sampleRate === null`.
    - `averageBitrate` equals `calculateAverageBitrate(size, 1500)`.
    - `codecs` is `null` for the default `audio/aac` probe.
    - All of this holds for both the base64 and URI paths.
  - `voice-recorder-service.test.ts`: the normaliser keeps all five fields and maps a missing `codecs` to `null`.
- [ ] **Step 2:** Run `pnpm test`. Expected: FAIL. The module is missing and the fields are absent.
- [ ] **Step 3:** Implement the helpers, `getBlobAudioInfo` (`channels = audioBuffer.numberOfChannels`), the `saveRecording` metadata and the normaliser. The `RecordingMetadata` type is in place, so `tsc` forces every result literal to include the fields.
- [ ] **Step 4:** Run `pnpm test && pnpm lint && pnpm build`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: report recording metadata on web`.

### Task 3: Web `format` option and `getSupportedFormats`

**Files:**
- Modify: `src/definitions.ts`. Add `RecordingFormat`, `RecordingOptions.format`, `FormatCapabilityOptions` and `SupportedFormatsResult { formats: RecordingFormat[] }`. Add `getSupportedFormats(options?)` to `VoiceRecorderPlugin`, with the spec's JSDoc.
- Modify: `src/web.ts`.
- Modify: `src/service/VoiceRecorderService.ts` (the `VoiceRecorderPlatform` interface plus a pass-through).
- Modify: `src/adapters/VoiceRecorderWebAdapter.ts`.
- Modify: `src/platform/web/VoiceRecorderImpl.ts`.
- Test: `test/web/voice-recorder-impl.test.ts`.
- Test: `test/web/voice-recorder-service.test.ts`.

**Interfaces:**
- Consumes from Task 1: `formatNotSupportedError()`.
- Consumes from Task 2: `resolveCodecs(...)`.
- Produces, in `VoiceRecorderImpl.ts`:
  - `FORMAT_MIME_CANDIDATES: Record<RecordingFormat, readonly string[]> = { m4a: ['audio/mp4;codecs="mp4a.40.2"', 'audio/mp4;codecs=mp4a.40.2'] }`. It contains explicit keys only; bare `audio/mp4` is not a candidate.
  - `static getSupportedMimeType(options?: { requirePlaybackSupport?: boolean; candidates?: readonly string[] }): string | null`. Existing callers keep the current list when `candidates` is omitted.
  - `static getSupportedFormats(options?: FormatCapabilityOptions): Promise<{ formats: RecordingFormat[] }>`.
  - `static isKnownFormat(value: unknown): value is RecordingFormat`.
  - `static contradictsFormat(format: RecordingFormat, recorderMimeType: string): boolean`. For `m4a`, it returns true when the recorder type is non-empty and either is not `audio/mp4`, or has a codecs parameter that does not start with `mp4a.40.2`.

Behaviour of `startRecording`, in order, inside the existing reservation `try`:
1. A `format` that is not undefined and not known throws `formatNotSupportedError()`.
2. The existing `canDeviceVoiceRecord(options)` check on the default list runs unchanged.
3. When `format` is set, `getSupportedMimeType({ requirePlaybackSupport, candidates })` must not return null. Otherwise throw `formatNotSupportedError()` before the permission check and `getUserMedia`.
4. `createSession` uses the same candidate selection.
5. After `recorder.start()`, if `contradictsFormat(format, recorder.mimeType)` is true:
   - stop the recorder and the tracks;
   - throw `formatNotSupportedError()`.

   The existing `catch` releases the reservation.
6. In the result, with a format: `mimeType: 'audio/mp4'`, `fileExtension: 'm4a'`, and `codecs` from `resolveCodecs`. Without a format, the current behaviour is unchanged.

`getSupportedFormats`:
- It returns `[]` when `MediaRecorder` is unavailable.
- Otherwise it returns every format whose candidates resolve under `requirePlaybackSupport`.
- It never calls `getUserMedia` or a permission query.

- [ ] **Step 1: Write the failing tests.** Configure `isTypeSupported` and `canPlayType` per test.
  - `getSupportedFormats`:
    - returns `['m4a']` when `audio/mp4;codecs="mp4a.40.2"` is supported;
    - returns `[]` when only `audio/webm;codecs=opus` is supported;
    - returns `[]` when `canPlayType` returns `''` and `requirePlaybackSupport` is true, but `['m4a']` when it is false;
    - returns `[]` when `MediaRecorder` is undefined;
    - leaves `getUserMedia` and `permissions.query` with zero calls.
  - `startRecording({format:'m4a'})`:
    - On a webm-only browser it rejects with `FORMAT_NOT_SUPPORTED`. `getUserMedia` is not called, and a following `startRecording()` resolves (Review Focus 3).
    - With `format: 'mp3' as any` it rejects with `FORMAT_NOT_SUPPORTED`.
    - When the mock `mimeType` after start is `audio/mp4;codecs=opus`, it rejects with `FORMAT_NOT_SUPPORTED`. The track `stop` is called, and a following `startRecording()` resolves (Review Focus 2).
    - On success, the result has `mimeType === 'audio/mp4'`, `fileExtension === 'm4a'` and `codecs === 'mp4a.40.2'`. The `MediaRecorder` constructor received `audio/mp4;codecs="mp4a.40.2"`.
  - The default `startRecording()` still yields the probe key as `mimeType` (a regression guard).
  - With session A stopping and session B started with a format, A's late `onstop` does not alter B's result.
- [ ] **Step 2:** Run `pnpm test`. Expected: FAIL.
- [ ] **Step 3:** Implement per the interfaces and the behaviour list above.
- [ ] **Step 4:** Run `pnpm test && pnpm lint && pnpm build`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: add opt-in m4a recording format on web`.

### Task 4: Android `format` option and `getSupportedFormats`

**Files** (base `android/src/main/java/app/independo/capacitorvoicerecorder/`):
- Create: `core/RecordingFormat.java`.
- Create: `core/OutputSpec.java`.
- Modify: `core/RecordOptions.java`. Add the component `RecordingFormat format`, plus a two-argument constructor that delegates with `null`. This keeps the roughly 36 existing call sites compiling.
- Modify: `VoiceRecorder.java`:
  - `startRecording` parses `format`;
  - add the new `@PluginMethod getSupportedFormats(PluginCall)`. It resolves `{ formats: [...] }`.
- Modify: `adapters/RecorderPlatform.java`. Add `boolean isFormatSupported(RecordingFormat format)`.
- Modify: `platform/DefaultRecorderPlatform.java`. Use `new MediaCodecList(REGULAR_CODECS).findEncoderForFormat(MediaFormat.createAudioFormat("audio/mp4a-latm", 44100, 1)) != null`.
- Modify: `platform/CustomMediaRecorder.java`. `generateMediaRecorder()` and the temp-file suffix use `OutputSpec`.
- Modify: `service/VoiceRecorderService.java`:
  - `startRecording` checks the format after `canDeviceVoiceRecord`;
  - `stopRecording` uses the `OutputSpec` MIME type and extension instead of the hardcoded `"audio/aac", "aac"`;
  - add `getSupportedFormats()`.
- Tests:
  - `android/src/test/.../core/RecordingFormatTest.java` (new);
  - `CustomMediaRecorderTest`;
  - `service/VoiceRecorderServiceStartTest`;
  - `VoiceRecorderServiceStopTest`;
  - `VoiceRecorderTest`.

**Interfaces:**
- Produces:
  - `enum RecordingFormat { M4A; String value(); static RecordingFormat parse(String raw) throws IllegalArgumentException }`. It returns `null` for null input and throws for an unknown value. Matching is case-sensitive: only `"m4a"`.
  - `record OutputSpec(int outputFormat, int audioEncoder, int bitRate, int sampleRate, Integer channels, String mimeType, String fileExtension)`. Construct it with `static OutputSpec forFormat(RecordingFormat format)`:
    - for `null`: `(AAC_ADTS, AAC, 96000, 44100, null, "audio/aac", "aac")`. `channels` stays null, so `setAudioChannels` is not called and the default is unchanged.
    - for `M4A`: `(MPEG_4, AAC, M4A_BIT_RATE = 64000, 44100, 1, "audio/mp4", "m4a")`.
  - `List<RecordingFormat> VoiceRecorderService.getSupportedFormats()`. It returns empty when `!platform.canDeviceVoiceRecord()`.
- At the bridge, an unknown `format` rejects with `FORMAT_NOT_SUPPORTED` before the service is called.

- [ ] **Step 1: Write the failing tests.**
  - `RecordingFormat.parse`:
    - `"m4a"` returns `M4A`;
    - `null` returns `null`;
    - `"M4A"` and `"mp3"` throw.
  - `CustomMediaRecorderTest`:
    - with M4A it verifies `setOutputFormat(MPEG_4)`, `setAudioEncodingBitRate(64000)` and `setAudioChannels(1)`, and the temp file ends in `.m4a`;
    - the default verifies `AAC_ADTS`, `96000` and `never().setAudioChannels`.
  - `ServiceStartTest`: when `isFormatSupported(M4A)` is false, the call throws `FORMAT_NOT_SUPPORTED` and `createRecorder` is never called.
  - `ServiceStopTest`: M4A options yield `audio/mp4` and `m4a`; the default still yields `audio/aac` and `aac`.
  - `VoiceRecorderTest`:
    - `format: "mp3"` rejects with `FORMAT_NOT_SUPPORTED`;
    - `getSupportedFormats` resolves `{"formats":["m4a"]}`.
- [ ] **Step 2:** Run `pnpm test:android`. Expected: FAIL.
- [ ] **Step 3:** Implement per the interfaces.
- [ ] **Step 4:** Run `pnpm test:android` and `pnpm verify:android`. Expected: PASS. The R8 mapping check picks up the new `@PluginMethod`.
- [ ] **Step 5:** Commit `feat: add opt-in m4a recording format on android`.

### Task 5: Android recording metadata

**Files:**
- Create: `core/RecordingMetadata.java`.
- Create: `core/AudioTrackInfo.java`.
- Create: `adapters/AudioTrackInspector.java`.
- Create: `platform/MediaExtractorTrackInspector.java`.
- Modify: `core/RecordData.java`. Hold a `RecordingMetadata`; add a constructor overload so the existing tests compile.
- Modify: `adapters/RecordDataMapper.java`. Write the five keys flat. A null becomes `JSONObject.NULL`.
- Modify: `adapters/RecorderPlatform.java`. Add `AudioTrackInfo inspectTrack(File file) throws Exception`.
- Modify: `platform/DefaultRecorderPlatform.java`. Delegate to `MediaExtractorTrackInspector`.
- Modify: `service/VoiceRecorderService.java`. Read the metadata inside `try`, before `finally` deletes the file.
- Modify: `test/contract/record-data-keys.test.ts`. Assert that the `metadataFields` keys appear in `RecordDataMapper.java`.
- Tests:
  - `RecordingMetadataTest` (new);
  - `RecordDataMapperTest`;
  - `VoiceRecorderServiceStopTest`.

**Interfaces:**
- Produces:
  - `record AudioTrackInfo(String mime, Integer sampleRate, Integer channels, Integer aacProfile)`.
  - `record RecordingMetadata(String codecs, Integer sampleRate, Integer channels, Long averageBitrate, long sizeBytes)`, constructed with:
    - `static RecordingMetadata from(AudioTrackInfo info /* nullable */, long sizeBytes, int msDuration, OutputSpec spec)`;
    - `static Long averageBitrate(long sizeBytes, int msDuration)`, which returns null when `msDuration <= 0`.
  - The codecs rule:
    - info mime `audio/mp4a-latm` and `aacProfile == 2` gives `"mp4a.40.2"`;
    - `aacProfile == 5` gives `"mp4a.40.5"`;
    - when `aacProfile` is absent and `spec.audioEncoder == AudioEncoder.AAC`, the result is `"mp4a.40.2"`, because `AudioEncoder.AAC` is AAC-LC by API definition;
    - otherwise `null`.
  - `MediaExtractorTrackInspector` reads track 0's `KEY_MIME`, `KEY_SAMPLE_RATE`, `KEY_CHANNEL_COUNT` and `KEY_AAC_PROFILE`, each when present, and always calls `release()`.

Service rules:
- `sizeBytes = recordedFile.length()`.
- If `inspectTrack` throws, `info` is null and nothing else changes.
- If the format is M4A and `info.mime` is non-null and not `audio/mp4a-latm`, throw `FAILED_TO_FETCH_RECORDING`. This is the only evidence-based failure.

- [ ] **Step 1: Write the failing tests.**
  - `RecordingMetadataTest`:
    - `averageBitrate(8000, 1000) == 64000L`; a duration of `0` gives `null`;
    - the profile 2 and profile 5 cases;
    - a null `info` gives all-null fields except `sizeBytes`.
  - `RecordDataMapperTest`: null fields produce `has("codecs") && isNull("codecs")` (Review Focus 5).
  - `ServiceStopTest`:
    - With `inspectTrack` throwing `RuntimeException` and no directory (base64), the call returns data with the base64 and null `codecs`. `deleteOutputFile` is still called (Review Focus 1).
    - M4A with `mime` `audio/opus` throws `FAILED_TO_FETCH_RECORDING`.
    - A duration of `0` gives a null `averageBitrate`.
- [ ] **Step 2:** Run `pnpm test:android` and `pnpm test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm test:android && pnpm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: report recording metadata on android`.

### Task 6: iOS `format` option and `getSupportedFormats`

**Files** (base `ios/Sources/VoiceRecorder/`):
- Create: `Core/RecordingFormat.swift`.
- Modify: `Core/RecordOptions.swift`. Add `let format: RecordingFormat?` with a default of `nil` in a memberwise-compatible init, so the roughly 23 test call sites compile.
- Modify: `Bridge/VoiceRecorder.swift`:
  - parse `format` in `startRecording`; an unknown value rejects with `formatNotSupported`;
  - add `getSupportedFormats` to `pluginMethods` (`CAPPluginMethod(name: "getSupportedFormats", returnType: CAPPluginReturnPromise)`) and as an `@objc` func.
- Modify: `Platform/CustomMediaRecorder.swift`. `settings` comes from the options at init. Every resumed segment reuses the same `settings`; assert this in a test.
- Modify: `Service/VoiceRecorderService.swift`. Add `getSupportedFormats() -> [RecordingFormat]`: `[.m4a]` when `platform.canDeviceVoiceRecord()`, else `[]`.
- Tests (`ios/Tests/VoiceRecorderTests/`):
  - `CustomMediaRecorderTests`;
  - `VoiceRecorderBridgeTests`;
  - `VoiceRecorderServiceStartTests`.

**Interfaces:**
- Produces:
  - `enum RecordingFormat: String { case m4a }`. Parse it with `RecordingFormat(rawValue:)`; nil from a non-nil string means unknown.
  - `static let m4aBitRate = 64000` in `CustomMediaRecorder`.
  - Settings with `.m4a`: the current dictionary plus `AVEncoderBitRateKey: m4aBitRate`. With `nil`: the current dictionary, unchanged.

- [ ] **Step 1: Write the failing tests.**
  - The fake factory captures the settings:
    - `.m4a` includes `AVEncoderBitRateKey == 64000`;
    - `nil` has no `AVEncoderBitRateKey`;
    - after an interruption and a resume, the second segment's settings equal the first's.
  - Bridge:
    - `format: "mp3"` rejects with code `FORMAT_NOT_SUPPORTED`;
    - `getSupportedFormats` resolves `["formats": ["m4a"]]`.
- [ ] **Step 2:** Run `pnpm test:ios`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm test:ios && pnpm swiftlint && pnpm verify:ios`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: add opt-in m4a recording format on ios`.

### Task 7: iOS recording metadata

**Files:**
- Create: `Core/RecordingMetadata.swift`.
- Modify: `Core/RecordData.swift`. Add `let metadata: RecordingMetadata`.
- Modify: `Adapters/RecordDataMapper.swift`. Write the five keys flat. A nil becomes `NSNull()`.
- Modify: `Adapters/RecorderPlatform.swift`. Add `func inspectAudioFile(_ url: URL) -> AudioFileInfo?`.
- Modify: `Adapters/DefaultRecorderPlatform.swift`. Use `AVAudioFile(forReading:)`, then `fileFormat`:
  - `sampleRate`;
  - `channelCount`;
  - `streamDescription.pointee.mFormatID`.
- Modify: `Service/VoiceRecorderService.swift`. Stop reads the metadata from the final merged URL, and gets the size from `FileManager.attributesOfItem(...)[.size]`.
- Modify: `test/contract/record-data-keys.test.ts`. Assert the `metadataFields` keys appear in `RecordDataMapper.swift`.
- Tests:
  - `RecordingMetadataTests` (new);
  - `RecordDataMapperTests`;
  - `VoiceRecorderServiceStopTests`;
  - `DefaultRecorderPlatformTests`, using an `AudioFixtures` m4a.

**Interfaces:**
- Produces:
  - `struct AudioFileInfo { let formatID: AudioFormatID; let sampleRate: Int?; let channels: Int? }`.
  - `struct RecordingMetadata { codecs: String?; sampleRate: Int?; channels: Int?; averageBitrate: Int?; sizeBytes: Int }`, with:
    - `static func make(info: AudioFileInfo?, sizeBytes: Int, msDuration: Int) -> RecordingMetadata`;
    - the codecs rule: `kAudioFormatMPEG4AAC` gives `"mp4a.40.2"`, `kAudioFormatMPEG4AAC_HE` gives `"mp4a.40.5"`, anything else gives `nil`.
- Service rule: if the format is `.m4a`, `info` is non-nil and `info.formatID != kAudioFormatMPEG4AAC`, throw `failedToFetchRecording`. A nil `info` never fails.

- [ ] **Step 1: Write the failing tests.**
  - `make(info: nil, sizeBytes: 100, msDuration: 0)` gives all-nil fields except `sizeBytes == 100`.
  - An AAC `formatID` gives `"mp4a.40.2"`.
  - The mapper emits `NSNull` for nil values, and the keys are present (Review Focus 5).
  - The service stop with a platform that returns nil info still succeeds.
  - The fixture m4a gives `sampleRate == 44100` and `channels == 1`.
- [ ] **Step 2:** Run `pnpm test:ios` and `pnpm test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm test:ios && pnpm test && pnpm swiftlint`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: report recording metadata on ios`.

### Task 8: Docs, example app, consumer type check

**Files:**
- Modify: `README.md`:
  - Replace "Format and MIME type" with a format section. It covers the option, the support matrix (iOS, Android, Safari 14.1+ and Chrome with AAC: yes; Firefox: `FORMAT_NOT_SUPPORTED`), what a `null` metadata value means, and the `` `${mimeType}; codecs="${codecs}"` `` recipe.
  - Add `FORMAT_NOT_SUPPORTED` to the error table.
- Regenerate `docs/api.md` with `pnpm docgen`, which runs during `pnpm build`.
- Modify: `scripts/check-consumer-types.js`. Add a consumer that calls `getSupportedFormats()` and `startRecording({format: 'm4a'})`, then reads `value.codecs` (`string | null`) and `value.sizeBytes` (`number`).
- Modify: `example/src/js/script.js` and its HTML. Add a "Request m4a" checkbox and show `getSupportedFormats()` and the metadata, for device verification.

- [ ] **Step 1:** Update the files.
- [ ] **Step 2:** Run `pnpm build && node scripts/check-consumer-types.js`. Expected: exit code 0.
- [ ] **Step 3:** Run `pnpm verify`. Expected: the iOS, Android and web builds all pass.
- [ ] **Step 4:** Commit `docs: document the m4a recording format and metadata`.

## Verification (before merging the PR)

1. `pnpm test`, `pnpm lint`, `pnpm swiftlint`, `pnpm verify` and `node scripts/check-consumer-types.js` all pass.
2. Listening test (an open question in the spec): record quiet speech, atypical speech and background noise at 64 kbps. If speech is not intelligible enough, raise the three bitrate constants before merging.
3. Real-device matrix with the example app. Run `ffprobe -show_streams -show_format` on every m4a, and expect `codec_name=aac`, `profile=LC` and `format_name` starting with `mov,mp4,m4a`.

| Environment | What to check |
|---|---|
| Android API 26 emulator | The default stays ADTS; explicit m4a works |
| Recent physical Android | Encoding, playback, and interruption with m4a |
| iOS 16 simulator | Recording and playback |
| Recent physical iPhone | Interruption, resume, and merged output |
| Safari on macOS and iOS | Output is AAC-LC |
| Chrome on Windows, macOS, Linux and Android | `getSupportedFormats` matches the actual output |
| Firefox | `FORMAT_NOT_SUPPORTED`, then a successful default recording |

4. PR description: list the affected platforms (web, Android, iOS), the test evidence and the TypeScript effects for the release notes. After semantic-release publishes, copy those effects into the GitHub release notes.

## Execution

Recommended: **subagent-driven**, one task per subagent, with a reviewer after each task. The tasks span three languages and share only the small interfaces listed above. A shipped mistake, such as a lost recording or a silent format change, is costly, so per-task review pays off. Order: Tasks 1, 2 and 3, then 4 and 5, then 6 and 7, then 8. The Android tasks (4 and 5) and the iOS tasks (6 and 7) are independent of each other once Task 1 is done.
