# Migration guide

How to upgrade an app between major versions of `@independo/capacitor-voice-recorder`. Plugin majors follow Capacitor
majors; see the [compatibility table](../README.md#compatibility).

## Migrating from 8.x to 9.x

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
