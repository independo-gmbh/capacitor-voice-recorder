# Normalized Contract Only (#503) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the normalized response and canonical error contract the only behavior on web, Android and iOS, and release it as part of 9.0.0.

**Architecture:** Delete the `responseFormat` switch and every legacy branch. Each platform keeps one mapper that builds the normalized `stopRecording()` payload. Every rejection uses the canonical code as both message and code. One contract file (`test/contract/voice-recorder-contract.json`) lists the canonical codes and the record-data fields. Jest contract tests check that the TS union, `ErrorCodes.java` and `ErrorCodes.swift` match that list exactly.

**Tech Stack:** TypeScript/Jest, Java/JUnit + Mockito (Android), Swift/XCTest (iOS), `@capacitor/docgen`.

**Spec:** GitHub issue #503 (`gh issue view 503`).

## Global Constraints

- Canonical error codes (exactly these 10): `MISSING_PERMISSION`, `ALREADY_RECORDING`, `MICROPHONE_BEING_USED`, `DEVICE_CANNOT_VOICE_RECORD`, `FAILED_TO_RECORD`, `EMPTY_RECORDING`, `RECORDING_HAS_NOT_STARTED`, `FAILED_TO_FETCH_RECORDING`, `FAILED_TO_MERGE_RECORDING`, `COULD_NOT_QUERY_PERMISSION_STATUS`. `NOT_SUPPORTED_OS_VERSION` and `CANNOT_RECORD_ON_THIS_PHONE` are removed.
- Every rejection: message equals code. Native: `call.reject(code, code, cause)`. Web: `Error` with `message === code` and a `code` property.
- `stopRecording()` value: `msDuration`, `mimeType`, `fileExtension`, and exactly one of `uri` or `recordDataBase64`. No empty strings, no `null`. Native `uri` starts with `file://`.
- A configured `plugins.VoiceRecorder.responseFormat` is ignored on every platform. No code reads it.
- Public TS types: `RecordingData { value: RecordingValue }`, `RecordingValue = Base64RecordingValue | UriRecordingValue`, `VoiceRecorderErrorCode` string union. All exported from `src/definitions.ts` (re-exported by `src/index.ts`).
- Do not touch the `sdkIntProvider` audio-focus checks in `CustomMediaRecorder` (`SDK_INT >= O`). They belong to #504. Remove only the pause/resume `SDK_INT < N` checks.
- Each platform commit is `feat(<platform>)!:` with a `BREAKING CHANGE:` footer. Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Local toolchain: `export JAVA_HOME=$(/usr/libexec/java_home -v 21)` and `export ANDROID_HOME=$HOME/Library/Android/sdk` for Android commands.

## Review Focus

1. **A consumer still sets `responseFormat: 'legacy'` in `capacitor.config`:** they must get the normalized shape and canonical codes, and nothing must crash. No code reads the key; the migration notes say it is ignored.
2. **iOS file output:** `stopRecording()` after `startRecording({directory: 'CACHE'})` must return `file://...` that `Capacitor.convertFileSrc` can play. Task 3's bridge test asserts the prefix.
3. **Android `DEVICE_CANNOT_VOICE_RECORD`:** before, the message was `CANNOT_RECORD_ON_THIS_PHONE`. Consumers that matched on the message break. This is intended; the migration notes cover it. Task 2 adds a bridge test.
4. **Web errors created outside the predefined helpers:** a rejection that is not one of the plugin's own errors (for example a `TypeError`) carries no `code`. Accept this: the web service no longer rewrites errors, and every plugin-raised error comes from `predefined-web-responses.ts`. Task 1's contract test pins the helpers to the contract list.
5. **TypeScript consumers reading `value.recordDataBase64` as `string`:** it becomes `string | undefined` through the union. This is the intended breaking change. `pnpm build` (tsc) must pass for the example app, which reads both fields.

---

### Task 1: Single contract, TS types and web

**Files:**
- Modify: `test/contract/voice-recorder-contract.json`, `test/contract/contract-vectors.test.ts`, `test/contract/record-data-keys.test.ts`
- Create: `test/contract/error-codes.test.ts` (replaces `legacy-errors-web.test.ts` and `legacy-errors-native.test.ts`, both deleted)
- Modify: `src/definitions.ts`, `src/core/error-codes.ts`, `src/platform/web/predefined-web-responses.ts`, `src/platform/web/VoiceRecorderImpl.ts`, `src/service/VoiceRecorderService.ts`, `src/web.ts`
- Delete: `src/core/response-format.ts`, `test/web/response-format.test.ts`
- Modify: `test/web/voice-recorder-service.test.ts`, `test/web/voice-recorder-impl.test.ts`

