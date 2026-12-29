// Random sequences of commands (fuzz-kit.ts). Same seeds every time; more of them: FUZZ=500 FUZZ_FROM=1000 npx vitest run test/fuzz.test.ts
import {afterAll, beforeAll, expect, test} from 'vitest';
import {allItemTypes, loadShapes} from '../src/catalog/index.ts';
import type {HomeDoc} from '../src/model/types.ts';
import {checkExports} from './fuzz-exports.ts';
import {kindOf, play, seededIds, sequence, shrink} from './fuzz-kit.ts';

const many = Number(process.env['FUZZ'] ?? 10), from = Number(process.env['FUZZ_FROM'] ?? 1), length = Number(process.env['FUZZ_LENGTH'] ?? 40);
let restore: () => void;
beforeAll(() => void (restore = seededIds()));
afterAll(async () => {
    restore();
    // building a car or a bicycle fetches its shape, and vitest objects to an import that is still under way at the end
    await loadShapes(allItemTypes().map(x => x.id));
});
// seconds per house: the exports write half a million triangles and read them again
const exported = process.env['FUZZ'] ? Math.ceil(many / 8) : 1;

test(`${many} houses survive ${length} random steps each`, () => {
    for (let seed = from; seed < from + many; seed++) {
        const {start, steps} = sequence(seed, length), no = play(start, steps);
        if (!no) continue;
        const kind = kindOf(no.error), few = shrink(start, steps.slice(0, no.at + 1), kind);
        expect.fail(`seed ${seed}, ${start}: ${few.map(s => `${s.name}:${s.seed}${s.wild ? '!' : ''}`).join(' ')}\n${no.error.stack}`);
    }
}, 60_000 + many * 5_000);

test(`${exported} exported and read again`, async () => {
    for (let seed = from; seed < from + exported; seed++) {
        const {start, steps} = sequence(seed, length);
        let doc: HomeDoc | undefined;
        play(start, steps, {each: s => void (doc = s.doc)});
        await checkExports(doc!).catch((e: Error) => expect.fail(`seed ${seed}, ${start}: ${e.stack}`));
    }
}, 60_000 + exported * 30_000);
