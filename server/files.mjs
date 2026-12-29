// Files that are there whole or not at all, and never readable for others, not even for a moment.
import {randomBytes} from 'node:crypto';
import {mkdir, open, rename, rm} from 'node:fs/promises';
import {dirname} from 'node:path';

export async function whole(path, data) {
    await mkdir(dirname(path), {recursive: true, mode: 0o700});
    const part = `${path}.${randomBytes(6).toString('hex')}.part`;
    try {
        const f = await open(part, 'wx', 0o600);
        try {
            await f.writeFile(data);
            await f.sync();
        } finally {
            await f.close();
        }
        await rename(part, path);
    } catch (e) {
        await rm(part, {force: true});
        throw e;
    }
    // the name too outlives a power cut
    const d = await open(dirname(path), 'r');
    try {
        await d.sync();
    } catch { /* not every file system can */ } finally {
        await d.close();
    }
}
