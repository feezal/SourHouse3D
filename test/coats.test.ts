import {describe, expect, test} from 'vitest';
import {openingParts} from '../src/build/openings.ts';
import {openingDefaults} from '../src/geom/openings.ts';
import {readHome} from '../src/io/validate.ts';
import {carriedColor, hasMaterial, materialDef} from '../src/materials/index.ts';
import {offersFor, type OfferSet} from '../src/materials/offers.ts';
import {coatOf, openingCoats} from '../src/model/coats.ts';
import {finishAt, paintSurface} from '../src/model/commands/index.ts';
import {demoHome} from '../src/model/demo.ts';
import type {Finish, HomeDoc, Opening, Wall} from '../src/model/types.ts';

const OAK: Finish = {material: 'wood', params: {species: 'oak-white'}};
const wall: Wall = {id: 'w', levelId: 'l', a: {x: 0, y: 0}, b: {x: 4, y: 0}, thickness: 0.365};
const opening = (more: Partial<Opening> & Pick<Opening, 'type'>): Opening => ({id: 'o', wallId: 'w', pos: 2, ...openingDefaults(more.type), ...more});
const parts = (more: Partial<Opening> & Pick<Opening, 'type'>) => openingParts(opening(more), wall, {id: 'l', elevation: 0});
/** a house without anything but one opening */
function home(o: Opening): HomeDoc {
    const doc = structuredClone(demoHome());
    doc.walls = {w: {...wall, levelId: doc.levels[0]!.id}};
    doc.openings = {o};
    return doc;
}

