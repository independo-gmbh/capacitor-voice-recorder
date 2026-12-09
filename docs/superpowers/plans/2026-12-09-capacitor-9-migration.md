# Capacitor 9 Migration (#502) Implementation Plan

> **Revision (after execution):** The CocoaPods removal in this plan was reverted before merge. The podspec stays,
> with an iOS 16 deployment target, as long as Capacitor supports CocoaPods apps. Only the stale `ios/*.old`
> leftovers were deleted. Where this plan mentions dropping CocoaPods, read it as superseded.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrate the plugin and example app to Capacitor 9, drop CocoaPods, and open a PR into `dev` with green CI that releases as 9.0.0.

**Architecture:** This is a toolchain and packaging migration. The recording API and output contract stay unchanged; #503 and #504 cover contract changes. Platform minimums follow Capacitor 9 exactly: iOS 16, Android minSdk 26, compileSdk 37. SPM becomes the only iOS integration. Each task leaves the branch building and testing green.

**Tech Stack:** pnpm 11.8 workspace (catalog), TypeScript/Rollup/Jest, Android library on AGP 9 and Gradle 9.9.2, Swift Package (Package.swift), GitHub Actions, semantic-release.

**Spec:** GitHub issue #502 (`gh issue view 502`), the [plugin guide](https://capacitorjs.com/docs/updating/plugins/9-0) and the [app guide](https://capacitorjs.com/docs/updating/9-0). User decisions in planning:
- Add native example builds to CI.
- Drop CocoaPods.
- Keep platform minimums aligned with Capacitor.

On execution start, copy this plan to `docs/superpowers/plans/2026-12-09-capacitor-9-migration.md`. The repo already has plans there.

## Global Constraints

- Capacitor packages: `^9.1.1`. Catalog entries: `@capacitor/android`, `cli`, `core`, `ios`. Root `peerDependencies`: `"@capacitor/core": ">=9.0.0"` and `"@capacitor/filesystem": ">=9.0.0"`.
- iOS: `.iOS(.v16)`. SPM dependency: `.package(url: "https://github.com/ionic-team/capacitor.git", from: "9.0.0")` with `.product(name: "Capacitor", package: "capacitor")`. No `Cordova` product.
- Android library: `compileSdk` default `37`, `minSdk` default `26`, no `targetSdk`, AGP classpath `9.4.1`, appcompat default `1.8.0`, `androidxJunitVersion` default `1.3.0`, `androidxEspressoCoreVersion` default `3.7.0`.
  - Every variable lookup uses the form `rootProject.hasProperty('x') ? rootProject.ext.x : default`.
- Keep the plugin Gradle wrapper at `9.9.2`; do not downgrade it to the guide's 9.8.2. The example wrapper goes from `8.14.3` to `9.9.2` so both use the same wrapper.
- Java 21 everywhere. Locally, export `JAVA_HOME=$(/usr/libexec/java_home -v 21)`, because the default JDK is 27 and `scripts/verify-android.js` rejects 25 and above.
- CI iOS jobs run on `runs-on: xcode-27` with no `xcode-select` step. CI Android SDK packages: `"platforms;android-37.0" "build-tools;37.0.0" "platform-tools"`.
- No CocoaPods: delete `IndependoCapacitorVoiceRecorder.podspec`, and no podspec in `package.json` `files`.
- Do not change the public TS API, the output shape or error codes. Breaking commits carry a `BREAKING CHANGE:` footer; `.releaserc` maps `breaking` to `major`.
- Commit messages follow Conventional Commits and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **R8-minified consumer release:** plugin class, `@PluginMethod` methods and the private `@PermissionCallback recordAudioPermissionCallback` must survive R8. Capacitor ships keep rules for these. Task 4 proves it through the mapping check and Task 5 enforces it in CI.
2. **App root project without `ext` variables:** the plugin must fall back to its defaults. The plugin's own Gradle build has no root `ext`, so it exercises this case; `verify:android` in Task 1 covers it.
3. **Device at the new floor (API 26):** recording, pause/resume and amplitude must work. Task 4 runs a smoke test on the `rk_api26` emulator.
4. **Consumer still on CocoaPods:** `cap sync` no longer finds the plugin pod. This is intended. Task 6 states it in the breaking notes and README with the SPM migration path.
5. **Recording artifacts after migration:** output must stay playable with the same MIME/extension and plausible duration. Tasks 4 and 5 cover this with a manual smoke test on emulator and simulator for both base64 and `directory: 'CACHE'` output.

