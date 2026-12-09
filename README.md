<p align="center">
  <img src="https://user-images.githubusercontent.com/236501/85893648-1c92e880-b7a8-11ea-926d-95355b8175c7.png" width="128" height="128" alt="CapacitorJS Logo" />
</p>
<h3 align="center">Capacitor Voice Recorder</h3>
<p align="center"><strong><code>@independo/capacitor-voice-recorder</code></strong></p>
<p align="center">Capacitor plugin for audio recording</p>

<p align="center">
  <img src="https://img.shields.io/maintenance/yes/2026" alt="Maintenance Badge: until 2026" />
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

### Migrating from 8.x

Version 9 moves to Capacitor 9 and makes the normalized response and error contract the only behavior.

- Upgrade your app to Capacitor 9 first ([Capacitor 9 update guide](https://capacitorjs.com/docs/updating/9-0)).
- Raise your app to the new minimums: iOS 16, Android minSdk 26 and compileSdk 37.
- CocoaPods and SPM apps are both still supported.
- R8-minified release builds (the Capacitor 9 default) need no extra keep rules for this plugin. Capacitor's own
  consumer rules keep the plugin bridge, and CI verifies this on a minified release build of the example app.
- The `responseFormat` plugin option is removed. A configured value is ignored; every platform now behaves like
  `responseFormat: 'normalized'` did in 8.x.
- `stopRecording()` returns exactly one of `uri` (when `directory` was set) or `recordDataBase64` (otherwise). The other
  field is absent, not an empty string or `null`. In TypeScript, `RecordingData.value` is now the union
  `Base64RecordingValue | UriRecordingValue`. Narrow it with an `undefined` check (`'uri' in value` does not narrow,
  because both variants declare both keys):

  ```typescript
  const {value} = await VoiceRecorder.stopRecording();
  if (value.uri !== undefined) {
      // UriRecordingValue: value.uri is a string
  } else {
      // Base64RecordingValue: value.recordDataBase64 is a string
  }
  ```
- On iOS, `uri` is now a `file://` URI instead of a plain file path. `Capacitor.convertFileSrc` accepts both.
- Errors carry `error.code` on every platform, and `error.message` equals `error.code`. On Android and iOS, the message
  for `DEVICE_CANNOT_VOICE_RECORD` changes from `CANNOT_RECORD_ON_THIS_PHONE` to `DEVICE_CANNOT_VOICE_RECORD`. Match on
  `error.code`; the exported `VoiceRecorderErrorCode` type lists every code.
- `NOT_SUPPORTED_OS_VERSION` is removed. With the Android minSdk 26, pause and resume are always supported.
- `@capacitor/filesystem` is now an optional peer dependency, and `capacitor-blob-writer` is no longer a dependency.
  Keep `@capacitor/filesystem` installed if you use `directory`. On web, your app must also import it; the plugin no
  longer imports it for you, so `startRecording({directory})` rejects with `FAILED_TO_RECORD` when it is not
  registered.
- Apps that must stay on Capacitor 8 can stay on the 8.x release line.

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

## API

Below is an index of all available methods. Run `pnpm docgen` after updating any JSDoc comments to refresh this
section.

<docgen-index>

* [`canDeviceVoiceRecord()`](#candevicevoicerecord)
* [`requestAudioRecordingPermission()`](#requestaudiorecordingpermission)
* [`hasAudioRecordingPermission()`](#hasaudiorecordingpermission)
* [`startRecording(...)`](#startrecording)
* [`stopRecording()`](#stoprecording)
* [`pauseRecording()`](#pauserecording)
* [`resumeRecording()`](#resumerecording)
* [`getCurrentStatus()`](#getcurrentstatus)
* [`getCurrentAmplitude()`](#getcurrentamplitude)
* [`addListener('voiceRecordingInterrupted', ...)`](#addlistenervoicerecordinginterrupted-)
* [`addListener('voiceRecordingInterruptionEnded', ...)`](#addlistenervoicerecordinginterruptionended-)
* [`removeAllListeners()`](#removealllisteners)
* [Interfaces](#interfaces)
* [Type Aliases](#type-aliases)
* [Enums](#enums)

</docgen-index>

<docgen-api>
<!--Update the source file JSDoc comments and rerun docgen to update the docs below-->

Interface for the VoiceRecorderPlugin which provides methods to record audio.

### canDeviceVoiceRecord()

```typescript
canDeviceVoiceRecord() => Promise<GenericResponse>
```

Checks if the current device can record audio.
On mobile, this function will always resolve to `{ value: true }`.
In a browser, it will resolve to `{ value: true }` or `{ value: false }` based on the browser's ability to record.
This method does not take into account the permission status, only if the browser itself is capable of recording at all.

**Returns:** <code>Promise&lt;<a href="#genericresponse">GenericResponse</a>&gt;</code>

--------------------


### requestAudioRecordingPermission()

```typescript
requestAudioRecordingPermission() => Promise<GenericResponse>
```

Requests audio recording permission from the user.
If the permission has already been provided, the promise will resolve with `{ value: true }`.
Otherwise, the promise will resolve to `{ value: true }` or `{ value: false }` based on the user's response.

**Returns:** <code>Promise&lt;<a href="#genericresponse">GenericResponse</a>&gt;</code>

--------------------


### hasAudioRecordingPermission()

```typescript
hasAudioRecordingPermission() => Promise<GenericResponse>
```

Checks if audio recording permission has been granted.
Will resolve to `{ value: true }` or `{ value: false }` based on the status of the permission.
The web implementation of this plugin uses the Permissions API, which is not widespread.
If the status of the permission cannot be checked, the promise will reject with `COULD_NOT_QUERY_PERMISSION_STATUS`.
In that case, use `requestAudioRecordingPermission` or `startRecording` and capture any exception that is thrown.

**Returns:** <code>Promise&lt;<a href="#genericresponse">GenericResponse</a>&gt;</code>

--------------------


### startRecording(...)

```typescript
startRecording(options?: RecordingOptions | undefined) => Promise<GenericResponse>
```

Starts audio recording.
On success, the promise will resolve to { value: true }.
On error, the promise will reject with one of the following error codes:
"MISSING_PERMISSION", "ALREADY_RECORDING", "MICROPHONE_BEING_USED", "DEVICE_CANNOT_VOICE_RECORD", or "FAILED_TO_RECORD".

| Param         | Type                                                          | Description                    |
| ------------- | ------------------------------------------------------------- | ------------------------------ |
| **`options`** | <code><a href="#recordingoptions">RecordingOptions</a></code> | The options for the recording. |

**Returns:** <code>Promise&lt;<a href="#genericresponse">GenericResponse</a>&gt;</code>

--------------------


### stopRecording()

```typescript
stopRecording() => Promise<RecordingData>
```

Stops audio recording.
Will stop the recording that has been previously started.
If the function `startRecording` has not been called beforehand, the promise will reject with `RECORDING_HAS_NOT_STARTED`.
If the recording has been stopped immediately after it has been started, the promise will reject with `EMPTY_RECORDING`.
In a case of unknown error, the promise will reject with `FAILED_TO_FETCH_RECORDING`.
On iOS, if a recording interrupted by the system cannot be merged, the promise will reject with `FAILED_TO_MERGE_RECORDING`.
In case of success, the promise resolves to <a href="#recordingdata">RecordingData</a> with the duration in milliseconds, the MIME type, the file extension,
and either `uri` (when <a href="#recordingoptions">`RecordingOptions.directory`</a> was set) or `recordDataBase64` (otherwise).

**Returns:** <code>Promise&lt;<a href="#recordingdata">RecordingData</a>&gt;</code>

--------------------


### pauseRecording()

```typescript
pauseRecording() => Promise<GenericResponse>
```

Pauses the ongoing audio recording.
If the recording has not started yet, the promise will reject with an error code `RECORDING_HAS_NOT_STARTED`.
On success, the promise will resolve to { value: true } if the pause was successful or { value: false } if the recording is already paused.

**Returns:** <code>Promise&lt;<a href="#genericresponse">GenericResponse</a>&gt;</code>

--------------------


### resumeRecording()

```typescript
resumeRecording() => Promise<GenericResponse>
```

Resumes a paused or interrupted audio recording.
If the recording has not started yet, the promise will reject with an error code `RECORDING_HAS_NOT_STARTED`.
On success, the promise will resolve to { value: true } if the resume was successful or { value: false } if the recording is already running.

**Returns:** <code>Promise&lt;<a href="#genericresponse">GenericResponse</a>&gt;</code>

--------------------


### getCurrentStatus()

```typescript
getCurrentStatus() => Promise<CurrentRecordingStatus>
```

Gets the current status of the voice recorder.
Will resolve with one of the following values:
`{ status: "NONE" }` if the plugin is idle and waiting to start a new recording.
`{ status: "RECORDING" }` if the plugin is in the middle of recording.
`{ status: "PAUSED" }` if the recording is paused.
`{ status: "INTERRUPTED" }` if the recording was paused due to a system interruption.

**Returns:** <code>Promise&lt;<a href="#currentrecordingstatus">CurrentRecordingStatus</a>&gt;</code>

--------------------


### getCurrentAmplitude()

```typescript
getCurrentAmplitude() => Promise<CurrentAmplitude>
```

Gets the current input amplitude.

Returns `{ value: 0 }` when no recording is active. The value is normalized
to the `[0, 1]` range, but the underlying signal source differs by platform,
so consumers may need a platform-specific scaling curve for exact parity.

Intended for UI-rate polling. A `60-100ms` interval is a reasonable starting
point for meters or waveforms; avoid calling it in a tight loop because each
call crosses the JavaScript/native bridge.

**Returns:** <code>Promise&lt;<a href="#currentamplitude">CurrentAmplitude</a>&gt;</code>

--------------------


### addListener('voiceRecordingInterrupted', ...)

```typescript
addListener(eventName: 'voiceRecordingInterrupted', listenerFunc: (event: VoiceRecordingInterruptedEvent) => void) => Promise<PluginListenerHandle>
```

Listen for audio recording interruptions (e.g., phone calls, other apps using microphone).
Available on iOS and Android only.

| Param              | Type                                                                                                          | Description                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| **`eventName`**    | <code>'voiceRecordingInterrupted'</code>                                                                      | The name of the event to listen for.                   |
| **`listenerFunc`** | <code>(event: <a href="#voicerecordinginterruptedevent">VoiceRecordingInterruptedEvent</a>) =&gt; void</code> | The callback function to invoke when the event occurs. |

**Returns:** <code>Promise&lt;<a href="#pluginlistenerhandle">PluginListenerHandle</a>&gt;</code>

--------------------


### addListener('voiceRecordingInterruptionEnded', ...)

```typescript
addListener(eventName: 'voiceRecordingInterruptionEnded', listenerFunc: (event: VoiceRecordingInterruptionEndedEvent) => void) => Promise<PluginListenerHandle>
```

Listen for audio recording interruption end events.
Available on iOS and Android only.

| Param              | Type                                                                                                                      | Description                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| **`eventName`**    | <code>'voiceRecordingInterruptionEnded'</code>                                                                            | The name of the event to listen for.                   |
| **`listenerFunc`** | <code>(event: <a href="#voicerecordinginterruptionendedevent">VoiceRecordingInterruptionEndedEvent</a>) =&gt; void</code> | The callback function to invoke when the event occurs. |

**Returns:** <code>Promise&lt;<a href="#pluginlistenerhandle">PluginListenerHandle</a>&gt;</code>

--------------------


### removeAllListeners()

```typescript
removeAllListeners() => Promise<void>
```

Remove all listeners for this plugin.

--------------------


### Interfaces


#### GenericResponse

Interface representing a generic response with a boolean value.

| Prop        | Type                 | Description                                     |
| ----------- | -------------------- | ----------------------------------------------- |
| **`value`** | <code>boolean</code> | The result of the operation as a boolean value. |


#### RecordingOptions

Can be used to specify options for the recording.

| Prop                         | Type                                            | Description                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`directory`**              | <code><a href="#directory">Directory</a></code> | The capacitor filesystem directory where the recording should be saved. If not specified, the recording will be stored in a base64 string and returned in the <a href="#recordingdata">`RecordingData`</a> object. On web, this requires `@capacitor/filesystem` to be installed and imported somewhere in the app, so that the Filesystem plugin is registered. Without it, `startRecording` rejects with `FAILED_TO_RECORD`. |
| **`subDirectory`**           | <code>string</code>                             | An optional subdirectory in the specified directory where the recording should be saved.                                                                                                                                                                                                                                                                                                                                       |
| **`requirePlaybackSupport`** | <code>boolean</code>                            | Whether the web implementation should require the selected recording MIME type to also be playable by the browser's native HTML `&lt;audio&gt;` element. Defaults to `true` on web to reduce cases where `MediaRecorder` reports support for a format but the recorded file cannot be played back in the same browser (observed on some Safari/iOS/WKWebView combinations). Native platforms ignore this option.               |


#### RecordingData

Interface representing the data of a recording.

| Prop        | Type                                                      | Description                                                                                                                 |
| ----------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **`value`** | <code><a href="#recordingvalue">RecordingValue</a></code> | The value containing the recording details. It holds exactly one of `recordDataBase64` or `uri`. The other field is absent. |


#### Base64RecordingValue

Recording details returned when no `directory` was set: the audio is inline as base64.

| Prop                   | Type                                                  | Description                                                                                            |
| ---------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **`recordDataBase64`** | <code><a href="#base64string">Base64String</a></code> | The recorded data as a Base64 encoded string.                                                          |
| **`uri`**              |                                                       | Not present when the recording is returned as base64.                                                  |
| **`msDuration`**       | <code>number</code>                                   | The duration of the recording in milliseconds.                                                         |
| **`mimeType`**         | <code>string</code>                                   | The MIME type of the recorded file.                                                                    |
| **`fileExtension`**    | <code>string</code>                                   | The recorded file extension / format without a leading dot (for example: `m4a`, `aac`, `mp3`, `webm`). |


#### UriRecordingValue

Recording details returned when a `directory` was set: the audio was written to a file.

| Prop                   | Type                | Description                                                                                                                                            |
| ---------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`uri`**              | <code>string</code> | The URI of the recording file. On iOS and Android this is a `file://` URI; pass it through `Capacitor.convertFileSrc` before using it in the web view. |
| **`recordDataBase64`** |                     | Not present when the recording is returned as a file.                                                                                                  |
| **`msDuration`**       | <code>number</code> | The duration of the recording in milliseconds.                                                                                                         |
| **`mimeType`**         | <code>string</code> | The MIME type of the recorded file.                                                                                                                    |
| **`fileExtension`**    | <code>string</code> | The recorded file extension / format without a leading dot (for example: `m4a`, `aac`, `mp3`, `webm`).                                                 |


#### CurrentRecordingStatus

Interface representing the current status of the voice recorder.

| Prop         | Type                                                            | Description                                                                                                                 |
| ------------ | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **`status`** | <code>'NONE' \| 'RECORDING' \| 'PAUSED' \| 'INTERRUPTED'</code> | The current status of the recorder, which can be one of the following values: 'RECORDING', 'PAUSED', 'INTERRUPTED', 'NONE'. |


#### CurrentAmplitude

Interface representing the current input amplitude.

| Prop        | Type                | Description                                                   |
| ----------- | ------------------- | ------------------------------------------------------------- |
| **`value`** | <code>number</code> | The current input amplitude normalized to the `[0, 1]` range. |


#### PluginListenerHandle

| Prop         | Type                                      |
| ------------ | ----------------------------------------- |
| **`remove`** | <code>() =&gt; Promise&lt;void&gt;</code> |


### Type Aliases


#### RecordingValue

Recording details. Contains `uri` when <a href="#recordingoptions">`RecordingOptions.directory`</a> was set, otherwise `recordDataBase64`.

<code><a href="#base64recordingvalue">Base64RecordingValue</a> | <a href="#urirecordingvalue">UriRecordingValue</a></code>


#### Base64String

Represents a Base64 encoded string.

<code>string</code>


#### VoiceRecordingInterruptedEvent

Event payload for voiceRecordingInterrupted event (empty - no data).

<code><a href="#record">Record</a>&lt;string, never&gt;</code>


#### Record

Construct a type with a set of properties K of type T

<code>{ [P in K]: T; }</code>


#### VoiceRecordingInterruptionEndedEvent

Event payload for voiceRecordingInterruptionEnded event (empty - no data).

<code><a href="#record">Record</a>&lt;string, never&gt;</code>


### Enums


#### Directory

| Members               | Value                           | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Since |
| --------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----- |
| **`Documents`**       | <code>"DOCUMENTS"</code>        | The Documents directory. On iOS it's the app's documents directory. Use this directory to store user-generated content. On Android it's the Public Documents folder, so it's accessible from other apps. It's not accessible on Android 10 unless the app enables legacy External Storage by adding `android:requestLegacyExternalStorage="true"` in the `application` tag in the `AndroidManifest.xml`. On Android 11 or newer the app can only access the files/folders the app created. | 1.0.0 |
| **`Data`**            | <code>"DATA"</code>             | The Data directory. On iOS it will use the Documents directory. On Android it's the directory holding application files. Files will be deleted when the application is uninstalled.                                                                                                                                                                                                                                                                                                        | 1.0.0 |
| **`Library`**         | <code>"LIBRARY"</code>          | The Library directory. On iOS it will use the Library directory. On Android it's the directory holding application files. Files will be deleted when the application is uninstalled.                                                                                                                                                                                                                                                                                                       | 1.1.0 |
| **`Cache`**           | <code>"CACHE"</code>            | The Cache directory. Can be deleted in cases of low memory, so use this directory to write app-specific files. that your app can re-create easily.                                                                                                                                                                                                                                                                                                                                         | 1.0.0 |
| **`External`**        | <code>"EXTERNAL"</code>         | The external directory. On iOS it will use the Documents directory. On Android it's the directory on the primary shared/external storage device where the application can place persistent files it owns. These files are internal to the applications, and not typically visible to the user as media. Files will be deleted when the application is uninstalled.                                                                                                                         | 1.0.0 |
| **`ExternalStorage`** | <code>"EXTERNAL_STORAGE"</code> | The external storage directory. On iOS it will use the Documents directory. On Android it's the primary shared/external storage directory. It's not accessible on Android 10 unless the app enables legacy External Storage by adding `android:requestLegacyExternalStorage="true"` in the `application` tag in the `AndroidManifest.xml`. It's not accessible on Android 11 or newer.                                                                                                     | 1.0.0 |
| **`ExternalCache`**   | <code>"EXTERNAL_CACHE"</code>   | The external cache directory. On iOS it will use the Documents directory. On Android it's the primary shared/external cache.                                                                                                                                                                                                                                                                                                                                                               | 7.1.0 |
| **`LibraryNoCloud`**  | <code>"LIBRARY_NO_CLOUD"</code> | The Library directory without cloud backup. Used in iOS. On Android it's the directory holding application files.                                                                                                                                                                                                                                                                                                                                                                          | 7.1.0 |
| **`Temporary`**       | <code>"TEMPORARY"</code>        | A temporary directory for iOS. On Android it's the directory holding the application cache.                                                                                                                                                                                                                                                                                                                                                                                                | 7.1.0 |

</docgen-api>

## Platform behaviors

### Interruption handling (iOS and Android)

On iOS and Android, the plugin listens for system audio interruptions (phone calls, other apps taking audio focus). When
an interruption begins, the recording is paused, the status becomes `INTERRUPTED`, and the `voiceRecordingInterrupted`
event fires. When the interruption ends, the `voiceRecordingInterruptionEnded` event fires, and the status stays
`INTERRUPTED` until you call `resumeRecording()` or `stopRecording()`. Web does not provide interruption handling.

If interruptions occur on iOS, recordings are segmented and merged when you stop. iOS recordings are normalized to an
M4A container with MIME type `audio/mp4` for consistent output across interrupted and non-interrupted sessions.

### Web constraints

- `getUserMedia` requires a secure context (HTTPS or localhost).
- Most browsers require a user gesture to start recording; call `startRecording()` from a click/tap handler.
- The Permissions API is not consistently supported; `hasAudioRecordingPermission()` can reject with
  `COULD_NOT_QUERY_PERMISSION_STATUS`. In that case, use `requestAudioRecordingPermission()` or `startRecording()` and
  handle errors.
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

The plugin returns the recording in one of several possible formats. The actual MIME type depends on the platform and
browser capabilities.

- Android: `audio/aac`
- iOS: `audio/mp4` (M4A container)
- Web: first supported MIME type from the plugin's ordered list, with a default preference for formats that are
  reported as playable by the browser `<audio>` element (in addition to `MediaRecorder` support)

Because not all devices and browsers support the same formats, recordings may not be playable everywhere. If you need
consistent playback across targets, convert recordings to a single format outside this plugin. The plugin focuses on
recording only and does not perform format conversion.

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
| `ALREADY_RECORDING`                 | iOS, Android, Web | `startRecording()` called while already recording.                              |
| `DEVICE_CANNOT_VOICE_RECORD`        | iOS, Android, Web | The device or browser cannot record audio.                                      |
| `FAILED_TO_RECORD`                  | iOS, Android, Web | Recording failed to start or continue.                                          |
| `RECORDING_HAS_NOT_STARTED`         | iOS, Android, Web | `stopRecording()`, `pauseRecording()`, or `resumeRecording()` called too early. |
| `EMPTY_RECORDING`                   | iOS, Android, Web | Recording stopped too quickly or produced no data.                              |
| `FAILED_TO_FETCH_RECORDING`         | iOS, Android, Web | The recording could not be read back.                                           |
| `FAILED_TO_MERGE_RECORDING`         | iOS               | Interrupted recording segments failed to merge.                                 |
| `MICROPHONE_BEING_USED`             | Android           | The microphone is busy or held by another app.                                  |
| `COULD_NOT_QUERY_PERMISSION_STATUS` | Web               | Permissions API is unavailable.                                                 |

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
