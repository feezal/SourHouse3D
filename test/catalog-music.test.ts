import {describe, expect, it} from 'vitest';
import {music} from '../src/catalog/sets/music.ts';
import {allItemTypes, itemType, reshaped, resolveParams} from '../src/catalog/index.ts';
import {groupOf, groupsOf, placesOf} from '../src/catalog/groups.ts';
import {findItems} from '../src/catalog/search.ts';
import {materialDef, finishLook} from '../src/materials/index.ts';
import {BASS, CELLO, outlineOf, scaled, shapeOf} from '../src/catalog/music/strings.ts';
import {KITS} from '../src/catalog/music/drums.ts';
import {Skin} from '../src/catalog/music/skin.ts';
import type {ItemPart, ItemType, Params} from '../src/catalog/types.ts';
import {bodiesOf, bounds, insideOut} from './catalog-kit.ts';

const by = (id: string): ItemType => music.find(t => t.id === id)!;
/** every choice of a type: each value of its selects and switches, the ends of its numbers */
function choices(type: ItemType): Params[] {
    let all: Params[] = [{}];
    for (const p of type.params ?? []) {
        const values = p.type === 'boolean' ? [false, true] : p.type === 'select' ? p.options.map(o => o.value) : p.type === 'number' ? [p.min, p.default, p.max] : [];
        all = all.flatMap(a => values.map(v => ({...a, [p.id]: v})));
    }
    return all;
}
const sizeOf = (type: ItemType, given: Params) => reshaped(type, type.size, resolveParams(type, {}), resolveParams(type, given)).size;
const build = (type: ItemType, given: Params = {}): ItemPart[] => type.build(sizeOf(type, given), resolveParams(type, given));
const triangles = (parts: ItemPart[]): number => parts.reduce((s, p) => s + p.mesh.indices.length / 3, 0);
type Three = [number, number, number];
const slotBounds = (parts: ItemPart[], ...slots: string[]) => bounds(parts.filter(p => slots.includes(p.slot)).map(p => p.mesh)) as {min: Three; max: Three};
const ids = (text: string): string[] => findItems(allItemTypes(), {text}).map(h => h.type.id);

/** what a piece may cost: a drum kit is five drums, four cymbals, six stands and two pedals */
const BUDGET: Record<string, number> = {'drum-kit': 9000};

describe('the instruments as they are built', () => {
    for (const type of music) it(type.id, () => {
        expect(type.name.de && type.name.en).toBeTruthy();
        expect(type.oneSize).toBe(true);
        expect(type.resize).toEqual({w: false, d: false, h: false});
        for (const s of type.slots) expect(materialDef(s.finish.material).id, `material of ${s.id}`).toBe(s.finish.material);
        expect(type.build(type.size, resolveParams(type, {})).length).toBeGreaterThan(0);
        // the size it is listed with is the one that is built, though nothing is built to list it
        expect(type.size, 'the size written down in the set').toEqual(type.resized?.(type.size, {}, resolveParams(type, {})) ?? sizeOf(type, {}));
        for (const preset of type.sizes ?? []) expect(preset.size).toEqual(sizeOf(type, preset.params ?? {}));
        for (const given of choices(type)) {
            const where = `${type.id} ${JSON.stringify(given)}`, size = sizeOf(type, given), params = resolveParams(type, given), parts = type.build(size, params);
            for (const p of parts) {
                if (!p.finish) expect(type.slots.map(s => s.id), where).toContain(p.slot);
                expect([...p.mesh.positions, ...p.mesh.normals, ...p.mesh.uvs].every(Number.isFinite), `${where} ${p.slot}: numbers`).toBe(true);
                expect(insideOut(p.mesh), `${where} ${p.slot}: triangles inside out`).toBe(0);
            }
            // it is as large as what is built, to the millimetre: nothing of it is stretched, and nothing stands out of its box
            const b = bounds(parts.map(p => p.mesh)), box = [[-size.w / 2, size.w / 2], [0, size.h], [-size.d / 2, size.d / 2]];
            box.forEach(([from, to], i) => {
                expect(Math.abs(b.min[i]! - from!), `${where}: ${'xyz'[i]} starts at ${b.min[i]}`).toBeLessThan(0.0011);
                expect(Math.abs(b.max[i]! - to!), `${where}: ${'xyz'[i]} ends at ${b.max[i]}`).toBeLessThan(0.0011);
            });
            expect(triangles(parts), `${where}: triangles`).toBeLessThanOrEqual(BUDGET[type.id] ?? 6000);
            const symbol = type.symbol!(size, params);
            expect(symbol.length, where).toBeGreaterThan(0);
            for (const path of symbol) {
                expect(path.d, where).toMatch(/^M[-\d.]/);
                expect(path.d, where).not.toMatch(/NaN|undefined|Infinity/);
                // the symbol lies in the piece's own outline
                const n = [...path.d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)];
                if (!path.d.includes('a')) for (const m of n) {
                    expect(Math.abs(Number(m[1])), `${where}: ${path.d}`).toBeLessThan(size.w / 2 + 0.02);
                    expect(Math.abs(Number(m[2])), `${where}: ${path.d}`).toBeLessThan(size.d / 2 + 0.02);
                }
            }
        }
    });
    it('builds each of them once and hands out the same parts after that', () => {
        for (const type of music) expect(build(type)).toBe(build(type));
    });
});