---

### Task 1: Dependencies and Android library on Capacitor 9

**Files:**
- Modify: `pnpm-workspace.yaml` (catalog lines 6-10; `tar` override line 35), `package.json` (peerDependencies, `files`), `pnpm-lock.yaml`
- Modify: `android/build.gradle` (lines 1-6 `ext`, buildscript classpath, `defaultConfig`)
- Possibly modify: `android/src/test/java/app/independo/capacitorvoicerecorder/core/ResponseFormatTest.java:31-43`, which builds a `PluginConfig` through its private ctor by reflection

**Interfaces:** Produces the Capacitor 9 `node_modules` that Tasks 2 to 5 rely on.

- [ ] **Step 1:** Create the branch: `git switch -c feat/capacitor-9 origin/dev`.
- [ ] **Step 2:** Set the 4 catalog entries to `^9.1.1`.
  - Change the `tar` override key from `'@capacitor/cli@8>tar'` to `'@capacitor/cli@9>tar': 8.0.2`. CLI 9.1.1 still requests `tar ^7.5.3`; this is why audit failed in #500.
  - Update the comment to "remove when Capacitor CLI adopts tar >=8.0.2".
  - Set the root peers per Global Constraints.
  - Run `pnpm install`. Expected: the lockfile updates, and the 24h `minimumReleaseAge` does not block, because 9.1.1 is from 2026-12-07.
- [ ] **Step 3:** Run `pnpm audit --audit-level=low`. Expected: 0 vulnerabilities, which matches the CI `audit` job. If other advisories appear, add narrowly scoped overrides that follow the existing style.
  - Also run `pnpm install` and check its output for peer warnings. Keep `capacitor-blob-writer` at `^1.1.22`: its peers are `@capacitor/core >=3` and `@capacitor/filesystem >=1`, so it is compatible. 2.0.x is one day old and out of scope.
- [ ] **Step 4:** Run `pnpm run verify:android` before editing Gradle. Expected: FAIL `:checkDebugAarMetadata` with "requires libraries and applications that depend on it to compile against version 37". This failure is the red test for this task.
- [ ] **Step 5: Edit `android/build.gradle`.**
  - Apply the Global Constraints Android values.
  - Replace every `project.hasProperty(` with `rootProject.hasProperty(`.
  - Delete the `targetSdk` line.
  - Add `consumerProguardFiles 'proguard-rules.pro'` to `defaultConfig`, and add `"android/proguard-rules.pro"` to `package.json` `files`.
  - Leave `proguard-rules.pro` with comments only. Capacitor's consumer rules already keep `@CapacitorPlugin` classes and their `@PermissionCallback` methods; Task 4 verifies this.
  - Optionally run `npx @capacitor/plugin-migration-v8-to-v9@0.0.6` from the repo root first and keep only the edits that match this list.
- [ ] **Step 6:** Run `pnpm run test:web && pnpm run test:android && pnpm run verify:android`. Expected: all pass.
  - If `ResponseFormatTest` fails because the `PluginConfig(JSONObject)` ctor changed, adapt the reflection to the Capacitor 9 signature in `node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/PluginConfig.java`. Do not change production code for it.
