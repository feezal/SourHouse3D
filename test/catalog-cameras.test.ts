// The camera with a lamp and the one for the shelf: their two forms, the head that goes in, and what others get of them.
import {strFromU8, unzipSync} from 'fflate';
import {describe, expect, it} from 'vitest';
import {describe as tell} from '../src/assistant/describe.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {allItemTypes, itemType, lightsOf, reshaped, resolveParams, slotsOf} from '../src/catalog/index.ts';
import {givenHome, groupNamed} from '../src/catalog/groups.ts';
import {findItems} from '../src/catalog/search.ts';
import type {ItemPart, Params} from '../src/catalog/types.ts';
import {setLanguage} from '../src/i18n/index.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Item} from '../src/model/types.ts';
import {bounds, posed} from './catalog-kit.ts';

const outdoor = itemType('camera-light')!, indoor = itemType('camera-indoor')!;
const built = (t: typeof outdoor, p: Params = {}, size = t.size): ItemPart[] => t.build(size, resolveParams(t, p));
const box = (parts: ItemPart[]) => bounds(parts.map(posed));
const home = (type: string, more: Partial<Item> = {}): HomeDoc => {
    const doc = structuredClone(emptyHome()) as HomeDoc, t = itemType(type)!;
    doc.items['c'] = {id: 'c', levelId: doc.levels[0]!.id, type, name: 'Kamera Tür', x: 2, y: 3, elevation: t.elevation ?? 0, rotation: 0, ...t.size, ...more};
    return doc;
};
interface Piece { id: string; name: string; kind: string; equipment?: string; lightSources?: unknown[]; power?: number; tech?: {role: string; media: string[]; ports: {id: string; medium: string; direction?: string}[]} }
interface Node { name: string; extras?: {kind?: string; piece?: string; state?: number; pieces?: Piece[]} }
async function exported(doc: HomeDoc): Promise<Node[]> {
    const {glb} = await feezalGlb(doc, new HouseBuilder().build(doc)), n = new DataView(glb.buffer).getUint32(12, true);
    return (JSON.parse(strFromU8(glb.subarray(20, 20 + n))) as {nodes: Node[]}).nodes;
}

