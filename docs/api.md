# API reference

Generated from the JSDoc comments in `src/definitions.ts`. Run `pnpm docgen` after changing them to refresh this file.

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
* [`getSupportedFormats(...)`](#getsupportedformats)
* [`addListener('voiceRecordingInterrupted', ...)`](#addlistenervoicerecordinginterrupted-)
* [`addListener('voiceRecordingInterruptionEnded', ...)`](#addlistenervoicerecordinginterruptionended-)
* [`removeAllListeners()`](#removealllisteners)
* [Interfaces](#interfaces)
* [Type Aliases](#type-aliases)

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
"MISSING_PERMISSION", "ALREADY_RECORDING", "MICROPHONE_BEING_USED", "DEVICE_CANNOT_VOICE_RECORD", "FAILED_TO_RECORD",
or "FORMAT_NOT_SUPPORTED".
`FORMAT_NOT_SUPPORTED` means the requested `format` is unknown or this platform or browser cannot produce it.
On web, `ALREADY_RECORDING` is also returned while another `startRecording` call is still in progress, and after
`stopRecording` until the browser has handed over the stopped recording (usually a few milliseconds). Await
`stopRecording` before starting again.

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
On web, if the browser does not hand over the stopped recording within 5 seconds, the promise rejects with
`FAILED_TO_FETCH_RECORDING`.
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


### getSupportedFormats(...)

```typescript
getSupportedFormats(options?: FormatCapabilityOptions | undefined) => Promise<SupportedFormatsResult>
```

Lists the formats this platform or browser reports it can produce with `startRecording({ format })`.
This is an advertised capability, not a guarantee that a later recording succeeds.

It never requests permission, never activates the microphone and never creates a temporary recording.
On web it applies the same selection logic as `startRecording`, including `requirePlaybackSupport`, and
returns an empty list when `MediaRecorder` or microphone access is unavailable. iOS and Android list `m4a`
(Android only when the device has an AAC encoder).

| Param         | Type                                                                        | Description                                  |
| ------------- | --------------------------------------------------------------------------- | -------------------------------------------- |
| **`options`** | <code><a href="#formatcapabilityoptions">FormatCapabilityOptions</a></code> | Options that affect format selection on web. |

**Returns:** <code>Promise&lt;<a href="#supportedformatsresult">SupportedFormatsResult</a>&gt;</code>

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

| Prop                         | Type                                                              | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`directory`**              | <code><a href="#recordingdirectory">RecordingDirectory</a></code> | The capacitor filesystem directory where the recording should be saved. If not specified, the recording will be stored in a base64 string and returned in the <a href="#recordingdata">`RecordingData`</a> object. On web, this requires `@capacitor/filesystem` to be installed and imported somewhere in the app, so that the Filesystem plugin is registered. Without it, `startRecording` rejects with `FAILED_TO_RECORD`.                                  |
| **`subDirectory`**           | <code>string</code>                                               | An optional subdirectory in the specified directory where the recording should be saved.                                                                                                                                                                                                                                                                                                                                                                        |
| **`requirePlaybackSupport`** | <code>boolean</code>                                              | Whether the web implementation should require the selected recording MIME type to also be playable by the browser's native HTML `&lt;audio&gt;` element. Defaults to `true` on web to reduce cases where `MediaRecorder` reports support for a format but the recorded file cannot be played back in the same browser (observed on some Safari/iOS/WKWebView combinations). Native platforms ignore this option.                                                |
| **`format`**                 | <code><a href="#recordingformat">RecordingFormat</a></code>       | Output format to produce. When omitted, each platform keeps its current default. When set, a successful result always has exactly this format, and `mimeType` is the bare type (for example `audio/mp4`) with the codec reported in `codecs`. If the platform or browser cannot produce the format, or the value is unknown, `startRecording` rejects with `FORMAT_NOT_SUPPORTED` and leaves the microphone off. Use `getSupportedFormats` to check in advance. |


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


#### SupportedFormatsResult

Result of `getSupportedFormats`.

| Prop          | Type                 | Description                                                                                   |
| ------------- | -------------------- | --------------------------------------------------------------------------------------------- |
| **`formats`** | <code>'m4a'[]</code> | The formats `startRecording({ format })` can be asked to produce on this platform or browser. |


#### FormatCapabilityOptions

Options for `getSupportedFormats`.

| Prop                         | Type                 | Description                                                                                         |
| ---------------------------- | -------------------- | --------------------------------------------------------------------------------------------------- |
| **`requirePlaybackSupport`** | <code>boolean</code> | Same meaning as in <a href="#recordingoptions">`RecordingOptions`</a>. Ignored on native platforms. |


#### PluginListenerHandle

| Prop         | Type                                      |
| ------------ | ----------------------------------------- |
| **`remove`** | <code>() =&gt; Promise&lt;void&gt;</code> |


### Type Aliases


#### RecordingDirectory

A Capacitor filesystem directory. The values match the `Directory` enum of `@capacitor/filesystem`, so you can pass
either an enum member (`Directory.Cache`) or the plain string (`'CACHE'`). The plugin declares its own type so that
apps that only record to base64 do not need `@capacitor/filesystem` installed.

<code>'DOCUMENTS' | 'DATA' | 'LIBRARY' | 'CACHE' | 'EXTERNAL' | 'EXTERNAL_STORAGE' | 'EXTERNAL_CACHE' | 'LIBRARY_NO_CLOUD' | 'TEMPORARY'</code>


#### RecordingFormat

Output format that `startRecording` can be asked to produce.

- `m4a`: AAC-LC (`mp4a.40.2`) in an MP4 container, file extension `m4a`, MIME type `audio/mp4`.
  The container and codec are guaranteed. The plugin targets 44.1 kHz, mono and 64 kbps, but the actual
  sample rate, channel count and bitrate may differ by platform; see `RecordingMetadata` for the actual values.

<code>'m4a'</code>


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

</docgen-api>
