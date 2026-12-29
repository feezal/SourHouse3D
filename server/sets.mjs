// Add-on sets for the catalogue: JSON files somebody has put into a folder beside the houses (docs/addon-sets.md). They are only read, and only passed
// on: the page checks what is in them. Whoever wants another set changes the files; no request can.
import {readdir, readFile, stat} from 'node:fs/promises';
import {join} from 'node:path';

const FILE = /^[a-z0-9][a-z0-9-]{0,39}\.json$/;
/** of one file (bytes), and how many are read */
const LARGEST = 1024 * 1024, MOST = 50;

/** All of them, read anew each time: a file that was put there is found without a restart. */
export async function readSets(folder) {
    const sets = [];
    for (const name of (await readdir(folder).catch(() => [])).filter(n => FILE.test(n)).sort().slice(0, MOST)) {
        try {
            const path = join(folder, name);
            if ((await stat(path)).size > LARGEST) throw new Error('it is too large');
            sets.push(JSON.parse(await readFile(path, 'utf8')));
        } catch (e) {
            console.error(`the set ${name} was left out:`, e.code ?? e.message);
        }
    }
    return sets;
}
