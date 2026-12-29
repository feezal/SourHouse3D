// The version has one place: package.json of the program. A server that was installed without the folder around it finds what
// scripts/server-bundle.mjs has written down for it.
import {readFileSync} from 'node:fs';

const from = path => {
    try {
        return JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
    } catch {
        return {};
    }
};
const program = from('../package.json');
export const VERSION = String((program.name === 'sourhouse3d' ? program : from('./version.json')).version ?? '');