**Interfaces:**
- Produces: contract JSON `{ "version": 2, "errors": [10 codes], "recordData": { "fields": [...5], "absenceConventions": "omit-when-absent", "uriFormat": "file://..." } }`.
- Produces: helper `readStringConstants(filePath: string): string[]` inside `error-codes.test.ts`, which returns every double-quoted string literal whose value matches `^[A-Z_]+$`. Tasks 2 and 3 add their native assertions in this same file.
- Produces: `new VoiceRecorderService(platform: VoiceRecorderPlatform)` (no format argument).

- [ ] **Step 1: Rewrite the contract JSON** to the version 2 shape above. Rewrite `contract-vectors.test.ts` to check that `errors` is a non-empty unique list and that `recordData.fields` equals `['recordDataBase64','msDuration','mimeType','fileExtension','uri']`. Point `record-data-keys.test.ts` at `contract.recordData.fields`.
- [ ] **Step 2: Write `error-codes.test.ts`**:
  - `it('web error helpers produce exactly the contract codes for web')`: call every exported helper in `predefined-web-responses.ts` that returns an `Error`. Assert each `error.message` is in `contract.errors` and `(error as any).code === error.message`.
  - `it('VoiceRecorderErrorCode union matches the contract')`: read `src/definitions.ts`, extract the `export type VoiceRecorderErrorCode = ...;` block, collect its `'X'` literals, and compare as a set with `contract.errors`.
  - Delete `legacy-errors-web.test.ts` and `legacy-errors-native.test.ts`.
- [ ] **Step 3: Update the web service tests** in `voice-recorder-service.test.ts`:
  - Construct with `new VoiceRecorderService(platform)`.
  - `it('returns the uri without an empty recordDataBase64')`.
  - `it('returns recordDataBase64 without uri when no file was written')`.
  - `it('passes platform errors through unchanged')`: the rejected error keeps its `code`.
  - Delete the legacy and attach tests.
  - In `voice-recorder-impl.test.ts`:
    - The base64 test asserts `'uri' in data.value === false`.
    - Add a directory-path test that asserts `'recordDataBase64' in data.value === false`, if a directory test exists; extend it rather than adding a new mock setup.
    - Error assertions also check `.code`, using `rejects.toMatchObject({ message: X, code: X })`.
- [ ] **Step 4: Run `pnpm test:web`.** Expected: FAIL, with the union missing, `code` undefined, and the service constructor arity.
- [ ] **Step 5: Implement.**
  - `definitions.ts`:
    - Add `VoiceRecorderErrorCode` with the 10 literals and JSDoc.
    - Replace the inline `RecordingData.value` with `RecordingValue`.
    - Define `Base64RecordingValue` (`recordDataBase64: Base64String; uri?: never`) and `UriRecordingValue` (`uri: string; recordDataBase64?: never`). Each interface repeats `msDuration`, `mimeType` and `fileExtension` with their JSDoc, because docgen does not render `extends`. The `uri` JSDoc says native values are `file://` URIs.
    - Remove the `NOT_SUPPORTED_OS_VERSION` sentences from `pauseRecording`/`resumeRecording` JSDoc.
    - The `stopRecording` JSDoc says the value holds either `uri` (when `directory` was set) or `recordDataBase64`.
  - `predefined-web-responses.ts`: add `const codedError = (code: VoiceRecorderErrorCode): Error & { code: VoiceRecorderErrorCode }` and build every error helper with it.
  - `error-codes.ts`: delete the legacy map, `toCanonicalErrorCode` and `attachCanonicalErrorCode`. Delete the file if nothing imports it.
  - `VoiceRecorderService.ts`:
    - Drop the format field, the constructor argument and `execute`.
    - `stopRecording` always returns `normalizeRecordingData(await platform.stopRecording())`.
    - Delete `response-format.ts` and its test.
  - `web.ts`: drop the config read and construct with the adapter only.
  - `VoiceRecorderImpl.onstop`: resolve `{ value: { msDuration, mimeType, fileExtension, uri } }` when a file was written, otherwise `{ value: { msDuration, mimeType, fileExtension, recordDataBase64 } }`.
  - `recording-contract.ts`: keep `normalizeRecordingData`, typed to return `RecordingData`.
- [ ] **Step 6: Run `pnpm test:web && pnpm run lint && pnpm run build`.** Expected: all pass. The docgen output in README now lists `RecordingValue`, `Base64RecordingValue`, `UriRecordingValue` and `VoiceRecorderErrorCode`.
- [ ] **Step 7: Commit** `feat(web)!: make the normalized contract the only web behavior` with this footer:
  `BREAKING CHANGE: the responseFormat option is removed and ignored. stopRecording() returns exactly one of uri or recordDataBase64 and omits the other. Web errors always carry error.code, equal to error.message. RecordingData.value is now a union type, and VoiceRecorderErrorCode is exported. NOT_SUPPORTED_OS_VERSION is removed from the API.`

