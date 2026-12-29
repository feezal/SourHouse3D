// Small JSON files in the application's own folder: written whole or not at all, and a broken one is as good as none.
import {mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';

export function readJson(file) {
    try {
        const x = JSON.parse(readFileSync(file, 'utf8'));
        return x && typeof x === 'object' && !Array.isArray(x) ? x : {};
    } catch {
        return {};
    }
}
export function writeJson(file, value) {
    mkdirSync(dirname(file), {recursive: true});
    writeFileSync(`${file}.new`, JSON.stringify(value, null, 1), {mode: 0o600});
    renameSync(`${file}.new`, file);
}