describe('cello and double bass', () => {
    const cello = by('cello'), bass = by('double-bass');
    const fact = (type: ItemType, id: string, given: Params = {}): string => type.facts!(type.size, resolveParams(type, given)).find(f => f.id === id)!.value.en;
    it('have the measures of the real things', () => {
        expect([fact(cello, 'length'), fact(cello, 'body'), fact(cello, 'scale')]).toEqual(['124 cm', '76 cm', '70 cm']);
        expect([fact(bass, 'length'), fact(bass, 'body'), fact(bass, 'scale')]).toEqual(['182 cm', '111 cm', '106 cm']);
        // a smaller one is the same instrument, smaller
        expect(fact(cello, 'body', {size: '1-2'})).toBe('65 cm');
        expect(fact(bass, 'body', {size: '4-4'})).toBe('116 cm');
        expect(sizeOf(cello, {size: '1-4'}).h).toBeLessThan(cello.size.h - 0.2);
    });
    it('differ in their shoulders: those of a bass fall away to the neck', () => {
        const wide = (f: typeof CELLO, at: number): number => outlineOf(f).findLast(p => p[1] <= at * f.body)![0] / (f.upper / 2);
        expect(wide(CELLO, 0.93)).toBeGreaterThan(0.8);
        expect(wide(BASS, 0.93)).toBeLessThan(0.72);
        // both have a waist, and corners above and below it
        for (const f of [CELLO, BASS]) {
            const o = outlineOf(f), x = (at: number): number => o.findLast(p => p[1] <= at * f.body)![0];
            expect(x(0.52)).toBeCloseTo(f.waist / 2, 2);
            expect(Math.max(...o.map(p => p[0]))).toBeCloseTo(f.lower / 2, 3);
            expect(Math.max(...o.filter(q => q[1] > 0.67 * f.body).map(q => q[0]))).toBeCloseTo(f.upper / 2, 3);
        }
    });
    it('have a neck that leans back, a bridge under the strings, and four strings from the pegs to the tailpiece', () => {
        for (const [type, f] of [[cello, CELLO], [bass, BASS]] as const) {
            const s = shapeOf(f);
            expect(s.lean).toBeGreaterThan(5);
            expect(s.lean).toBeLessThan(16);
            expect(Math.hypot(s.nut[1] - s.bridge[1], s.nut[2] - s.bridge[2])).toBeCloseTo(f.string, 3);
            // the nut lies behind the top, as the neck is set at an angle
            expect(s.nut[2]).toBeLessThan(f.ribs / 2 + f.over);
            const strings = bodiesOf(build(type).find(p => p.slot === 'strings')!.mesh).filter(b => b.indices.length / 3 === 36);
            expect(strings.length).toBe(4);
        }
        expect(scaled(CELLO, 0.5).string).toBeCloseTo(CELLO.string / 2, 6);
    });
    it('stand in a stand, lean on a wall on their pin, or lie on their side, with a bow when asked', () => {
        for (const type of [cello, bass]) {
            const stand = sizeOf(type, {}), wall = sizeOf(type, {kept: 'wall'}), side = sizeOf(type, {kept: 'side'});
            expect(stand).toEqual(type.size);
            // on its side it is as long as it was high, and as high as it is wide
            expect(side.w).toBeGreaterThan(wall.h - 0.12);
            expect(side.h).toBeLessThan(0.75);
            expect(wall.d).toBeGreaterThan(0.3);
            expect(build(type, {kept: 'wall'}).map(p => p.slot)).not.toContain('stand');
            expect(build(type).map(p => p.slot)).not.toContain('bow');
            for (const kept of ['stand', 'wall', 'side']) expect(build(type, {kept, bow: true}).map(p => p.slot), kept).toContain('bow');
            // the body does not touch the floor in its stand, and rests on it when it lies
            expect(slotBounds(build(type), 'body').min[1]).toBeGreaterThan(0.1);
            expect(slotBounds(build(type, {kept: 'side'}), 'body').min[1]).toBeLessThan(0.002);
        }
    });
    it('are varnished: wood that shines', () => {
        const body = cello.slots.find(s => s.id === 'body')!.finish;
        expect(finishLook(body)).toMatchObject({roughness: 0.2, coat: 0.8});
        expect(finishLook({material: 'wood'}).roughness).toBe(0.6);
        expect(finishLook({material: 'wood'}).coat).toBeUndefined();
    });
});

