# Contributing

This guide provides instructions for contributing to this Capacitor plugin.

## Developing

### Local Setup

1. Fork and clone the repo.
2. Install the dependencies.

    ```shell
    pnpm install
    ```

3. Install SwiftLint if you're on macOS.

    ```shell
    brew install swiftlint
    ```

### Prerequisites for platform testing

- Java 21 (recommended) for Android unit tests and verification.
- Android SDK for `pnpm test:android` or `pnpm verify:android`.
- Xcode 27+ for `pnpm test:ios` or `pnpm verify:ios` (both build the plugin as a Swift package).

### Scripts

#### `pnpm build`

Build the plugin web assets.
It will compile the TypeScript code from `src/` into ESM JavaScript in `dist/esm/`. These files are used in apps with
bundlers when your plugin is imported.

Then, Rollup will bundle the code into a single file at `dist/plugin.js`. This file is used in apps without bundlers by
including it as a script in `index.html`.

#### `pnpm docgen`

Generate plugin API documentation using [`@capacitor/docgen`](https://github.com/ionic-team/capacitor-docgen).

The generated documentation will update the `README.md` file.

#### `pnpm verify`

Build and validate the web and native projects.

This is useful to run in CI to verify that the plugin builds for all platforms.

The web part (`pnpm verify:web`) also packs the plugin and type-checks it from a fresh consumer project outside the
workspace (`scripts/check-consumer-types.js`): once without `@capacitor/filesystem` and once with it. It needs network
access to install packages.

#### `pnpm lint` / `pnpm fmt`

Check formatting and code quality, autoformat/autofix if possible.

This template is integrated with ESLint, Prettier, and SwiftLint. Using these tools is completely optional, but
the [Capacitor Community](https://github.com/capacitor-community/) strives to have consistent code style and structure
for easier cooperation.

#### `pnpm test`

Run all unit test suites (web, Android, iOS). This requires Android and iOS toolchains. If you only have one platform
available, run the platform-specific test command instead.

#### `pnpm test:web`

Run Jest unit tests for the web implementation.

#### `pnpm test:web:coverage`

Generate local coverage for the web tests (coverage is not uploaded in CI).

#### `pnpm test:android`

Run Android JVM unit tests (`testDebugUnitTest`). Requires Java 21 and a local Android SDK.

#### `pnpm test:android:coverage`

Run Android unit tests plus JaCoCo coverage XML generation.

#### `pnpm test:ios`

Run iOS XCTest via `xcodebuild test`. The script auto-selects a simulator; override with `IOS_SIMULATOR_ID` or
`IOS_SIMULATOR_NAME` if needed.

#### `pnpm test:ios:coverage`

Run iOS XCTest with coverage enabled and generate a Cobertura XML report.

#### Example App

The example app in `example/` is used for manual validation across platforms. See [./example/README.md](./example/README.md) 
for setup and run instructions.

Running `cap sync` (or `cap sync ios`) in `example/` rewrites the plugin's root `Package.swift` so that it uses the
example's local `capacitor-ios` package. Capacitor 9 does this for every SPM plugin. Do not commit that change: restore
it with `git checkout Package.swift`. The published `Package.swift` must keep the remote
`https://github.com/ionic-team/capacitor.git` dependency.

CI builds the example natively on every pull request: a minified Android release (checked by
`node scripts/check-r8-mapping.js`) and an iOS Simulator build.

## Capacitor major upgrade

When moving the plugin to a new Capacitor major:

1. Follow the [Capacitor plugin upgrade guide](https://capacitorjs.com/docs/updating/plugins) for that major. Raise the
   platform minimums to the values it names in `Package.swift`, `IndependoCapacitorVoiceRecorder.podspec`,
   `android/build.gradle` and the README requirements. The plugin supports exactly what Capacitor supports.
2. Search for `TODO(capacitor-ios-` and `TODO(capacitor-android-` and resolve every tag whose minimum the new Capacitor
   major reaches. Each tag names the API that replaces the deprecated call.
3. Upgrade the example app (`pnpm exec cap migrate` in `example/`) and run the native example builds: a minified Android
   release followed by `node scripts/check-r8-mapping.js`, and the iOS Simulator build. Restore `Package.swift`
   afterwards (see [Example App](#example-app)).

## Publishing

There is a `prepublishOnly` hook in `package.json` which prepares the plugin before publishing, so all you need to do is
run:

```shell
pnpm publish
```

> **Note**: The [`files`](https://docs.npmjs.com/cli/v7/configuring-npm/package-json#files) array in `package.json`
> specifies which files get published. If you rename files/directories or add files elsewhere, you may need to update
> it.
