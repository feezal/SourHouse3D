import {expect, it} from 'vitest';
import {strFromU8, unzipSync} from 'fflate';
import {Editor} from '../src/app/editor.ts';
import {printers} from '../src/catalog/sets/printer.ts';
import {itemType, resolveParams} from '../src/catalog/index.ts';
import type {ItemPart} from '../src/catalog/types.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Lamps} from '../src/view3d/lamps.ts';
import {propertiesOf} from '../src/ui/properties.ts';
import {bounds, checkSet, posed} from './catalog-kit.ts';

const type = printers[0]!, usual = resolveParams(type), build = (p: object, size = type.size) => type.build(size, {...usual, ...p});
// the open door stands out of its size and is looked at below
checkSet('printer', printers.map(x => ({...x, params: x.params!.filter(p => p.id !== 'door')})), {maxTriangles: 10000});

const of = (list: ItemPart[], part: string) => bounds(list.filter(p => p.work?.part === part).map(posed));

it('the holder of the spool goes elsewhere and the case keeps its measures', () => {
    const wide = (spool: string) => type.resized!(type.size, usual, {...usual, spool});
    expect(wide('none')).toEqual({w: 0.358, d: 0.4, h: 0.46});
    expect(wide('back')).toEqual({w: 0.358, d: 0.482, h: 0.46});
    expect(type.resized!(wide('back'), {...usual, spool: 'back'}, usual)).toEqual(type.size);
    for (const spool of ['none', 'back']) {
        const size = wide(spool), b = bounds(build({spool}, size).map(posed));
        for (const [i, s] of [size.w, size.h, size.d].entries()) expect(b.max[i]! - b.min[i]!).toBeCloseTo(s, 2);
    }
});

it('the door opens to the front, about its left edge', () => {
    const shut = bounds(build({}).filter(p => p.motion).map(posed)), open = bounds(build({door: true}).filter(p => p.motion).map(posed));
    expect(shut.max[2]).toBeLessThan(type.size.d / 2 + 0.002);
    expect(open.max[2]).toBeGreaterThan(type.size.d / 2 + 0.25);
    expect(open.max[0]).toBeLessThan(shut.min[0]! + 0.05);
});

it('head, beam and bed stay inside the case on all their way', () => {
    for (const size of [type.size, {...type.size, ...type.min}, {...type.size, ...type.max}]) {
        const list = build({}, size), hull = bounds(list.filter(p => p.slot === 'panels').map(p => p.mesh)), grows = type.work!(size, usual).grows!;
        for (const part of ['head', 'beam', 'bed']) {
            const {work} = list.find(p => p.work?.part === part)!, b = of(list, part);
            for (let i = 0; i < 3; i++) {
                const ways = [work!.a, work!.b, work!.progress].map(v => v?.[i] ?? 0);
                expect(b.min[i]! + ways.reduce((s, v) => s + Math.min(0, v), 0), `${part} ${'xyz'[i]}`).toBeGreaterThan(hull.min[i]! + 0.004);
                expect(b.max[i]! + ways.reduce((s, v) => s + Math.max(0, v), 0), `${part} ${'xyz'[i]}`).toBeLessThan(i === 1 ? size.h - 0.01 : hull.max[i]! - 0.004);
            }
        }
        // the nozzle is over the plate from edge to edge, and just above it
        const {work} = list.find(p => p.work?.part === 'head')!, x = (of(list, 'head').min[0]! + of(list, 'head').max[0]!) / 2;
        expect(x + work!.a![0] / 2).toBeCloseTo(grows.at[0], 3);
        expect(work!.a![0]).toBeLessThan(grows.size[0]);
        expect(of(list, 'head').min[1]! - grows.at[1]).toBeCloseTo(0.0005, 4);
        expect(of(list, 'bed').max[1]).toBeCloseTo(grows.at[1], 3);
    }
});

it('nothing is on the bed unless it is asked for, and then it reaches from the plate to the nozzle', () => {
    expect(build({}).some(p => p.making || (p.work && p.motion))).toBe(false);
    const list = build({print: true}), print = bounds(list.filter(p => p.making).map(posed));
    expect(print.min[1]).toBeCloseTo(of(list, 'bed').max[1]!, 2);
    expect(print.max[1]).toBeCloseTo(of(list, 'head').min[1]!, 2);
    expect(print.max[1]! - print.min[1]!).toBeGreaterThan(0.04);
});

it('its light is switched like that of a lamp, but it is no lamp of the room', async () => {
    const doc = structuredClone(emptyHome()), levelId = doc.levels[0]!.id;
    doc.items['pr'] = {id: 'pr', levelId, type: type.id, x: 0, y: 0, elevation: 0, rotation: 0, ...type.size};
    doc.items['l'] = {id: 'l', levelId, type: 'lamp-floor', x: 3, y: 0, elevation: 0, rotation: 0, ...itemType('lamp-floor')!.size};
    const editor = new Editor(undefined, {quality: 'high'});
    editor.store.load(doc);
    const lamps = new Lamps(editor), on = (id: string) => lamps.glow({kind: 'item', id}) !== null, toggle = () => propertiesOf(editor.store.doc, {kind: 'item', id: 'pr'}).find(p => p.id === 'light')!;
    lamps.setDark(1);
    expect([on('l'), on('pr')]).toEqual([true, false]);
    expect(toggle().value).toBe(false);
    editor.store.update('light', d => void (d.items['pr']!.light = {on: true}));
    expect(on('pr')).toBe(true);
    expect(toggle().value).toBe(true);
    // in Sweet Home 3D's file it is a piece of furniture too: what reads that would make a lamp of it
    const xml = strFromU8(unzipSync(await sh3dFile(editor.store.doc, editor.model))['Home.xml']!);
    expect(xml.match(/<light /g)).toHaveLength(1);
    expect(xml).toContain('SourHouse3D#printer-3d');
});