describe('trumpet and trombone', () => {
    const trumpet = by('trumpet'), trombone = by('trombone');
    it('are as long as the real things, with a bell as wide', () => {
        const lying = sizeOf(trumpet, {kept: 'lying'});
        expect(lying.w).toBeGreaterThan(0.47);
        expect(lying.w).toBeLessThan(0.5);
        const brass = slotBounds(build(trombone), 'brass', 'trim', 'rubber');
        expect(brass.max[1] - brass.min[1]).toBeCloseTo(1.172, 2);
        // the bell is the widest round thing: 12.3 cm and 20.5 cm
        expect(by('trumpet-wall').size.d).toBeGreaterThan(0.123);
        expect(by('trombone-wall').size.d).toBeCloseTo(0.205 + 0.022, 2);
    });
    it('stand on a peg in their bell: a trombone so high that its slide is clear of the floor', () => {
        expect(slotBounds(build(trombone), 'brass', 'rubber').min[1]).toBeGreaterThan(0.02);
        expect(slotBounds(build(trumpet), 'brass').min[1]).toBeCloseTo(0.1, 3);
        expect(build(trumpet).map(p => p.slot)).toContain('stand');
    });
    it('lie on the rim of the bell when they are laid down', () => {
        for (const type of [trumpet, trombone]) {
            const parts = build(type, {kept: 'lying'});
            expect(parts.map(p => p.slot)).not.toContain('stand');
            expect(slotBounds(parts, 'brass', 'trim', 'rubber').min[1]).toBeLessThan(0.001);
            expect(sizeOf(type, {kept: 'lying'}).h).toBeLessThan(0.25);
        }
    });
    it('have three valves with buttons, and a slide', () => {
        expect(bodiesOf(build(trumpet).find(p => p.slot === 'pearl')!.mesh).length).toBe(3);
        expect(build(trombone).map(p => p.slot)).not.toContain('pearl');
    });
    it('hang on the wall as types of their own, on two pegs', () => {
        for (const id of ['trumpet-wall', 'trombone-wall', 'didgeridoo-wall']) {
            const type = by(id);
            expect([type.mount, type.snapBack, type.elevation]).toEqual(['wall', true, 1.5]);
            expect(type.params?.some(p => p.id === 'kept') ?? false).toBe(false);
            expect(build(type).map(p => p.slot)).toContain('stand');
        }
    });
});