- [ ] **Step 7: Commit.**
  ```
  feat!: require Capacitor 9 on Android

  BREAKING CHANGE: requires Capacitor 9 (@capacitor/core >=9.0.0). Android minSdk is now 26 and compileSdk 37.
  ```

### Task 2: iOS on Capacitor 9 SPM, CocoaPods removed

**Files:**
- Modify: `Package.swift`, `package.json` (`files`)
- Delete: `IndependoCapacitorVoiceRecorder.podspec`, `ios/Podfile.old`, `ios/Plugin.xcodeproj.old/`, `ios/Plugin.xcworkspace.old/`. The last three are stale CocoaPods-era files. They move from #504 into this PR.

- [ ] **Step 1: Update `Package.swift`** to the Global Constraints values: platforms `[.iOS(.v16)]`, the new package URL and product, and the `Cordova` product removed. Keep `swift-tools-version: 5.9`; Swift 6 belongs to #504.
- [ ] **Step 2:** Delete the files listed above with `git rm`. Remove `"IndependoCapacitorVoiceRecorder.podspec"` from `package.json` `files`.
- [ ] **Step 3:** Run `pnpm run test:ios && pnpm run verify:ios` with Xcode 27.2. Expected: PASS. If package resolution fails, run `rm -rf .build ~/Library/Developer/Xcode/DerivedData/*VoiceRecorder*` and retry once.
  - If a compiler error comes from a removed iOS API, look it up in the plugin guide's removal table. The audit found none in use.
- [ ] **Step 4: Commit.**
  ```
  feat(ios)!: move to Capacitor 9 SPM package and drop CocoaPods

  BREAKING CHANGE: iOS 16 is the minimum. The CocoaPods podspec is removed; integrate the plugin with Swift Package Manager.
  ```

### Task 3: CI toolchain for Capacitor 9

**Files:** Modify `.github/workflows/ci.yml` (jobs `test_ios`, `verify-ios`, `test_android`, `verify-android`) and `.github/workflows/coverage.yml` (`ios-tests`, `android-tests`).

- [ ] **Step 1:** In every iOS job, change `runs-on: macos-15` to `runs-on: xcode-27`. Replace `sudo xcode-select --switch /Applications/Xcode_16.4.app` with `- run: xcodebuild -version` so the log records the Xcode version. The `lint` job stays on `macos-15`, because it only needs swiftlint.
- [ ] **Step 2:** In every Android job, rename the step to "Install Android SDK 37 packages" and set the packages per Global Constraints.
- [ ] **Step 3:** Run `actionlint` if it is installed. Otherwise check the YAML with `node -e "require('yaml')"` or similar. Expected: no errors.
- [ ] **Step 4:** Commit with `ci: run on Xcode 27 and Android SDK 37`.

### Task 4: Example app on Capacitor 9 with an R8 release build

**Files:**
- Modify: `example/capacitor.config.json` (remove `bundledWebRuntime`)
- Modify: `example/android/{variables.gradle,build.gradle,gradle.properties,gradle/wrapper/gradle-wrapper.properties}` and `example/android/app/build.gradle`
- Modify: `example/ios/App/CapApp-SPM/Package.swift` (CLI-managed), `example/ios/App/App.xcodeproj/project.pbxproj`, `example/ios/App/App/AppDelegate.swift`

**Interfaces:** Produces the build commands that Task 5's CI jobs run verbatim.

- [ ] **Step 1:** Run `pnpm run build && cd example && pnpm exec cap migrate`, then review the diff. The expected outcome is below. Make by hand any edit the CLI skips.
  - `variables.gradle`:
    - minSdk 26, compileSdk 37, targetSdk 37
    - androidx values from the plugin guide: appcompat `1.8.0`, activity `1.13.0`, core `1.19.1`, webkit `1.16.0`
  - Root `build.gradle`: AGP `9.4.1`, google-services `4.5.0`, and the `clean` task rewritten as `tasks.register('clean', Delete) { delete rootProject.layout.buildDirectory }`.
  - Wrapper: `9.9.2`.
  - `app/build.gradle`:
    - Release block: `minifyEnabled true` with `proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'`
    - `minSdk =` / `targetSdk =` assignment syntax
    - `aaptOptions` replaced by `androidResources`
  - iOS:
    - Deployment target 16.0 in `project.pbxproj`
    - `CapApp-SPM/Package.swift` points at `ionic-team/capacitor` 9.x without Cordova
    - `AppDelegate` uses `@main`