### Task 2: Android

**Files:**
- Delete: `core/Messages.java`, `core/ResponseFormat.java`, `platform/NotSupportedOsVersion.java`, `test/.../core/ResponseFormatTest.java`
- Modify: `VoiceRecorder.java`, `core/ErrorCodes.java`, `core/RecordData.java` (remove `toJSObject`), `adapters/RecordDataMapper.java`, `adapters/RecorderAdapter.java`, `platform/CustomMediaRecorder.java` (pause/resume only), `service/VoiceRecorderService.java`
- Tests: `VoiceRecorderTest.java`, `RecordDataMapperTest.java`, `RecordDataTest.java`, `CustomMediaRecorderTest.java`, `VoiceRecorderServiceFixtures.java`, `VoiceRecorderServicePauseResumeTest.java`, `test/contract/error-codes.test.ts`
(Java paths are under `android/src/{main,test}/java/app/independo/capacitorvoicerecorder/`.)

**Interfaces:**
- Produces: `RecordDataMapper.toJSObject(RecordData): JSObject` (the renamed normalized mapper). It is the only mapper.
- Consumes: `readStringConstants` from Task 1.

- [ ] **Step 1: Write the failing tests.**
  - `error-codes.test.ts`: `it('android ErrorCodes.java matches the contract')`, comparing `readStringConstants(ErrorCodes.java)` as a set with `contract.errors`.
  - `VoiceRecorderTest`: `startRecordingRejectsWithCanonicalCodeAsMessage()`. Inject a `VoiceRecorderService` subclass whose `startRecording` throws `new VoiceRecorderServiceException(ErrorCodes.DEVICE_CANNOT_VOICE_RECORD)`. Then `verify(call).reject(eq("DEVICE_CANNOT_VOICE_RECORD"), eq("DEVICE_CANNOT_VOICE_RECORD"), any(Exception.class))`. Stub `call.getString(...)` to return null.
  - `VoiceRecorderTest`: `stopRecordingResolvesUriWithoutBase64()`. The service returns `new RecordData(null, 1000, "audio/aac", "aac", "file:///x.aac")`. Verify that the resolved `value` has `uri` and `!has("recordDataBase64")`.
  - `RecordDataMapperTest`: rename the normalized tests to `toJSObject…` and delete the legacy test.
  - `RecordDataTest`: delete the `toJSObject` tests and keep or adjust the extension-inference tests, if any.
  - `PauseResume`: delete the `NOT_SUPPORTED_OS_VERSION` tests.
  - `CustomMediaRecorderTest`: delete the `VERSION_CODES.M` pause test that expects `NotSupportedOsVersion`.
- [ ] **Step 2: Run `pnpm test:web` and `pnpm test:android`.** Expected: FAIL (the contract mismatch on `NOT_SUPPORTED_OS_VERSION`, the reject message `CANNOT_RECORD_ON_THIS_PHONE`, and compile errors on the renamed mapper).
- [ ] **Step 3: Implement.**
  - Remove `NOT_SUPPORTED_OS_VERSION` from `ErrorCodes`.
  - The bridge drops `responseFormat`, `Messages` and `toLegacyMessage`. Every reject becomes `call.reject(code, code, exp)`, and `stopRecording` resolves `dataResponse(RecordDataMapper.toJSObject(recordData))`.
  - Remove `throws NotSupportedOsVersion` and the `SDK_INT < N` guards from pause/resume, and the catches in the service.
  - Delete the files listed above.
- [ ] **Step 4: Run `pnpm test:web && pnpm test:android && pnpm verify:android`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(android)!: reject with canonical codes and return only the normalized payload` with this footer:
  `BREAKING CHANGE: Android rejects with the canonical code as the message (DEVICE_CANNOT_VOICE_RECORD instead of CANNOT_RECORD_ON_THIS_PHONE). stopRecording() omits recordDataBase64 when it returns a uri. NOT_SUPPORTED_OS_VERSION is no longer emitted.`

### Task 3: iOS

**Files:**
- Delete: `ios/Sources/VoiceRecorder/Core/Messages.swift`, `Core/ResponseFormat.swift`, `ios/Tests/VoiceRecorderTests/ResponseFormatTests.swift`
- Modify: `Bridge/VoiceRecorder.swift`, `Core/ErrorCodes.swift`, `Core/RecordData.swift` (remove `toDictionary`), `Adapters/RecordDataMapper.swift`
- Tests: `VoiceRecorderBridgeTests.swift`, `RecordDataMapperTests.swift`, `RecordDataTests.swift`, `test/contract/error-codes.test.ts`

**Interfaces:**
- Produces: `RecordDataMapper.toDictionary(_ recordData: RecordData) -> [String: Any]` (the renamed normalized mapper, keeping its `file://` conversion). `configureForTesting(service:permissionRequester:permissionStatusProvider:)` loses `responseFormat`.