describe('what frames and leaves wear', () => {
    test('a colour in an old file stays that colour, letter for letter, and is the same paint as before', () => {
        const old = home(opening({type: 'door-garage', frameColor: '#3F4448', leafColor: '#50666a', handleColor: '#111111'})), {doc, problems} = readHome(JSON.parse(JSON.stringify(old)));
        expect(problems).toEqual([]);
        expect(doc.openings).toEqual(old.openings);
        const by = Object.fromEntries(parts(doc.openings['o']!).map(p => [p.key.split(':').pop(), p.finish]));
        expect(by).toEqual({frame: {material: 'lacquer', color: '#3F4448'}, leaf1: {material: 'lacquer', color: '#50666a'}, 'leaf1-handle': {material: 'metal', color: '#111111'}});
        // nothing said: white, and steel
        expect(parts({type: 'door-garage'}).map(p => p.finish)).toEqual([{material: 'lacquer', color: '#f4f4f2'}, {material: 'lacquer', color: '#f4f4f2'}, {material: 'metal', color: '#b9bcbf'}]);
    });

    test('wood goes through a file and back, broken values are left out without the window', () => {
        const doc = demoHome(), o = Object.values(doc.openings)[0]!, next = structuredClone(doc);
        next.openings[o.id]!.leafColor = OAK;
        const roof = Object.values(next.roofs)[0]!, dormer = Object.values(next.dormers)[0]!, light = Object.values(next.roofWindows)[0]!, stair = Object.values(next.stairs)[0]!;
        roof.fasciaColor = light.frameColor = stair.railingColor = dormer.window!.frameColor = OAK;
        const again = readHome(JSON.parse(JSON.stringify(next)));
        expect(again.problems).toEqual([]);
        expect(again.doc).toEqual(next);
        const bad = JSON.parse(JSON.stringify(next));
        bad.openings[o.id].leafColor = {color: '#ffffff'};
        bad.dormers[dormer.id].window.frameColor = 'red';
        const read = readHome(bad);
        expect(read.problems.toSorted()).toEqual([`dormers.${dormer.id}.window.frameColor`, `openings.${o.id}.leafColor`]);
        expect(read.doc.openings[o.id]!.leafColor).toBeUndefined();
        expect(read.doc.dormers[dormer.id]!.window!.width).toBe(dormer.window!.width);
        expect(read.doc.dormers[dormer.id]!.window!.frameColor).toBeUndefined();
    });

    test('there is one way to keep each finish', () => {
        expect(coatOf({material: 'lacquer', color: '#123456'}, 'garage')).toBe('#123456');
        expect(coatOf({material: 'lacquer', color: '#123456', params: {gloss: 'high'}}, 'garage')).toEqual({material: 'lacquer', color: '#123456', params: {gloss: 'high'}});
        expect(coatOf(OAK, 'garage')).toEqual(OAK);
        // wall paint and tiles give their colour, a floor its wood
        expect(coatOf({material: 'paint', color: '#aa2222'}, 'window')).toBe('#aa2222');
        expect(coatOf({material: 'tiles-ceramic'}, 'window')).toMatch(/^#[0-9a-f]{6}$/);
        expect(coatOf({material: 'parquet', params: {species: 'walnut', pattern: 'herringbone'}}, 'interior')).toEqual({material: 'wood', params: {species: 'walnut'}});
        expect(coatOf({material: 'metal', params: {kind: 'brass'}}, 'handle')).toEqual({material: 'metal', params: {kind: 'brass'}});
    });

    test('painting and asking go together', () => {
        const doc = home(opening({type: 'door-garage'}));
        paintSurface(doc, {kind: 'opening', id: 'o', part: 'leaf'}, OAK);
        expect(finishAt(doc, {kind: 'opening', id: 'o', part: 'leaf'})).toEqual(OAK);
        expect(finishAt(doc, {kind: 'opening', id: 'o', part: 'frame'})).toEqual({material: 'lacquer', color: '#f4f4f2'});
        paintSurface(doc, {kind: 'opening', id: 'o', part: 'leaf'}, {material: 'lacquer', color: '#224466'});
        expect(doc.openings['o']!.leafColor).toBe('#224466');
    });

    test('sashes that look like their frame go with it, others stay', () => {
        const doc = home(opening({type: 'window', frameColor: '#ffffff', leafColor: '#ffffff'})), frame = {kind: 'opening', id: 'o', part: 'frame'} as const;
        paintSurface(doc, frame, OAK);
        expect(openingCoats(doc.openings['o']!).leaf).toEqual(OAK);
        paintSurface(doc, {...frame, part: 'leaf'}, {material: 'lacquer', color: '#ffffff'});
        paintSurface(doc, frame, {material: 'lacquer', color: '#000000'});
        expect(doc.openings['o']).toMatchObject({frameColor: '#000000', leafColor: '#ffffff'});
    });
});

describe('the grain of wooden frames', () => {
    /** the share of the area seen from the front whose grain runs up, of what lies `inside` */
    function grain(more: Partial<Opening> & Pick<Opening, 'type'>, name: string, inside: (x: number, y: number) => boolean): number {
        const p = parts(more).find(q => q.key.endsWith(`:${name}`))!, {positions: v, uvs, normals, indices} = p.mesh, [ox, oy] = p.node ? p.node.position : [0, 0], turned = Math.cos(p.node?.rotationY ?? 0);
        let up = 0, all = 0;
        for (let i = 0; i < indices.length; i += 3) {
            const [a, b, c] = [indices[i]!, indices[i + 1]!, indices[i + 2]!];
            if (Math.abs(normals[a * 3 + 2]!) < 0.9) continue;
            const at = (k: number, j: number) => v[k * 3 + j]!, ab = [at(b, 0) - at(a, 0), at(b, 1) - at(a, 1)], ac = [at(c, 0) - at(a, 0), at(c, 1) - at(a, 1)];
            const size = Math.abs(ab[0]! * ac[1]! - ab[1]! * ac[0]!);
            if (size < 1e-9 || !inside((turned * (at(a, 0) + at(b, 0) + at(c, 0))) / 3 + ox!, (at(a, 1) + at(b, 1) + at(c, 1)) / 3 + oy!)) continue;
            // how u grows with y
            const du = [uvs[b * 2]! - uvs[a * 2]!, uvs[c * 2]! - uvs[a * 2]!], det = ab[0]! * ac[1]! - ab[1]! * ac[0]!;
            const uy = (ab[0]! * du[1]! - ac[0]! * du[0]!) / det;
            all += size;
            if (Math.abs(uy) > 0.9) up += size;
        }
        expect(all).toBeGreaterThan(0);
        return up / all;
    }
    test('stiles run up, rails across, in the frame and in every sash', () => {
        const o = {type: 'window', width: 1.2, height: 1.4, sill: 0, sashes: 1, frameColor: OAK} as const, mid = (y: number) => y > 0.3 && y < 1.1;
        for (const name of ['frame', 'leaf1']) {
            expect(grain(o, name, (_, y) => mid(y)), name).toBeCloseTo(1, 3);
            expect(grain(o, name, (x, y) => !mid(y) && x > 1.7 && x < 2.3), name).toBeCloseTo(0, 3);
        }
    });
    test('a garage door has its sections across, a front door and an inner door stand', () => {
        expect(grain({type: 'door-garage', leafColor: OAK}, 'leaf1', () => true)).toBeCloseTo(0, 3);
        expect(grain({type: 'door-front', leafColor: OAK}, 'leaf1', () => true)).toBeCloseTo(1, 1);
        expect(grain({type: 'door', leafColor: OAK}, 'leaf1', () => true)).toBeCloseTo(1, 3);
    });
    test('wood takes the place of the painted frame, no more and no less', () => {
        const box = (m: Float32Array) => [0, 1, 2].flatMap(k => { const q = m.filter((_, i) => i % 3 === k); return [Math.min(...q), Math.max(...q)]; });
        const a = parts({type: 'terrace'}), b = parts({type: 'terrace', frameColor: OAK});
        expect(b.map(p => p.key)).toEqual(a.map(p => p.key));
        a.forEach((p, i) => box(p.mesh.positions).forEach((v, k) => expect(box(b[i]!.mesh.positions)[k]).toBeCloseTo(v, 5)));
    });
});

test('the offers are finishes that exist, are kept as they are, and are told apart', () => {
    for (const set of ['garage', 'front', 'interior', 'window', 'roof-window', 'handle', 'fascia', 'railing'] as OfferSet[]) {
        const all = offersFor(set);
        expect(new Set(all.map(o => JSON.stringify(o.finish))).size).toBe(all.length);
        for (const o of all) {
            expect(hasMaterial(o.finish.material)).toBe(true);
            expect(materialDef(o.finish.material).uses).toContain('joinery');
        }
    }
    expect(offersFor('garage').map(o => o.name.de)).toEqual(['Weiß', 'Hellgrau', 'Anthrazit', 'Braun', 'Holz hell', 'Golden Oak', 'Nussbaum', 'Holz dunkel']);
    // from a white door to wood is wood, not white wood
    expect(carriedColor({material: 'lacquer', color: '#f4f4f2'}, materialDef('wood'))).toBeUndefined();
});