describe('the camera with a light', () => {
    it('comes in two forms, each in its size and colour, and a size of one\'s own stays', () => {
        const round = resolveParams(outdoor), square = reshaped(outdoor, outdoor.size, round, {...round, form: 'bar'});
        expect(square.size).toEqual({w: 0.07, d: 0.1, h: 0.24});
        expect(reshaped(outdoor, square.size, square.params, round).size).toEqual(outdoor.size);
        expect(reshaped(outdoor, {w: 0.1, d: 0.12, h: 0.3}, round, {...round, form: 'bar'}).size).toEqual({w: 0.1, d: 0.12, h: 0.3});
        const tone = (p: Params) => slotsOf(outdoor, p).find(s => s.id === 'case')!.finish.color;
        expect([tone({form: 'column'}), tone({form: 'bar'})]).toEqual(['#eceded', '#383b3f']);
        expect(outdoor.sizes!.map(s => s.params!['form'])).toEqual(['column', 'bar']);
    });
    it.each(['column', 'bar'])('the %s stays in its size from the smallest to the largest, and only its glass shines', form => {
        for (const size of [outdoor.size, {...outdoor.size, ...outdoor.min}, {...outdoor.size, ...outdoor.max}, {w: 0.14, d: 0.07, h: 0.14}]) {
            const parts = built(outdoor, {form}, size), b = box(parts);
            expect(b.min[0]).toBeGreaterThan(-size.w / 2 - 0.001);
            expect(b.max[0]).toBeLessThan(size.w / 2 + 0.001);
            expect([b.min[1]! > -0.001, b.max[1]! < size.h + 0.001, b.min[2]! > -size.d / 2 - 0.001, b.max[2]! < size.d / 2 + 0.001]).toEqual([true, true, true, true]);
            expect(new Set(parts.filter(p => p.glow).map(p => p.slot))).toEqual(new Set(['shade']));
            for (const p of parts) expect([...p.mesh.positions].every(Number.isFinite), p.slot).toBe(true);
        }
    });
    it('is a lamp in front of its glass, and a device that wants the wires of a lamp', () => {
        for (const form of ['column', 'bar']) {
            const [l] = lightsOf(outdoor, outdoor.size, {form});
            expect(l!.position[2]).toBeGreaterThan(outdoor.size.d / 2);
            expect(l!.position[1]).toBeGreaterThan(outdoor.size.h * 0.4);
        }
        expect(outdoor.lamp).toEqual({id: 'light', slots: ['shade']});
        expect([outdoor.device, outdoor.staysUp, outdoor.mount]).toEqual([undefined, undefined, 'wall']);
        const ports = outdoor.tech!.ports!(outdoor.size, resolveParams(outdoor));
        expect(ports.map(p => [p.id, p.medium, p.at[2]])).toEqual([['feed', 'power', -outdoor.size.d / 2]]);
    });
    it('feezal gets the camera as a device with its connection and the light as a lamp of its own', async () => {
        setLanguage('de');
        const pieces = (await exported(home('camera-light'))).flatMap(n => n.extras?.pieces ?? []), [camera, lamp] = [pieces.find(p => p.id === 'c')!, pieces.find(p => p.id === 'c~light')!];
        expect(pieces.map(p => [p.id, p.kind, p.name])).toEqual([['c', 'furniture', 'Kamera Tür'], ['c~light', 'light', 'Licht Kamera Tür']]);
        expect(camera).toMatchObject({equipment: 'camera', tech: {role: 'sink', media: ['power'], ports: [{id: 'feed', medium: 'power', direction: 'in'}]}});
        expect(camera.lightSources).toBeUndefined();
        expect(lamp.lightSources).toHaveLength(1);
        expect(lamp.power).toBeGreaterThan(0);
        const named = (await exported(home('camera-light', {lightName: 'Hoflicht'}))).flatMap(n => n.extras?.pieces ?? []);
        expect(named.find(p => p.kind === 'light')!.name).toBe('Hoflicht');
    });
    it('Sweet Home 3D gets a camera and a light', async () => {
        setLanguage('de');
        const doc = home('camera-light'), xml = strFromU8(unzipSync(await sh3dFile(doc, new HouseBuilder().build(doc)))['Home.xml']!);
        expect(xml).toMatch(/<pieceOfFurniture [^>]*name=['"]Kamera Tür['"]/);
        expect(xml).toMatch(/<light [^>]*name=['"]Licht Kamera Tür['"]/);
    });
    it('the assistant switches the light and names it', () => {
        setLanguage('de');
        const store = new Store(home('camera-light')), refs = new Refs(), b = new Bench(store.doc, store.doc.levels[0]!.id, refs, (d, r) => store.derive(d, r)), id = refs.name('item', 'c');
        expect(carryOut(b, [{op: 'set_item', item: id, light: false, light_name: 'Hoflicht'}]).lines.join()).not.toContain('NOT DONE');
        expect(b.doc.items['c']).toMatchObject({lightName: 'Hoflicht', light: {on: false}});
        expect(tell(b.doc, refs)).toContain('its light is a lamp called "Hoflicht"');
    });
});

describe('the camera for indoors', () => {
    it('stands on something, in two forms', () => {
        expect([indoor.mount, indoor.elevation]).toEqual(['floor', 0.75]);
        const slim = resolveParams(indoor), compact = reshaped(indoor, indoor.size, slim, {...slim, form: 'compact'});
        expect(compact.size).toEqual({w: 0.075, d: 0.075, h: 0.16});
        expect(reshaped(indoor, compact.size, compact.params, slim).size).toEqual(indoor.size);
    });
    it.each(['slim', 'compact'])('the head of the %s one is out up to its full height, and in when nobody is to be watched', form => {
        const size = indoor.sizes!.find(s => s.params!['form'] === form)!.size, out = built(indoor, {form}, size), hidden = built(indoor, {form, privacy: true}, size);
        expect(box(out).max[1]).toBeCloseTo(size.h, 3);
        expect(size.h - box(hidden).max[1]!).toBeGreaterThan(0.02);
        const head = (parts: ItemPart[]) => parts.filter(p => p.motion);
        expect(new Set(head(out).map(p => p.state))).toEqual(new Set([1]));
        expect(new Set(head(hidden).map(p => p.state))).toEqual(new Set([0]));
        expect(head(out).map(p => p.slot).toSorted()).toEqual(['case', 'dark', 'ring']);
        expect(head(out).every(p => p.motion!.type === 'slide')).toBe(true);
        // with the head in, nothing of the lens is above the body
        const lens = hidden.find(p => p.motion && p.slot === 'ring')!, body = hidden.find(p => !p.motion && p.slot === 'case')!;
        expect(bounds([posed(lens)]).max[1]).toBeLessThan(bounds([body.mesh]).max[1]! + 1e-4);
    });
    it('the slim one turns its head, the compact one does not', () => {
        const eye = (p: Params) => { const b = bounds([posed(built(indoor, p, p['form'] === 'compact' ? {w: 0.075, d: 0.075, h: 0.16} : indoor.size).find(q => q.motion && q.slot === 'ring')!)]); return [(b.min[0]! + b.max[0]!) / 2, (b.min[2]! + b.max[2]!) / 2]; };
        const [x0, z0] = eye({}), [x90, z90] = eye({turn: 90}), [xc, zc] = eye({form: 'compact', turn: 90});
        expect([x0, z90, xc].map(v => Math.abs(v!) < 1e-3)).toEqual([true, true, true]);
        // clockwise seen from above, like a piece: from the front to the left of the plan
        expect([z0! > 0.015, x90! < -0.015, zc! > 0.015]).toEqual([true, true, true]);
        expect(indoor.silent!(resolveParams(indoor, {form: 'compact'}))).toEqual(['turn']);
        expect(indoor.silent!(resolveParams(indoor))).toEqual([]);
        const sign = (p: Params) => indoor.symbol!(indoor.size, resolveParams(indoor, p)).map(q => q.d).join(' ');
        expect(sign({turn: 90})).not.toBe(sign({}));
        expect(sign({form: 'compact', turn: 90})).toBe(sign({form: 'compact'}));
    });
    it('wants power from its adapter and nothing else; feezal can move its head', async () => {
        const ports = indoor.tech!.ports!(indoor.size, resolveParams(indoor));
        expect(ports.map(p => [p.id, p.medium])).toEqual([['feed', 'power']]);
        expect(lightsOf(indoor, indoor.size)).toEqual([]);
        const nodes = await exported(home('camera-indoor', {params: {privacy: true}})), piece = nodes.flatMap(n => n.extras?.pieces ?? []).find(p => p.id === 'c')!;
        expect(piece).toMatchObject({kind: 'furniture', equipment: 'camera', tech: {ports: [{id: 'feed', direction: 'in'}]}});
        const moving = nodes.filter(n => n.extras?.kind === 'moving' && n.extras.piece === 'c' && n.extras.state !== undefined);
        expect(moving.length).toBeGreaterThan(0);
        expect(moving.every(n => n.extras!.state === 0)).toBe(true);
    });
});

describe('both', () => {
    it('are found where one looks for a camera', () => {
        expect([givenHome(outdoor)!.id, givenHome(indoor)!.id]).toEqual(['switches', 'switches']);
        const found = (text: string): string[] => findItems(allItemTypes(), {text}).map(h => h.type.id);
        expect(groupNamed('entrance')!.guests).toContain('camera-light');
        setLanguage('de');
        for (const word of ['kamera', 'überwachungskamera']) expect(found(word)).toEqual(expect.arrayContaining(['camera', 'camera-light', 'camera-indoor']));
        expect(found('außenkamera')).toContain('camera-light');
        expect(found('innenkamera')[0]).toBe('camera-indoor');
    });
    it('name no maker and no product', () => {
        const words = [outdoor, indoor].flatMap(t => [t.id, t.name.de, t.name.en, ...(t.keywords ?? []), ...(t.params ?? []).flatMap(p => [p.label.de, p.label.en, ...(p.type === 'select' ? p.options.flatMap(o => [o.label.de, o.label.en]) : [])])]).join(' ').toLowerCase();
        expect(words).not.toMatch(/bosch|eyes|arlo|ring\b|nest|netatmo|eufy|reolink|tapo|blink/);
    });
});