describe('the drum kit', () => {
    const kit = by('drum-kit');
    const count = (given: Params, slot: string, min = 0): number => bodiesOf(build(kit, given).find(p => p.slot === slot)!.mesh).filter(b => b.indices.length / 3 > min).length;
    it('has five drums and four cymbals, or four and three', () => {
        expect(count({}, 'heads')).toBe(10);
        expect(count({}, 'cymbals')).toBe(4);
        expect(count({kit: 'compact'}, 'heads')).toBe(8);
        expect(count({kit: 'compact'}, 'cymbals')).toBe(3);
        expect(count({}, 'sticks')).toBe(2);
        expect(build(kit, {sticks: false}).map(p => p.slot)).not.toContain('sticks');
    });
    it('takes the room a kit takes, the compact one less', () => {
        const [standard, compact] = [sizeOf(kit, {}), sizeOf(kit, {kit: 'compact'})];
        expect(standard.w).toBeGreaterThan(1.5);
        expect(standard.w).toBeLessThan(1.9);
        expect(standard.d).toBeGreaterThan(1.2);
        expect(standard.d).toBeLessThan(1.6);
        expect(compact.w).toBeLessThan(standard.w - 0.15);
        expect(kit.sizes!.map(s => s.size)).toEqual([standard, compact]);
        expect(KITS.standard!.bass.slice(0, 2)).toEqual([22, 16]);
    });
    it('is set up the other way round for a left-hander', () => {
        const side = (given: Params): number => { const b = slotBounds(build(kit, given), 'seat'); return (b.min[0] + b.max[0]) / 2; };
        const hat = (given: Params): number => Number(/^M(-?[\d.]+)/.exec(kit.symbol!(sizeOf(kit, given), resolveParams(kit, given)).filter(p => p.style === 'line' && p.d.includes('a0.1778')).at(0)!.d)![1]);
        expect(sizeOf(kit, {left: true})).toEqual(sizeOf(kit, {}));
        expect(side({left: true})).toBeCloseTo(-side({}), 3);
        // the hi-hat is on the drummer's left, who looks to the front: on the plan's right
        expect(hat({})).toBeGreaterThan(0.2);
        expect(hat({left: true})).toBeLessThan(-0.2);
    });
});

describe('the didgeridoo and the music stand', () => {
    const didge = by('didgeridoo'), stand = by('music-stand');
    it('is as long as asked for, and never straight', () => {
        for (const length of [1, 1.3, 1.6]) expect(sizeOf(didge, {kept: 'lying', length}).w).toBeCloseTo(length + 0.02, 1);
        const wood = slotBounds(build(didge, {kept: 'lying'}), 'wood');
        // thicker than the tube alone: it bends
        expect(wood.max[2] - wood.min[2]).toBeGreaterThan(0.1);
    });
    it('has plain bands of colour, or none', () => {
        expect(build(didge).map(p => p.slot)).toEqual(expect.arrayContaining(['bands', 'lines']));
        expect(build(didge, {bands: false}).map(p => p.slot)).not.toContain('bands');
        expect(triangles(build(didge, {bands: false}))).toBeLessThan(triangles(build(didge)));
    });
    it('has a desk as high as asked for, with or without sheets', () => {
        const low = sizeOf(stand, {height: 0.6}), high = sizeOf(stand, {height: 1.3});
        expect(high.h - low.h).toBeCloseTo(0.7, 2);
        expect(stand.size.w).toBeCloseTo(0.5, 2);
        expect(build(stand, {sheets: false}).map(p => p.slot)).not.toContain('sheets');
    });
});

