// What the assistant can ask for around roof terraces, and how it puts a roof in order that was pieced together before there were any.
import {describe, expect, it} from 'vitest';
import {describe as tell} from '../src/assistant/describe.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {coverFaults} from '../src/geom/roof-rest.ts';
import {terraceOfCut, terracesOn, dropRoof} from '../src/model/commands/index.ts';
import {boundsOf} from '../src/geom/vec.ts';
import {terraceHouse} from './terrace-kit.ts';

function setup(eave = 1.9, kind: 'flat' | 'shed' | 'gable' = 'shed') {
    const h = terraceHouse(kind, eave), refs = new Refs(), b = new Bench(h.store.doc, h.attic, refs, (d, r) => h.store.derive(d, r));
    return {h, refs, b, left: refs.name('dormer', h.left), right: refs.name('dormer', h.right), go: (...ops: object[]) => carryOut(b, ops)};
}

describe('roof terraces by the assistant', () => {
    it('one call: on a part of a pitched annex, ending beside the door it makes, railing of glass', () => {
        const {h, b, refs, left, go} = setup();
        const r = go({op: 'roof_terrace', at: [3, 10], short_of: 'right', beside: left, guard: 'glass', door_in: [left], as: 'dt'});
        expect(r).toMatchObject({done: 1, failed: 0});
        expect(r.lines[0]).toContain('guard glass 1 high');
        expect(r.lines[0]).toContain('beside it the former roof goes on as roof');
        expect(r.lines[0]).toContain(`door in ${left} 1.4×2.1, threshold 0`);
        expect(r.lines[0]).not.toContain('NOTE');
        const t = terracesOn(b.doc, h.annex)[0]!;
        // the door is 1.4 wide in the middle of the dormer at 2.8, and the railing stands 0.15 beside it
        expect(boundsOf(t.polygon)!.maxX).toBeCloseTo(2.8 + 0.7 + 0.15, 3);
        expect(coverFaults(b.doc)).toEqual([]);
        expect(tell(b.doc, refs, h.attic)).toContain('roof terrace on roof');
        // a typed length, another guard, and away again
        expect(go({op: 'roof_terrace', terrace: 'dt', short_of: 'right', length: 3.2, guard: 'parapet', guard_height: 0.9}).lines[0]).toContain('guard parapet 0.9 high');
        expect(boundsOf(terracesOn(b.doc, h.annex)[0]!.polygon)!.maxX).toBeCloseTo(4.2, 3);
        go({op: 'remove', targets: ['dt']});
        expect(Object.keys(b.doc.roofs)).toHaveLength(2);
        expect(b.doc.roofs[h.annex]!.edges.some(e => e.type === 'slope' && e.pitch > 1)).toBe(true);
    });
    it('a front that is too low is told with both measures, and raised only when that is asked for', () => {
        const {h, b, left, go} = setup(1.5, 'flat');
        go({op: 'set_dormer', dormer: left, kind: 'flat'});
        const r = go({op: 'roof_terrace', at: [3, 10], door_in: [left]});
        expect(r.lines[0]).toMatch(/NOTE: the door in dormer\d is not as high as it should be: its front is 1\.5\d* high and the door of 2\.1 needs front_height 2\.\d+/);
        expect(b.doc.dormers[h.left]!.eave).toBe(1.5);
        const raised = go({op: 'roof_terrace', at: [3, 10], door_in: [left], raise_front: true});
        expect(raised.lines[0]).toMatch(/went up from 1\.5 to 2\./);
        expect(raised.lines[0]).not.toContain('NOTE');
        expect(terracesOn(b.doc, h.annex)).toHaveLength(1);
    });
    it('puts a roof in order that was pieced together: the pieces go, one sound roof and the terrace come', () => {
        const {h, b, refs, left, go} = setup(), ground = refs.name('level', h.ground), attic = refs.name('level', h.attic);
        b.change(d => dropRoof(d, h.annex));
        const names = Array.from({length: 15}, (_, i) => `p${i}`);
        expect(go(...names.map((as, k) => {
            const i = k % 5, j = Math.floor(k / 5), x = 1 + i, y = 8 + j;
            return {op: 'roof', level: ground, kind: k % 2 ? 'flat' : 'shed', low_side: 'bottom', pitch: 8 + j, points: [[x, y], [x + 1, y], [x + 1, y + 1.05], [x, y + 1.05]], overhang: 0, overhang_gable: 0, as};
        }), {op: 'item', type: 'block', at: [3.5, 11], level: attic, as: 'kerb'}, {op: 'item', type: 'block', at: [3, 10], level: attic, as: 'left over'}).failed).toBe(0);
        const r = go({op: 'roof', kind: 'shed', low_side: 'bottom', pitch: 10, replaces: [...names, 'kerb'], as: 'annex'},
            {op: 'roof_terrace', roof: 'annex', short_of: 'right', beside: left, guard: 'glass', door_in: [left], as: 'dt'});
        expect(r).toMatchObject({done: 2, failed: 0});
        // over the walls of the annex, not over what the pieces happened to cover
        expect(r.lines[0]).toContain('over (1,8) (6,8) (6,11.2) (1,11.2) in place of 16 pieces');
        expect(r.lines[0]).toMatch(/there is still i\d/);
        expect(Object.values(b.doc.roofs)).toHaveLength(3);
        expect(coverFaults(b.doc)).toEqual([]);
        // nothing of it is left half done when it cannot be
        const before = b.doc;
        expect(go({op: 'roof', kind: 'shed', replaces: ['dormer1']}, {op: 'roof', kind: 'shed', replaces: ['nix']})).toMatchObject({done: 0, failed: 2});
        expect(b.doc).toBe(before);
    });
    it('a cut in the slope with its floor, deeper, a dormer and a cut again', () => {
        const {b, go} = setup(1.9, 'flat'), r = go({op: 'dormer', kind: 'cut', at: [5.5, 1.5], width: 3, as: 'lo'});
        expect(r.lines[0]).toMatch(/3 wide, 1\.8 deep, its floor is r\d/);
        const id = Object.values(b.doc.dormers).find(d => d.kind === 'cut')!.id;
        expect(terraceOfCut(b.doc, id)).toBeDefined();
        expect(go({op: 'set_dormer', dormer: 'lo', depth: 2.4}, {op: 'set_dormer', dormer: 'lo', kind: 'gable'}, {op: 'set_dormer', dormer: 'lo', kind: 'cut'}).failed).toBe(0);
        expect(b.doc.dormers[id]!.kind).toBe('cut');
    });
    it('says what is wrong with a wish', () => {
        const {right, go} = setup();
        const r = go({op: 'roof_terrace', at: [30, 10]}, {op: 'roof_terrace', at: [3, 10], length: 3}, {op: 'roof_terrace', at: [3, 10], short_of: 'left', length: 9},
            {op: 'roof_terrace', at: [3, 10], short_of: 'right', beside: right}, {op: 'roof_terrace'}, {op: 'dormer', at: [5, 3], depth: 2});
        expect(r).toMatchObject({done: 0, failed: 6});
        expect(r.lines.every(l => l.includes('NOT DONE') && !l.includes('could not carry this out'))).toBe(true);
    });
});
