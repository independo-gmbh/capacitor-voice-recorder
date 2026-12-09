#!/usr/bin/env node
/**
 * Verifies that R8 kept the plugin's bridge class and every method that
 * Capacitor invokes by name. Run after a minified release build of an app
 * that consumes the plugin.
 *
 * Usage: node scripts/check-r8-mapping.js [path/to/mapping.txt]
 */
const fs = require('fs');
const path = require('path');

const DEFAULT_MAPPING = path.join(
    __dirname,
    '..',
    'example/android/app/build/outputs/mapping/release/mapping.txt',
);
const PLUGIN_CLASS = 'app.independo.capacitorvoicerecorder.VoiceRecorder';
const BRIDGE_METHODS = [
    'canDeviceVoiceRecord',
    'requestAudioRecordingPermission',
    'recordAudioPermissionCallback',
    'hasAudioRecordingPermission',
    'startRecording',
    'stopRecording',
    'pauseRecording',
    'resumeRecording',
    'getCurrentStatus',
    'getCurrentAmplitude',
];

const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const findProblems = (mapping) => {
    const problems = [];
    const classLine = new RegExp(`^${escape(PLUGIN_CLASS)} -> ${escape(PLUGIN_CLASS)}:$`, 'm');
    if (!classLine.test(mapping)) {
        problems.push(`class ${PLUGIN_CLASS} was renamed or removed`);
    }
    for (const method of BRIDGE_METHODS) {
        const methodLine = new RegExp(`void ${method}\\(com\\.getcapacitor\\.PluginCall\\):[0-9:]+ -> ${method}$`, 'm');
        if (!methodLine.test(mapping)) {
            problems.push(`method ${method}(PluginCall) was renamed or removed`);
        }
    }
    return problems;
};

const mappingPath = process.argv[2] ?? DEFAULT_MAPPING;
if (!fs.existsSync(mappingPath)) {
    console.error(`R8 mapping file not found: ${mappingPath}`);
    process.exit(1);
}
const problems = findProblems(fs.readFileSync(mappingPath, 'utf8'));
if (problems.length > 0) {
    console.error(`R8 mapping check failed for ${mappingPath}:`);
    problems.forEach((problem) => console.error(`  - ${problem}`));
    process.exit(1);
}
console.log(`R8 mapping OK: ${PLUGIN_CLASS} and ${BRIDGE_METHODS.length} bridge methods kept.`);
