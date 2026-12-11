<p align="center">
  <img src="https://user-images.githubusercontent.com/236501/85893648-1c92e880-b7a8-11ea-926d-95355b8175c7.png" width="128" height="128" alt="CapacitorJS Logo" />
</p>
<h3 align="center">Capacitor Voice Recorder</h3>
<p align="center"><strong><code>@independo/capacitor-voice-recorder</code></strong></p>
<p align="center">Capacitor plugin for audio recording</p>

<p align="center">
  <img src="https://img.shields.io/maintenance/yes/2027" alt="Maintenance Badge: until 2027" />
  <a href="https://www.npmjs.com/package/@independo/capacitor-voice-recorder"><img src="https://img.shields.io/npm/l/@independo/capacitor-voice-recorder" alt="License Badge: MIT" /></a>
<br>
  <a href="https://www.npmjs.com/package/@independo/capacitor-voice-recorder"><img src="https://img.shields.io/npm/dw/@independo/capacitor-voice-recorder" alt="" role="presentation" /></a>
  <a href="https://www.npmjs.com/package/@independo/capacitor-voice-recorder"><img src="https://img.shields.io/npm/v/@independo/capacitor-voice-recorder" alt="" role="presentation" /></a>
  <a href="https://codecov.io/gh/independo-gmbh/capacitor-voice-recorder/branch/master"><img src="https://codecov.io/gh/independo-gmbh/capacitor-voice-recorder/branch/master/graph/badge.svg" alt="Coverage Badge: master" /></a>
</p>

## Overview

The `@independo/capacitor-voice-recorder` plugin allows you to record audio on Android, iOS, and Web platforms.

## Installation

```
pnpm add @independo/capacitor-voice-recorder
pnpm exec cap sync
```