- [ ] **Step 2:** Run `pnpm exec cap sync` in `example/`. Expected: no errors, and the iOS output names SPM.
- [ ] **Step 3: Android release build.**
  - Run `cd example/android && ./gradlew assembleRelease` with Java 21.
  - Then run `grep -E '^app\.independo\.capacitorvoicerecorder\.VoiceRecorder -> app\.independo\.capacitorvoicerecorder\.VoiceRecorder:' app/build/outputs/mapping/release/mapping.txt`.
  - Also check that the `recordAudioPermissionCallback` and `startRecording` lines map to themselves.
  - Expected: BUILD SUCCESSFUL, and the class and methods are not renamed.
  - If they are renamed, add narrow `-keep` rules to `android/proguard-rules.pro` and rebuild.
- [ ] **Step 4: iOS simulator build.**
  - Run `xcodebuild -project example/ios/App/App.xcodeproj -scheme App -configuration Debug -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build`.
  - Expected: BUILD SUCCEEDED, and no `Cordova` in the resolved packages.
- [ ] **Step 5: Manual smoke test** on emulator `rk_api26` and `rk_api36`, with a minified release APK signed with the debug key or a debug build, and on the iOS 27.0 simulator.
  - Steps:
    1. Grant and deny the permission.
    2. Start and stop.
    3. Pause and resume.
    4. Check `getCurrentStatus` and that `getCurrentAmplitude` reads above 0 while speaking.
    5. On Android, trigger an interruption with `adb emu gsm call 5551234`, then cancel it, and check the events and the `INTERRUPTED` status.
    6. Run `startRecording({directory:'CACHE'})` from the WebView devtools console and check that the `uri` is returned.
    7. Play back both outputs.
  - Record the results for the PR body. iOS interruptions cannot be simulated; state that as a manual follow-up on a real device.
- [ ] **Step 6:** Commit with `chore(example): migrate example app to Capacitor 9`.

### Task 5: Native example builds in CI

**Files:** Modify `.github/workflows/ci.yml`.

- [ ] **Step 1:** Add the job `build-example-android` ("Build Example App (Android)").
  - `runs-on: ubuntu-latest`, `needs: [test_android]`.
  - Use the same checkout, pnpm, node, Java 21 and SDK 37 setup as `verify-android`.
  - Run, in order:
    1. `pnpm install --frozen-lockfile`
    2. `pnpm run build`
    3. `pnpm -C example run build`
    4. `pnpm -C example exec cap sync android`
    5. `cd example/android && ./gradlew assembleRelease`
    6. The mapping `grep` from Task 4 Step 3 as its own step, so the job fails if R8 renames the plugin.
- [ ] **Step 2:** Add the job `build-example-ios` ("Build Example App (iOS)").
  - `runs-on: xcode-27`, `needs: [test_ios]`.
  - Run, in order:
    1. Install
    2. `pnpm run build`
    3. `pnpm -C example run build`
    4. `pnpm -C example exec cap sync ios`
    5. The `xcodebuild` command from Task 4 Step 4
- [ ] **Step 3:** Rename the existing `build-example` job to "Build Example App (Web)". Add both new jobs to the `build` job's `needs`.
- [ ] **Step 4:** Commit with `ci: build example app natively on Android and iOS`.

### Task 6: Docs and package contents

**Files:**
- Modify `README.md`:
  - Lines 47-65: requirements and compatibility table.
  - "iOS Package Manager Support" section: SPM only.
  - Configuration: SPM-only note.