describe('a skin of one\'s own points', () => {
    it('turns a closed body outside out, and breaks the light at its edges only', () => {
        const ring = (y: number): [number, number, number][] => [[0, y, 0], [0, y, 1], [1, y, 1], [1, y, 0]];
        for (const rings of [[ring(0), ring(1)], [ring(1), ring(0)]]) {
            const mesh = new Skin().loft(rings).build();
            expect(insideOut(mesh)).toBe(0);
            let volume = 0;
            const v = (i: number) => [...mesh.positions.subarray(i * 3, i * 3 + 3)];
            for (let t = 0; t < mesh.indices.length; t += 3) {
                const [a, b, c] = [v(mesh.indices[t]!), v(mesh.indices[t + 1]!), v(mesh.indices[t + 2]!)];
                volume += (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) + a[1]! * (b[2]! * c[0]! - b[0]! * c[2]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6;
            }
            expect(volume).toBeCloseTo(1, 5);
            // a cube has three normals at every corner
            expect(mesh.positions.length / 3).toBe(24 + 2);
        }
    });
});

describe('where the instruments are found', () => {
    it('have a group of their own, where the piano is a guest', () => {
        for (const t of music) {
            expect(groupOf(t).id).toBe('music');
            expect(placesOf(t)).toEqual(['living']);
        }
        expect(groupsOf(itemType('piano')!).map(g => g.id)).toEqual(['media', 'music']);
    });
    it('are found by what people call them, and all of them by the room they stand in', () => {
        const first: [string, string][] = [
            ['Schlagzeug', 'drum-kit'], ['drums', 'drum-kit'], ['Drumset', 'drum-kit'], ['Kontrabass', 'double-bass'], ['Bassgeige', 'double-bass'], ['double bass', 'double-bass'],
            ['Cello', 'cello'], ['Violoncello', 'cello'], ['Posaune', 'trombone'], ['trombone', 'trombone'], ['Trompete', 'trumpet'], ['trumpet', 'trumpet'], ['Didgeridoo', 'didgeridoo'],
            ['Notenständer', 'music-stand'], ['notenstaender', 'music-stand'], ['music stand', 'music-stand'],
        ];
        for (const [word, id] of first) expect(ids(word)[0], word).toBe(id);
        for (const word of ['Musikzimmer', 'Proberaum', 'Musikinstrumente', 'music room', 'instrument']) expect(ids(word), word).toEqual(expect.arrayContaining([...music.map(t => t.id), 'piano']));
        expect(ids('blasinstrument')).toEqual(expect.arrayContaining(['trumpet', 'trombone', 'didgeridoo']));
        expect(ids('streichinstrument')).toEqual(['double-bass', 'cello']);
    });
});

describe('what the assistant is told of them', () => {
    it('has them in its index in one line, and each in full on demand', async () => {
        const {catalogueIndex, detailsText, systemText} = await import('../src/assistant/knowledge.ts'), {tokensOf} = await import('../src/assistant/recap.ts');
        const line = catalogueIndex().split('\n').find(l => l.startsWith('music: '))!;
        expect(line).toMatch(/^music: drum-kit [\d.×]+ \[kit,left,sticks\]; double-bass /);
        expect(line).toContain('[kept,size,bow]; cello ');
        expect(line).toContain('trumpet-wall^ ');
        // the whole group costs the instructions a quarter of a thousand tokens
        expect(tokensOf(line.length)).toBeLessThan(260);
        expect(systemText()).toContain(line);
        expect(detailsText(['cello'], allItemTypes())).toMatch(/cello\|Cello\|[\d.×]+\|body,fittings,bridge,strings,bow,stand,pads\|kept=stand\/wall\/side size=4-4\/3-4\/1-2\/1-4 bow=false\/true/);
        expect(detailsText(['drum-kit'], allItemTypes())).toMatch(/ready-made sizes: Standard, five drums = [\d.×]+; Compact, four drums = /);
    });
});
