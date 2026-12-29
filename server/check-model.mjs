// `sourhouse3d --check-model`: what is wrong with a model package, in words somebody (or some AI) can act on, and what it looks like.
import {readFile, writeFile} from 'node:fs/promises';
import {basename, resolve} from 'node:path';

/** @returns the exit code: 0 it can be used, 1 it cannot, 2 it was not looked at */
export async function checkModel(file, {picture, set = []} = {}, say = console.log) {
    const kit = await import('./models.mjs').catch(e => {
        if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e;
    });
    if (!kit) {
        say('server/models.mjs is missing: "npm run build" in the main folder makes it');
        return 2;
    }
    let bytes;
    try {
        bytes = await readFile(file);
    } catch (e) {
        say(`${file} cannot be read: ${e.code ?? e.message}`);
        return 2;
    }
    const given = {};
    for (const one of set) {
        const at = one.indexOf('=');
        if (at < 1) {
            say(`--set ${one}: name=value is needed, like --set width=1200`);
            return 2;
        }
        given[one.slice(0, at)] = one.slice(at + 1);
    }
    const {problems, models, pictures, asked} = await kit.report(new Uint8Array(bytes), given, basename(file).replace(/\.[^.]+$/, '')), names = new Set(['width', 'depth', 'height', ...models.flatMap(m => m.parameters)]);
    for (const k of Object.keys(given)) if (models.length && !names.has(k)) asked.push(`there is no ${k}; there are ${[...names].join(', ')}`);
    if (asked.length) {
        for (const a of asked) say(`--set: ${a}`);
        return 2;
    }
    for (const m of models) say(`${m.id}: "${m.name}", ${m.size} mm (width × depth × height), ${m.triangles} triangles, ${m.surfaces} surface${m.surfaces === 1 ? '' : 's'}${m.lamps ? `, ${m.lamps} lamp${m.lamps === 1 ? '' : 's'}` : ''}${m.parameters.length ? `, parameters ${m.parameters.join(', ')}` : ''}`);
    const grave = problems.filter(p => p.grave), light = problems.filter(p => !p.grave);
    for (const [what, list] of [['ERROR', grave], ['WARNING', light]]) for (const p of list) say(`\n${what} at ${p.path || 'the file'}\n  wrong: ${p.wrong}\n  right: ${p.right}`);
    say(`\n${grave.length ? `NOT USABLE: ${grave.length} error${grave.length === 1 ? '' : 's'}${light.length ? `, ${light.length} warning${light.length === 1 ? '' : 's'}` : ''}` : light.length ? `USABLE, BUT NOT GOOD YET: ${light.length} warning${light.length === 1 ? '' : 's'}; each is something a person will see` : 'NO FAULT FOUND. Look at the picture: whether it looks right cannot be measured'}`);
    if (picture) {
        for (const [id, {png, grid, drawn}] of pictures) {
            const to = resolve(pictures.size > 1 ? picture.replace(/(\.png)?$/i, `-${id}.png`) : picture);
            await writeFile(to, png);
            say(`picture: ${to}\n  shown: ${drawn}\n  upper left: front; upper right: its right side, the front is on the left; lower left: from the front right; lower right: from above, the front is below\n  grid: ${grid} mm; the blue lines are the middle and the floor`);
        }
        if (!pictures.size) say('no picture: the errors have to go first');
    }
    return grave.length ? 1 : 0;
}
