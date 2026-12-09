# Major-Release Cleanup (#504) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove deprecated iOS APIs, dead Android branches, unused dependencies and stale example settings before 9.0.0, without changing the recording API.

**Architecture:** Each platform gets its own task and commit.
- **iOS:** the segment merge moves into an `AudioSegmentMerger` that tests can drive with real audio files; the merge then switches to the async AVFoundation loaders.
- **Android:** the API-level seams that minSdk 26 makes constant are dropped.
- **Web:** the plugin reaches `Filesystem` through Capacitor's plugin registry instead of a static import, so `@capacitor/filesystem` becomes optional.

**Tech Stack:** Swift/XCTest + AVFoundation, Java/JUnit + Mockito, TypeScript/Jest, Node script, Xcode project settings.

**Spec:** GitHub issue #504 (`gh issue view 504`). Depends on #506 (merged into `dev` before this branch starts).

## Global Constraints

- No change to the public TS API, payload shape or error codes. The recording output (MIME type, extension, duration) stays the same on every platform.
- iOS minimum stays at 16. Group 2 APIs stay as they are (`AVAudioSession.recordPermission`/`requestRecordPermission` and `AVAssetExportSession.exportAsynchronously`). Each Group 2 call site gets one of these comments:
  - `// TODO(capacitor-ios-17): replace with AVAudioApplication.shared.recordPermission once the Capacitor iOS minimum is 17.` (for the request call, name `AVAudioApplication.requestRecordPermission(completionHandler:)`)
  - `// TODO(capacitor-ios-18): replace with \`try await exportSession.export(to:as:)\` once the Capacitor iOS minimum is 18.`
- iOS build at the iOS 16 minimum with Xcode 27: zero warnings from `ios/Sources/VoiceRecorder`.
- Android minSdk stays at 26. Leave the audio-focus behavior unchanged and use only the API 26+ path (`AudioFocusRequest`).
- `@capacitor/filesystem` becomes an optional peer (`peerDependenciesMeta`). Without it, base64 recording works on web. With it, `directory` recording writes the file and returns `uri`.
- Commit messages: Conventional Commits, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. None are breaking.
- Toolchain: `export JAVA_HOME=$(/usr/libexec/java_home -v 21) ANDROID_HOME=$HOME/Library/Android/sdk`.

## Review Focus

1. **Interrupted iOS recording:** two or more segments must merge into one playable m4a. The duration is the sum of the segments, and the segment files are removed afterwards. `AudioSegmentMergerTests` covers this with real files; it is checked again on a real device by the user.
2. **A web app that imports `@capacitor/filesystem` only in a lazily loaded module:** the plugin looks up `Capacitor.Plugins.Filesystem` when the recording stops, not at load time.
3. **A web app that sets `directory` but never imports `@capacitor/filesystem`:** `startRecording` rejects with `FAILED_TO_RECORD` before recording starts, not at stop. Task 4 tests this.
4. **Android interruption on API 26+:** `AUDIOFOCUS_LOSS_TRANSIENT` still pauses and fires the event after the `SDK_INT >= N` branch is removed. The existing focus tests keep this covered once they move to the `AudioFocusRequest` path.
5. **R8 check against a mapping where a method of another class has the same name:** the check must not pass because of it. Task 3 tests this.

---

### Task 1: iOS without deprecation warnings