`@capacitor/filesystem` is an optional peer dependency. Install it if you use `RecordingOptions.directory` on web:
the plugin writes the file through it there (see [Recording options and storage](#recording-options-and-storage)). On
iOS and Android, and for apps that only record to base64, it is not needed.

### Configuration

#### Using with Android

Add the following to your `AndroidManifest.xml`:

```xml
<uses-permission android:name="android.permission.RECORD_AUDIO"/>
```

#### Using with iOS

Add the following to your `Info.plist`:

```xml
<key>NSMicrophoneUsageDescription</key>
<string>This app uses the microphone to record audio.</string>
```

### Requirements

- Node.js >=26.13.0 for development and release tooling. CI uses the version in `.nvmrc`; run `nvm install` and
  `nvm use` from the repository root to match it.
- Capacitor 9+
- iOS 16+, built with Xcode 27+
- Android minSdk 26+ and compileSdk 37; builds require Java 21 (recommended). `pnpm verify:android` requires a Java
  version supported by the bundled Gradle wrapper (currently Java 21–24, with Java 21 recommended).

Platform minimums follow the Capacitor major the plugin targets.

### Compatibility

Versioning follows Capacitor versioning. Major versions of the plugin are compatible with major versions of Capacitor.

| Plugin Version | Capacitor Version | Status     |
|----------------|-------------------|------------|
| 9.*            | 9                 | Active     |
| 8.*            | 8                 | Deprecated |
| 7.*            | 7                 | Deprecated |
| 6.*            | 6                 | Deprecated |
| 5.*            | 5                 | Deprecated |

### iOS Package Manager Support

This plugin supports both CocoaPods and Swift Package Manager (SPM) on iOS.

- CocoaPods: `npx cap sync ios`
- Swift Package Manager (SPM), the default for new Capacitor 9 apps: `npx cap sync ios`

## Quick start

Minimal flow for starting and stopping a recording:

```typescript
import {VoiceRecorder} from '@independo/capacitor-voice-recorder';

export const startRecording = async () => {
    const permission = await VoiceRecorder.requestAudioRecordingPermission();
    if (!permission.value) {
        throw new Error('Microphone permission not granted');
    }

    await VoiceRecorder.startRecording();
};

export const stopRecording = async () => {
    const {value} = await VoiceRecorder.stopRecording();
    return value;
};
```

## Upgrading from 8.x

Version 9 requires Capacitor 9, raises the platform minimums and changes the result shape and error messages. See the
[migration guide](docs/migration.md#migrating-from-8x-to-9x) before you upgrade.

## API

The plugin exposes permission checks, recording control (`startRecording`, `pauseRecording`, `resumeRecording`,
`stopRecording`), status and amplitude queries, format capabilities (`getSupportedFormats`), and interruption events. See the [API reference](docs/api.md) for every
method, option and type.


## Platform behaviors

### Interruption handling (iOS and Android)

On iOS and Android, the plugin listens for system audio interruptions (phone calls, other apps taking audio focus). When
an interruption begins, the recording is paused, the status becomes `INTERRUPTED`, and the `voiceRecordingInterrupted`
event fires. When the interruption ends, the `voiceRecordingInterruptionEnded` event fires, and the status stays
`INTERRUPTED` until you call `resumeRecording()` or `stopRecording()`. Web does not provide interruption handling.

If interruptions occur on iOS, recordings are segmented and merged when you stop. iOS recordings are normalized to an
M4A container with MIME type `audio/mp4` for consistent output across interrupted and non-interrupted sessions. Every
segment uses the settings chosen when the recording started.

### Web constraints

- `getUserMedia` requires a secure context (HTTPS or localhost).
- Most browsers require a user gesture to start recording; call `startRecording()` from a click/tap handler.
- The Permissions API is not consistently supported; `hasAudioRecordingPermission()` can reject with
  `COULD_NOT_QUERY_PERMISSION_STATUS`. In that case, use `requestAudioRecordingPermission()` or `startRecording()` and
  handle errors.
- `startRecording()` rejects with `ALREADY_RECORDING` while another `startRecording()` call is still in progress, and
  after `stopRecording()` until the browser has handed over the stopped recording (usually a few milliseconds). Await
  `stopRecording()` before you start the next recording. Saving the previous recording does not block the next one.
  If the browser does not hand over the recording within 5 seconds, `stopRecording()` rejects with
  `FAILED_TO_FETCH_RECORDING`.
- By default, the web implementation picks a MIME type that is supported for both recording (`MediaRecorder`) and
  playback (`<audio>`). You can disable the playback probe with `RecordingOptions.requirePlaybackSupport = false` if
  you prefer recorder-only MIME selection.

## Recording options and storage

When you set `RecordingOptions.directory`, recordings are written to the Capacitor filesystem and `stopRecording()`
returns a `uri`. This avoids large base64 payloads and is recommended for long recordings. When `directory` is not set,
the data is returned in `recordDataBase64`.

On web, `directory` requires `@capacitor/filesystem`: install it and import it somewhere in your app, so that the
Filesystem plugin is registered (importing `Directory` from it, as below, is enough). Without it, `startRecording()`
rejects with `FAILED_TO_RECORD`. Recording to base64 works without it.

`directory` takes the values of the Filesystem `Directory` enum. Pass an enum member such as `Directory.Cache`, or the
plain string (`'CACHE'`) if you do not install `@capacitor/filesystem`.

The result holds exactly one of the two: when `uri` is present, `recordDataBase64` is omitted, and the other way round.
On iOS and Android, `uri` is a `file://` URI.

```typescript
import {Directory} from '@capacitor/filesystem';
import {VoiceRecorder} from '@independo/capacitor-voice-recorder';

await VoiceRecorder.startRecording({
    directory: Directory.Cache,
    subDirectory: 'voice',
});
```

## Format and MIME type

### Default format

Without the `format` option, each platform records in its own default format:

- Android: AAC in an ADTS stream, `audio/aac`, extension `aac`. An ADTS file stays readable if the app dies while
  recording.
- iOS: AAC in an MP4 container, `audio/mp4`, extension `m4a`.
- Web: first supported MIME type from the plugin's ordered list, with a default preference for formats that are
  reported as playable by the browser `<audio>` element (in addition to `MediaRecorder` support). `mimeType` is the
  type the recorder was created with and can include codec parameters, for example `audio/webm;codecs=opus`.

### Requesting m4a

To get the same format on every platform, pass `format: 'm4a'`. A successful recording is then always AAC-LC in an MP4
container, with `mimeType` `audio/mp4` and `fileExtension` `m4a`. The plugin targets 44.1 kHz, mono and 64 kbps; the
actual sample rate, channel count and bitrate can differ by platform and are reported in the result.

| Platform                                         | `m4a`                                         |
|--------------------------------------------------|-----------------------------------------------|
| iOS                                              | Supported                                     |
| Android                                          | Supported when the device has an AAC encoder  |
| Safari 14.1+ (macOS and iOS)                     | Supported                                     |
| Chrome and Edge                                  | Supported on builds that record AAC           |
| Firefox                                          | Rejected with `FORMAT_NOT_SUPPORTED`          |

When the format cannot be produced, or the value is unknown, `startRecording()` rejects with `FORMAT_NOT_SUPPORTED`
and leaves the microphone off, and you can retry without `format`. Use `getSupportedFormats()` to check in advance; it
never asks for permission or turns on the microphone.

```typescript
const {formats} = await VoiceRecorder.getSupportedFormats();
await VoiceRecorder.startRecording(formats.includes('m4a') ? {format: 'm4a'} : {});
```

### Recording metadata

Every result also reports `codecs`, `sampleRate`, `channels`, `averageBitrate` and `sizeBytes`. They are read on a
best-effort basis: a value that cannot be determined reliably is `null`, and a failure to read them never fails the
recording. On web, `sampleRate` is always `null`, because the browser resamples decoded audio. `averageBitrate` is `null`
when the duration is zero. Otherwise it is computed as follows:

- **iOS:** from the encoded audio alone, container overhead excluded. `AVAudioRecorder` reserves about 57 KB of padding
  in every file, so `sizeBytes` is about 57 KB larger than the audio. For a 3-second m4a recording, the whole-file
  average would be about 210 kbit/s, while the audio itself is about 61 kbit/s. If the audio data size cannot be read,
  `averageBitrate` falls back to the whole-file average.
- **Android and web:** the average over the whole file, container overhead included. The overhead is small: about
  3 KB for Android m4a, and 7 bytes per AAC frame (about 5%) for Android's default ADTS output.

With `format` set, `mimeType` is the bare type. To get the full type for `<source type>` or `canPlayType`, combine it
with `codecs`:

```typescript
const {mimeType, codecs} = result.value;
const fullType = codecs ? `${mimeType}; codecs="${codecs}"` : mimeType;
```

Without `format`, formats differ between devices and browsers, so a recording may not play everywhere. The plugin does
not convert between formats.

## Playback

To play a recording, use `uri` when it is present, otherwise `recordDataBase64`. On native platforms, pass `uri`
through `Capacitor.convertFileSrc` before using it in the web view.

```typescript
import {Capacitor} from '@capacitor/core';

const {recordDataBase64, mimeType, uri} = result.value;
const source = uri
    ? Capacitor.convertFileSrc(uri)
    : `data:${mimeType};base64,${recordDataBase64}`;

const audioRef = new Audio(source);
audioRef.oncanplaythrough = () => audioRef.play();
audioRef.load();
```

## Troubleshooting

### Common error codes

The plugin rejects with an error whose `error.code` is one of the codes below, on every platform. `error.message` equals
`error.code`. The exported `VoiceRecorderErrorCode` type lists every code. Not all codes apply to every platform.

```typescript
import type {VoiceRecorderErrorCode} from '@independo/capacitor-voice-recorder';

try {
    await VoiceRecorder.startRecording();
} catch (error) {
    const code = (error as {code?: VoiceRecorderErrorCode}).code;
    if (code === 'MISSING_PERMISSION') {
        // ask the user to grant microphone access
    }
}
```

| Code                                | Platform(s)       | Typical cause                                                                   |
|-------------------------------------|-------------------|---------------------------------------------------------------------------------|
| `MISSING_PERMISSION`                | iOS, Android, Web | Microphone permission is not granted.                                           |
| `ALREADY_RECORDING`                 | iOS, Android, Web | `startRecording()` called while recording or while the last one is finishing.   |
| `DEVICE_CANNOT_VOICE_RECORD`        | iOS, Android, Web | The device or browser cannot record audio.                                      |
| `FAILED_TO_RECORD`                  | iOS, Android, Web | Recording failed to start or continue.                                          |
| `RECORDING_HAS_NOT_STARTED`         | iOS, Android, Web | `stopRecording()`, `pauseRecording()`, or `resumeRecording()` called too early. |
| `EMPTY_RECORDING`                   | iOS, Android, Web | Recording stopped too quickly or produced no data.                              |
| `FAILED_TO_FETCH_RECORDING`         | iOS, Android, Web | The recording could not be read back.                                           |
| `FAILED_TO_MERGE_RECORDING`         | iOS               | Interrupted recording segments failed to merge.                                 |
| `MICROPHONE_BEING_USED`             | Android           | The microphone is busy or held by another app.                                  |
| `COULD_NOT_QUERY_PERMISSION_STATUS` | Web               | Permissions API is unavailable.                                                 |
| `FORMAT_NOT_SUPPORTED`              | iOS, Android, Web | The requested `format` is unknown or cannot be produced here.                   |

## Origins and credit

This project started as a fork of [
`tchvu3/capacitor-voice-recorder`](https://github.com/tchvu3/capacitor-voice-recorder).
Thanks to Avihu Harush for the original implementation and community groundwork. Since then, the plugin has been
re-architected for improved performance, reliability, and testability (service/adapters split, contract tests, and a
normalized response path). The codebase now diverges substantially, which is why this repo left the fork network.
This plugin is maintained by [Independo GmbH](https://www.independo.app/).

Explore more [open-source tools and research from Independo](https://www.independo.app/open-source).

## Related

From the same team: [IndeRun](https://inderun.dev): on-device AI for the devices your users actually have. Text tasks and read-aloud through one Capacitor API; on-device when available, cloud only when you allow it.
