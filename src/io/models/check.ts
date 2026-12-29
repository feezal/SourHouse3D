// Reads a package beside the page, and not for ever: whatever it is made to do, the page goes on.
import {Reader} from '../sh3d-import/client.ts';
import type {CheckedPackage} from '../sh3d-import/worker.ts';

const LONGEST = 30_000;
export async function check(bytes: Uint8Array, language: 'de' | 'en', text = false): Promise<CheckedPackage> {
    const reader = new Reader();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<CheckedPackage>(go => {
        timer = setTimeout(() => go({pack: null, pieces: [], problems: [{path: '', wrong: `it was not built after ${LONGEST / 1000} seconds`, right: 'fewer shapes, repeats or triangles', grave: true}]}), LONGEST);
    });
    try {
        return await Promise.race([reader.ask<'package'>({what: 'package', bytes, language, text}), late]);
    } finally {
        clearTimeout(timer);
        reader.stop();
    }
}