**Files:**
- Create: `ios/Sources/VoiceRecorder/Platform/AudioSegmentMerger.swift`, `ios/Tests/VoiceRecorderTests/AudioSegmentMergerTests.swift`, `ios/Tests/VoiceRecorderTests/DefaultRecorderPlatformTests.swift`
- Modify: `ios/Sources/VoiceRecorder/Platform/CustomMediaRecorder.swift` (`mergeAudioSegments`), `ios/Sources/VoiceRecorder/Adapters/DefaultRecorderPlatform.swift:26-32`, `ios/Sources/VoiceRecorder/Bridge/VoiceRecorder.swift` (Group 2 tags; the unused `guard let self` at line 124 warns since #506)

**Interfaces:**
- Produces:
  ```swift
  enum AudioSegmentMerger {
      /// Merges m4a/aac segments into outputURL (m4a). Returns false on any failure; leaves the inputs untouched.
      static func merge(segments: [URL], into outputURL: URL, tempDirectory: URL, completion: @escaping (Bool) -> Void)
  }
  ```
- `CustomMediaRecorder.mergeAudioSegments` keeps its signature. It calls the merger, then deletes the segments and sets `baseAudioFilePath` on success.

- [ ] **Step 1: Extract the merge (refactor, old APIs).** Move the asset loading, composition and export from `mergeAudioSegments` into `AudioSegmentMerger.merge`. Keep the bodies identical.
- [ ] **Step 2: Write `AudioSegmentMergerTests`.** The helper `writeSegment(seconds: Double) -> URL` writes a sine tone to `.m4a` with `AVAudioFile` (settings: `kAudioFormatMPEG4AAC`, 44100 Hz, mono). Tests:
  - `testMergesTwoSegmentsIntoPlayableM4a`: segments of 1.0 s and 0.5 s are merged. The output exists, `AVAudioFile(forReading:)` opens it, and its duration is 1.5 s ± 0.1 s.
  - `testFailsForUnreadableSegment`: a second "segment" is a text file renamed to `.m4a`. Expect completion `false` and no output file.
  - `testSingleSegmentStillProducesM4a`: one segment of 0.5 s gives an output duration of 0.5 s ± 0.1 s.
- [ ] **Step 3: Write `DefaultRecorderPlatformTests.testDurationOfOneSecondFile`.** A 1.0 s segment gives `getDurationMs` of 1000 ± 100. Also check that a nil URL and a missing file give `-1`.
- [ ] **Step 4: Run `pnpm test:ios`.** Expected: the new tests PASS against the old APIs. Run them once with a broken assertion so you see each one fail. If a test fails for real, debug it before touching the APIs.
- [ ] **Step 5: Swap to the non-deprecated APIs.**
  - **Merger:** wrap the work in `Task { ... }`.
    - Load each asset with `try await asset.load(.duration)` and `try await asset.loadTracks(withMediaType: .audio).first`.
    - Build the composition from those values.
    - Keep `exportAsynchronously` with the `TODO(capacitor-ios-18)` comment.
    - Call `completion` exactly once.
  - **`getDurationMs`:** read the duration synchronously from `AVAudioFile(forReading:)` (`Double(file.length) / file.processingFormat.sampleRate * 1000`). `getDurationMs` must stay synchronous, because `RecorderPlatform` and the service use it synchronously.
  - **Bridge:** add the `TODO(capacitor-ios-17)` tags at the two permission closures. Drop the unused `guard let self` in `stopRecording`'s callback while keeping the main-queue dispatch.
- [ ] **Step 6: Run `pnpm test:ios && pnpm verify:ios`.** Then check the build for plugin warnings with `xcodebuild … build 2>&1 | grep -E "Sources/VoiceRecorder/.*warning:"`. Expected: tests pass, and there is no output from the grep.
- [ ] **Step 7: Commit** `refactor(ios): replace AVFoundation APIs deprecated in iOS 16`. The body explains the AVAudioFile choice for duration and the Group 2 tags.

### Task 2: Android: remove unused dependencies and constant SDK branches

**Files:**
- Modify: `android/build.gradle` (`ext`, `defaultConfig.testInstrumentationRunner`, `dependencies`), `android/src/main/java/.../platform/CustomMediaRecorder.java`, `android/src/test/java/.../platform/CustomMediaRecorderTest.java`
- Delete: `android/src/androidTest/java/com/getcapacitor/android/ExampleInstrumentedTest.java`

- [ ] **Step 1: Update the tests first.**
  - In `CustomMediaRecorderTest`, drop the `sdkInt` parameter from the `createRecorder` helper.
  - Every focus test asserts the `AudioFocusRequest` path: `requestAudioFocus(focusRequest)` and `abandonAudioFocusRequest(focusRequest)`. They never assert `requestAudioFocus(listener, STREAM_MUSIC, …)`.
  - Add `audioFocusLossTransientPausesAndNotifies()`, if no test covers it, asserting `mediaRecorder.pause()`, status `INTERRUPTED` and the callback.
- [ ] **Step 2: Run `pnpm test:android`.** Expected: FAIL to compile, because the constructor still takes an `SdkIntProvider`.
- [ ] **Step 3: Implement.**
  - Remove `SdkIntProvider`, `DefaultSdkIntProvider`, the field and the constructor parameter.
  - `requestAudioFocus`/`abandonAudioFocus` always use `AudioFocusRequest`.
  - `onAudioFocusChange` pauses without the `>= N` check.
  - Remove `androidx.appcompat`, `androidxAppCompatVersion`, both `androidTestImplementation` lines, `androidxJunitVersion`, `androidxEspressoCoreVersion` and `testInstrumentationRunner`.
  - Delete `ExampleInstrumentedTest.java` (the whole `androidTest` tree).
- [ ] **Step 4: Run `pnpm test:android && pnpm verify:android`, then the example release build plus `node scripts/check-r8-mapping.js`.** Expected: PASS.
- [ ] **Step 5: Commit** `chore(android): drop unused dependencies and pre-API-26 branches`.

### Task 3: R8 check derives the method list from the source

**Files:** Modify `scripts/check-r8-mapping.js`. Create `test/scripts/check-r8-mapping.test.ts`.

**Interfaces:**
- Produces (`module.exports`):
  - `bridgeMethodsFromSource(javaSource: string): string[]` returns the names of methods annotated with `@PluginMethod` or `@PermissionCallback`.
  - `findProblems(mapping: string, methods: string[]): string[]`.
  - The CLI runs only when `require.main === module`.

- [ ] **Step 1: Write the tests.**
  - `bridgeMethodsFromSource` on the real `VoiceRecorder.java` returns the 10 current names, including `recordAudioPermissionCallback`.
  - `findProblems` passes on a minimal mapping where the class block lists every method.
  - `findProblems` reports a method that appears only under another class block (`com.other.Foo -> a.b:` followed by `void startRecording(com.getcapacitor.PluginCall):1:2 -> startRecording`).
  - `findProblems` reports a renamed class.
- [ ] **Step 2: Run `pnpm test:web`.** Expected: FAIL (no exports).
- [ ] **Step 3: Implement.** Read `android/src/main/java/app/independo/capacitorvoicerecorder/VoiceRecorder.java`. Parse the mapping into class blocks: a non-indented line `X -> Y:` starts a block, and indented lines belong to it. Check methods only inside the `VoiceRecorder` block.
- [ ] **Step 4: Run `pnpm test:web`, then `node scripts/check-r8-mapping.js` against the example mapping from Task 2.** Expected: PASS, printing "10 bridge methods".
- [ ] **Step 5: Commit** `ci: derive the R8 bridge method list from VoiceRecorder.java`.

### Task 4: Web: `@capacitor/filesystem` optional, `capacitor-blob-writer` removed

**Files:**
- Modify: `src/platform/web/VoiceRecorderImpl.ts`, `src/definitions.ts` (the `directory` JSDoc), `package.json` (`dependencies`, `peerDependenciesMeta`), `pnpm-lock.yaml`, `test/web/voice-recorder-impl.test.ts`

**Interfaces:**
- Produces: private `static getFilesystem(): FilesystemPlugin | undefined`, which returns `(Capacitor as any).Plugins?.Filesystem`. It uses only `import type` from `@capacitor/filesystem`.

- [ ] **Step 1: Write the tests** (replace the module mocks of `capacitor-blob-writer` and `@capacitor/filesystem` with a fake `Capacitor.Plugins.Filesystem` that has `writeFile` and `getUri`):
  - `writes the recording blob with Filesystem.writeFile when a directory is set`. Assert `writeFile` gets `{ data: <Blob of the recorded size>, directory: 'CACHE', path: /voice\/recording-\d+\.aac/, recursive: true }` and that `uri` is returned.
  - `rejects startRecording with FAILED_TO_RECORD when directory is set but Filesystem is not available`.
  - `records to base64 without Filesystem available`.
  - Keep the existing write, uri-lookup and duration failure tests on the fake.
- [ ] **Step 2: Run `pnpm test:web`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Remove the `capacitor-blob-writer` and `Filesystem` value imports.
  - `startRecording` throws `failedToRecordError()` when `options?.directory` is set and `getFilesystem()` is undefined.
  - `onstop` uses `Filesystem.writeFile({ path, directory, data: blob, recursive: true })` and `Filesystem.getUri`.
  - Remove `capacitor-blob-writer` from `dependencies` (delete the `dependencies` block if it becomes empty), add `"peerDependenciesMeta": { "@capacitor/filesystem": { "optional": true } }`, and run `pnpm install`.
  - Document in the `directory` JSDoc that web needs `@capacitor/filesystem` installed and imported.
- [ ] **Step 4: Run `pnpm test:web && pnpm run lint && pnpm run build`.** Expected: PASS. `dist/plugin.js` no longer references `capacitor-blob-writer`, and the Rollup "guessing" warnings are gone or limited to `@capacitor/filesystem` type-only imports.
- [ ] **Step 5: Browser check.** In the example web app (`pnpm -C example run dev`), record about 2 s with and without `directory: 'CACHE'`. Both play. The stored file size equals the blob size: read it back with `Filesystem.stat`, or compare with the IndexedDB entry.
- [ ] **Step 6: Commit** `feat(web): make @capacitor/filesystem optional and drop capacitor-blob-writer`.

### Task 5: Example and maintainer docs

**Files:** `example/ios/App/App.xcodeproj/project.pbxproj:314`, `example/README.md`, `CONTRIBUTING.md`, `README.md` (web storage note).

- [ ] **Step 1:** Change `OTHER_SWIFT_FLAGS` to `"$(inherited) \"-DDEBUG\""`. Remove the `COCOAPODS` define.
- [ ] **Step 2:** In `example/README.md`, next to `cap sync`, add a note that sync rewrites the root `Package.swift`, plus a link to the CONTRIBUTING paragraph. Add `## Capacitor major upgrade` to `CONTRIBUTING.md`:
  - Follow the Capacitor plugin upgrade guide and raise the minimums in `Package.swift`, the podspec, `android/build.gradle` and the README.
  - Search for `TODO(capacitor-ios-` and `TODO(capacitor-android-`, and resolve every tag whose minimum the new Capacitor major reaches.
  - Run the native example builds.
- [ ] **Step 3:** In the README storage section, add that on web, `directory` needs `@capacitor/filesystem` installed and imported in the app.
- [ ] **Step 4:** Run `pnpm -C example run build` and the example iOS simulator build from CI, then `git checkout Package.swift`. Expected: PASS.
- [ ] **Step 5:** Commit `docs: document the Capacitor upgrade steps and optional filesystem on web`. The example flag change can share the commit as `chore(example)`; prefer separate commits.

### Task 6: PR into `dev`

- [ ] Run `pnpm run lint && pnpm test && pnpm run verify` locally. Run the example builds: Android release with the R8 check, and the iOS simulator.
- [ ] Push, open the PR with `Closes #504`, wait for green CI, and hand it to the user.
