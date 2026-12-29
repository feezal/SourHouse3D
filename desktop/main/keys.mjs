// The assistant's key, in the keeping of the operating system: only this program, run by this person, can read the file again. The page
// learns that there is a key and how it ends, never the key.
import {rmSync} from 'node:fs';
import {join} from 'node:path';
import {readJson, writeJson} from './store.mjs';

/**
 * @param safe  {ready(): Promise<boolean>, lock(text): Promise<Buffer>, open(Buffer): Promise<string>}; ready is false where the system offers no keyring
 * @param ask   what to do then: 'session' (until the program ends), 'plain' (readable in a file), or 'no'
 */
export function makeKeys({folder, safe, ask}) {
    const file = join(folder, 'assistant-key.json');
    let kept = readJson(file), now = '';
    const there = () => Boolean(now || kept.locked || kept.plain);
    return {
        get there() { return there(); },
        /** to tell it from others, without opening it: that may make the system ask for a password */
        get ends() { return there() ? now.slice(-4) || String(kept.ends ?? '') : ''; },
        /** '' = there is none, or it cannot be read any more */
        async read() {
            if (now) return now;
            if (typeof kept.plain === 'string') return kept.plain;
            if (typeof kept.locked !== 'string') return '';
            try {
                return now = await safe.open(Buffer.from(kept.locked, 'base64'));
            } catch (e) {
                console.error('the key cannot be opened:', e.message);
                return '';
            }
        },
        async store(key) {
            const ends = key.slice(-4);
            let how = 'locked';
            if (!(await safe.ready())) how = await ask();
            if (how === 'no') return false;
            if (how === 'session') {
                rmSync(file, {force: true});
                kept = {};
            } else {
                kept = how === 'plain' ? {plain: key, ends} : {locked: (await safe.lock(key)).toString('base64'), ends};
                writeJson(file, kept);
            }
            now = key;
            return true;
        },
        async drop() {
            rmSync(file, {force: true});
            kept = {};
            now = '';
        },
    };
}
