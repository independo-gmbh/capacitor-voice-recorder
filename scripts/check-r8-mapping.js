#!/usr/bin/env node
/**
 * Verifies that R8 kept the plugin's bridge class and every method that
 * Capacitor invokes by name. Run after a minified release build of an app
 * that consumes the plugin.
 *
 * The method list comes from the @PluginMethod and @PermissionCallback
 * annotations in VoiceRecorder.java, so new bridge methods are checked
 * without editing this script.
 *
 * Usage: node scripts/check-r8-mapping.js [path/to/mapping.txt]
 */
const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.join(__dirname, '..');
const DEFAULT_MAPPING = path.join(REPO_ROOT, 'example/android/app/build/outputs/mapping/release/mapping.txt');
const PLUGIN_SOURCE = path.join(
    REPO_ROOT,
    'android/src/main/java/app/independo/capacitorvoicerecorder/VoiceRecorder.java',
);
const PLUGIN_CLASS = 'app.independo.capacitorvoicerecorder.VoiceRecorder';

const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Returns the names of methods annotated with @PluginMethod or @PermissionCallback. */
const bridgeMethodsFromSource = (javaSource) => {
    const annotated =
        /@(?:PluginMethod|PermissionCallback)\b(?:\([^)]*\))?\s+(?:(?:public|protected|private|static|final|synchronized)\s+)*void\s+(\w+)\s*\(/g;
    return [...javaSource.matchAll(annotated)].map((match) => match[1]);
};

/** Returns the member lines of the mapping block for `className` kept under its own name, or null if there is none. */
const keptClassBlock = (mapping, className) => {
    const lines = mapping.split(/\r?\n/);
    const header = `${className} -> ${className}:`;
    const start = lines.indexOf(header);
    if (start === -1) {
        return null;
    }
    const members = [];
    for (const line of lines.slice(start + 1)) {
        // Member lines are indented; R8 also writes `# {...}` metadata comments at column 0 inside a block.
        if (line.length > 0 && !/^\s/.test(line) && !line.startsWith('#')) {
            break;
        }
        members.push(line);
    }
    return members;
};

/** Returns one message per problem: the plugin class renamed, or a bridge method missing from its block. */
const findProblems = (mapping, methods) => {
    const problems = [];
    const members = keptClassBlock(mapping, PLUGIN_CLASS);
    if (members === null) {
        problems.push(`class ${PLUGIN_CLASS} was renamed or removed`);
    }
    for (const method of methods) {
        const methodLine = new RegExp(
            `^\\s+(?:\\d+:\\d+:)?void ${escape(method)}\\(com\\.getcapacitor\\.PluginCall\\)(?::[0-9:]+)? -> ${escape(method)}$`,
        );
        if (!(members ?? []).some((line) => methodLine.test(line))) {
            problems.push(`method ${method}(PluginCall) was renamed or removed`);
        }
    }
    return problems;
};

const main = () => {
    const mappingPath = process.argv[2] ?? DEFAULT_MAPPING;
    if (!fs.existsSync(mappingPath)) {
        console.error(`R8 mapping file not found: ${mappingPath}`);
        process.exit(1);
    }
    const methods = bridgeMethodsFromSource(fs.readFileSync(PLUGIN_SOURCE, 'utf8'));
    if (methods.length === 0) {
        console.error(`No @PluginMethod or @PermissionCallback methods found in ${PLUGIN_SOURCE}`);
        process.exit(1);
    }
    const problems = findProblems(fs.readFileSync(mappingPath, 'utf8'), methods);
    if (problems.length > 0) {
        console.error(`R8 mapping check failed for ${mappingPath}:`);
        problems.forEach((problem) => console.error(`  - ${problem}`));
        process.exit(1);
    }
    console.log(`R8 mapping OK: ${PLUGIN_CLASS} and ${methods.length} bridge methods kept.`);
};

module.exports = { bridgeMethodsFromSource, findProblems };

if (require.main === module) {
    main();
}
