import fs from 'node:fs';
import path from 'node:path';

type R8Check = {
    bridgeMethodsFromSource: (javaSource: string) => string[];
    findProblems: (mapping: string, methods: string[]) => string[];
};

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { bridgeMethodsFromSource, findProblems } = require('../../scripts/check-r8-mapping') as R8Check;

const repoRoot = path.resolve(__dirname, '..', '..');
const pluginSource = fs.readFileSync(
    path.join(repoRoot, 'android/src/main/java/app/independo/capacitorvoicerecorder/VoiceRecorder.java'),
    'utf8',
);
const PLUGIN_CLASS = 'app.independo.capacitorvoicerecorder.VoiceRecorder';

const methodLine = (name: string): string => `    void ${name}(com.getcapacitor.PluginCall):10:12 -> ${name}`;
const keptClass = (methods: string[]): string =>
    [`${PLUGIN_CLASS} -> ${PLUGIN_CLASS}:`, ...methods.map(methodLine)].join('\n');

describe('check-r8-mapping', () => {
    it('reads every @PluginMethod and @PermissionCallback method from VoiceRecorder.java', () => {
        expect(bridgeMethodsFromSource(pluginSource).sort()).toEqual(
            [
                'canDeviceVoiceRecord',
                'getCurrentAmplitude',
                'getCurrentStatus',
                'getSupportedFormats',
                'hasAudioRecordingPermission',
                'pauseRecording',
                'recordAudioPermissionCallback',
                'requestAudioRecordingPermission',
                'resumeRecording',
                'startRecording',
                'stopRecording',
            ].sort(),
        );
    });

    it('passes when the plugin class block keeps every method', () => {
        const mapping = ['com.other.Foo -> a.a:', '    void bar() -> a', keptClass(['startRecording', 'stopRecording'])].join(
            '\n',
        );

        expect(findProblems(mapping, ['startRecording', 'stopRecording'])).toEqual([]);
    });

    it('reads past R8 comment lines inside the plugin class block', () => {
        const mapping = [
            `${PLUGIN_CLASS} -> ${PLUGIN_CLASS}:`,
            '# {"id":"sourceFile","fileName":"VoiceRecorder.java"}',
            '    1:3:void startRecording(com.getcapacitor.PluginCall):73:73 -> startRecording',
        ].join('\n');

        expect(findProblems(mapping, ['startRecording'])).toEqual([]);
    });

    it('reports a method that is kept only in another class block', () => {
        const mapping = [keptClass(['stopRecording']), 'com.other.Foo -> a.b:', methodLine('startRecording')].join('\n');

        expect(findProblems(mapping, ['startRecording', 'stopRecording'])).toEqual([
            'method startRecording(PluginCall) was renamed or removed',
        ]);
    });

    it('reports a renamed plugin class', () => {
        const mapping = [`${PLUGIN_CLASS} -> a.c:`, methodLine('startRecording')].join('\n');

        expect(findProblems(mapping, ['startRecording'])).toEqual([
            `class ${PLUGIN_CLASS} was renamed or removed`,
            'method startRecording(PluginCall) was renamed or removed',
        ]);
    });
});