- Modify `CONTRIBUTING.md:24-26,74`, `AGENTS.md:36` and `CLAUDE.md:36`.

- [ ] **Step 1: Update the README.**
  - Requirements: "Capacitor 9+", "iOS 16+", "Android minSdk 26+", "Xcode 27+".
  - Compatibility table: add `| 9.* | 9 | Active |` and set 8.* to Deprecated.
  - Replace the CocoaPods section with an SPM-only statement. Add a short "Migrating from 8.x" note: Capacitor 9, the new minimums, and CocoaPods apps must move to SPM (`npx cap migrate` / [Capacitor SPM docs](https://capacitorjs.com/docs/ios/spm)).
  - Refresh the README's Java guidance so it matches `scripts/verify-android.js`.
- [ ] **Step 2:** Update `CONTRIBUTING.md`, `AGENTS.md` and `CLAUDE.md`. Replace "Xcode + CocoaPods" and "CocoaPods (`pod install`)" with "Xcode 27+ (SPM)".
- [ ] **Step 3:** Run `pnpm run build` and `pnpm pack --dry-run`.
  - Expected: the build passes, and the docgen output is unchanged or regenerated.
  - The tarball must list `android/proguard-rules.pro` and `Package.swift`, and must not list a `.podspec` or `ios/*.old` file.
- [ ] **Step 4:** Commit with `docs: document Capacitor 9 requirements and SPM-only iOS`.

### Task 7: PR into `dev` and green CI

- [ ] **Step 1:** Run the full local suite with `pnpm run lint && pnpm test && pnpm run verify`. Expected: all green.
- [ ] **Step 2:** Run `git push -u origin feat/capacitor-9`.
- [ ] **Step 3:** Run `gh pr create --base dev --title "feat!: migrate to Capacitor 9" --body-file <scratchpad>/pr-body.md`. The body contains:
  - "Closes #502" and "Supersedes #500"
  - A summary per platform (web/android/ios)
  - The CocoaPods removal
  - Test evidence, including the Task 4 smoke-test results and mapping check
  - Docs notes
  - Follow-ups: real-device iOS interruption test, #503, #504
  - The footer `🤖 Generated with [Claude Code](https://claude.com/claude-code)`
- [ ] **Step 4:** Watch the run with `gh pr checks --watch`.
  - For each failure, read the log with `gh run view --job <id> --log`, fix it, commit it as a fix, and push.
  - If the `xcode-27` label does not exist for this org, change iOS jobs to `macos-26` plus `sudo xcode-select --switch` to the newest `/Applications/Xcode_27*.app`.
  - Expected end state: every required check is green. Publish/Build are skipped on PRs.
- [ ] **Step 5: After CI is green, do the housekeeping.**
  - Edit #504 to remove the stale-iOS-files and CocoaPods items now done here.
  - Comment on #500 that the PR supersedes it.
  - Save a memory that platform minimums follow Capacitor's.
  - Do not merge. Hand the PR to the user for review.

## Execution

I recommend native execution (superpowers:executing-plans) in this session, followed by one whole-branch review before the PR. The tasks are strictly sequential, share one local toolchain state (`node_modules`, Gradle and SPM caches, emulators), and are mostly configuration, so a fresh subagent per task would repeat expensive setup without adding independent judgment.

## Verification (end-to-end)

- Locally, with Java 21 and Xcode 27.2:
  - `pnpm run lint && pnpm test && pnpm run verify`
  - `pnpm audit --audit-level=low`
  - `pnpm pack --dry-run`, then inspect the file list
  - The example builds: release APK with a passing mapping check, and the iOS simulator build
- Manual smoke tests on API 26 and 36 emulators and the iOS 27 simulator, per Task 4 Step 5.
- On the PR, all CI and coverage checks are green, including the two new example jobs and `Dependency Security Audit`.