- [ ] **Step 1: Write the failing tests.**
  - `error-codes.test.ts`: `it('ios ErrorCodes.swift matches the contract')`.
  - Bridge tests:
    - Rename to `testStartRecordingRejectsDeviceCannotRecordWithCanonicalCode`, asserting message and code `== "DEVICE_CANNOT_VOICE_RECORD"`.
    - `testStopRecordingResolvesBase64WithoutUri` asserts `payload["uri"] == nil` and `recordDataBase64 == "BASE64"`.
    - `testStopRecordingResolvesFileUri` (directory CACHE) asserts `(payload["uri"] as? String)?.hasPrefix("file://") == true` and `payload["recordDataBase64"] == nil`.
    - Replace `Messages.X` in assertions with string literals.
    - Remove `responseFormat` from `makePlugin`.
  - Mapper tests: delete the legacy test and rename the normalized calls to `toDictionary`. Delete `RecordDataTests`' `toDictionary` test (or the file, if nothing else is in it).
- [ ] **Step 2: Run `pnpm test:web` and `pnpm test:ios`.** Expected: FAIL (contract mismatch and compile errors).
- [ ] **Step 3: Implement.**
  - Remove `notSupportedOsVersion` from `ErrorCodes`.
  - The bridge drops `responseFormat` and `toLegacyMessage`. Every reject is `call.reject(code, code, underlying)`, and the guard rejects use `ErrorCodes.*` for both message and code.
  - `stopRecording` resolves `dataResponse(RecordDataMapper.toDictionary(recordData))`.
  - Delete the listed files.
- [ ] **Step 4: Run `pnpm test:web && pnpm test:ios && pnpm verify:ios && pnpm run swiftlint`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(ios)!: reject with canonical codes and return file:// URIs` with this footer:
  `BREAKING CHANGE: iOS rejects with the canonical code as the message (DEVICE_CANNOT_VOICE_RECORD instead of CANNOT_RECORD_ON_THIS_PHONE). stopRecording() returns uri as a file:// URI instead of a plain path, and omits the field that does not apply instead of returning an empty string.`

### Task 4: Docs and example

**Files:** `README.md` (migration section, storage, playback and error table, plus the docgen block regenerated by `pnpm build`), `example/src/js/script.js` (only if it reads `''`/`null` fields or messages).

- [ ] **Step 1:** Rewrite "Migrating from 8.x":
  - Replace the "changes only the toolchain" sentence with: "Version 9 moves to Capacitor 9 and makes the normalized response and error contract the only behavior."
  - Add bullets for:
    - `responseFormat` is removed and ignored.
    - `stopRecording()` returns exactly one of `uri`/`recordDataBase64`, and the other field is absent (not `''`/`null`).
    - iOS `uri` is now `file://…` (`Capacitor.convertFileSrc` accepts both).
    - Errors: `error.code` on every platform, equal to `error.message`, and the Android/iOS message changes from `CANNOT_RECORD_ON_THIS_PHONE` to `DEVICE_CANNOT_VOICE_RECORD`.
    - `NOT_SUPPORTED_OS_VERSION` is removed.
    - The `VoiceRecorderErrorCode` type is exported.
- [ ] **Step 2:** In the storage section, replace "may be empty or omitted" with "is omitted". In the error table, say "check `error.code`" for every platform, and delete the `NOT_SUPPORTED_OS_VERSION` row. Check `example/src/js/script.js` for dependence on removed behavior.
- [ ] **Step 3:** Run `pnpm run build && git diff --stat README.md && pnpm -C example run build`. Expected: the build passes, and the docgen block matches the new JSDoc.
- [ ] **Step 4:** Commit `docs: document the normalized contract and migration from 8.x`.

### Task 5: PR into `dev` and green CI

- [ ] **Step 1:** Run `pnpm run lint && pnpm test && pnpm run verify` locally. Expected: all green.
- [ ] **Step 2:** Run the example smoke checks:
  - Android API 36 emulator, minified release: `stopRecording()` with and without `directory: 'CACHE'`, plus a rejection code check (`stopRecording()` without start gives `RECORDING_HAS_NOT_STARTED` as message and code).
  - iOS 27 simulator: the same checks, plus the `file://` prefix.
- [ ] **Step 3:** Push and run `gh pr create --base dev --title "feat!: make the normalized contract the only behavior"`. The body includes:
  - Closes #503
  - Per-platform summary
  - Test evidence
  - The breaking-change list
  - The footer `🤖 Generated with [Claude Code](https://claude.com/claude-code)`
- [ ] **Step 4:** Watch with `gh pr checks --watch`, then fix failures with root-cause commits. Do not merge.
