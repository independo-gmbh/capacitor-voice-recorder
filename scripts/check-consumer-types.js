#!/usr/bin/env node
/**
 * Type-checks the packed plugin from a consumer project outside the workspace, with skipLibCheck off.
 *
 * 1. Without @capacitor/filesystem (it is an optional peer): a base64 recording must compile.
 * 2. With @capacitor/filesystem: passing its `Directory` enum as `RecordingOptions.directory` must compile.
 * 3. Requesting the m4a format and reading the recording metadata must compile with the expected types.
 *
 * Run after `pnpm run build`. Needs network access to install packages from the npm registry.
 *
 * Usage: node scripts/check-consumer-types.js
 */
const {execFileSync} = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO_ROOT = path.join(__dirname, '..');

const installedVersion = (name) =>
    JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'node_modules', name, 'package.json'), 'utf8')).version;

const run = (command, args, cwd) => execFileSync(command, args, {cwd, stdio: 'inherit'});

const writeJson = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

const typeCheck = (consumerDir, sourceFile) => {
    const tsconfig = `tsconfig.${path.basename(sourceFile, '.ts')}.json`;
    writeJson(path.join(consumerDir, tsconfig), {
        compilerOptions: {
            strict: true,
            skipLibCheck: false,
            noEmit: true,
            target: 'es2022',
            lib: ['es2022', 'dom'],
            module: 'esnext',
            moduleResolution: 'bundler',
        },
        files: [sourceFile],
    });
    run(path.join(consumerDir, 'node_modules', '.bin', 'tsc'), ['-p', tsconfig], consumerDir);
};

const BASE64_CONSUMER = `import {VoiceRecorder} from '@independo/capacitor-voice-recorder';

export const record = async (): Promise<string | undefined> => {
    await VoiceRecorder.startRecording();
    const {value} = await VoiceRecorder.stopRecording();
    return value.recordDataBase64;
};
`;

const FILESYSTEM_CONSUMER = `import {Directory} from '@capacitor/filesystem';
import {VoiceRecorder} from '@independo/capacitor-voice-recorder';

export const record = async (): Promise<string | undefined> => {
    await VoiceRecorder.startRecording({directory: Directory.Cache, subDirectory: 'voice'});
    const {value} = await VoiceRecorder.stopRecording();
    return value.uri;
};
`;

const FORMAT_CONSUMER = `import {VoiceRecorder} from '@independo/capacitor-voice-recorder';
import type {RecordingFormat, RecordingMetadata} from '@independo/capacitor-voice-recorder';

export const record = async (): Promise<RecordingMetadata> => {
    const {formats}: {formats: RecordingFormat[]} = await VoiceRecorder.getSupportedFormats({requirePlaybackSupport: true});
    await VoiceRecorder.startRecording(formats.includes('m4a') ? {format: 'm4a'} : {});
    const {value} = await VoiceRecorder.stopRecording();
    const codecs: string | null = value.codecs;
    const sampleRate: number | null = value.sampleRate;
    const channels: number | null = value.channels;
    const averageBitrate: number | null = value.averageBitrate;
    const sizeBytes: number = value.sizeBytes;
    return {codecs, sampleRate, channels, averageBitrate, sizeBytes};
};
`;

const main = () => {
    if (!fs.existsSync(path.join(REPO_ROOT, 'dist', 'esm', 'index.d.ts'))) {
        console.error('dist/esm/index.d.ts not found; run `pnpm run build` first.');
        process.exit(1);
    }

    const consumerDir = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-recorder-consumer-'));
    try {
        run('pnpm', ['pack', '--pack-destination', consumerDir], REPO_ROOT);
        const tarball = fs.readdirSync(consumerDir).find((file) => file.endsWith('.tgz'));
        writeJson(path.join(consumerDir, 'package.json'), {name: 'voice-recorder-consumer', private: true, type: 'module'});

        const npmInstall = (...packages) =>
            run('npm', ['install', '--no-audit', '--no-fund', '--no-package-lock', ...packages], consumerDir);

        npmInstall(
            `./${tarball}`,
            `@capacitor/core@${installedVersion('@capacitor/core')}`,
            `typescript@${installedVersion('typescript')}`,
        );
        if (fs.existsSync(path.join(consumerDir, 'node_modules', '@capacitor', 'filesystem'))) {
            console.error('@capacitor/filesystem was installed although it is an optional peer.');
            process.exit(1);
        }
        fs.writeFileSync(path.join(consumerDir, 'base64.ts'), BASE64_CONSUMER);
        typeCheck(consumerDir, 'base64.ts');
        console.log('Consumer types OK without @capacitor/filesystem.');
        fs.writeFileSync(path.join(consumerDir, 'format.ts'), FORMAT_CONSUMER);
        typeCheck(consumerDir, 'format.ts');
        console.log('Consumer types OK for the m4a format and recording metadata.');

        npmInstall(`@capacitor/filesystem@${installedVersion('@capacitor/filesystem')}`);
        fs.writeFileSync(path.join(consumerDir, 'filesystem.ts'), FILESYSTEM_CONSUMER);
        typeCheck(consumerDir, 'filesystem.ts');
        console.log('Consumer types OK with the @capacitor/filesystem Directory enum.');
    } finally {
        fs.rmSync(consumerDir, {recursive: true, force: true});
    }
};

main();
