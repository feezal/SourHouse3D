import {expect, test} from 'vitest';
import {allMaterials, finishLook} from '../src/materials/index.ts';
import type {Raster} from '../src/materials/types.ts';
import type {Finish} from '../src/model/types.ts';

const painted = allMaterials().filter(m => m.paint);
const finishes = (id: string): Finish[] => {
    const def = painted.find(m => m.id === id)!;
    return [
        {material: id},
        ...(def.presets ?? []).map(p => ({material: id, ...(p.color ? {color: p.color} : {}), ...(p.params ? {params: p.params} : {})})),
        ...(def.params ?? []).flatMap(p => (p.type === 'select' && !p.default.startsWith('#') && p.id !== 'species' ? p.options.map(o => ({material: id, params: {[p.id]: o.value}})) : [])),
    ];
};

/** mean difference between two neighbouring lines of the picture; `at` = −1: over the edge of the sheet */
function step(r: Raster, vertical: boolean, at: number): number {
    const {width: w, height: h, color: c} = r, n = vertical ? h : w, size = vertical ? w : h;
    const a = at < 0 ? size - 1 : at, b = (a + 1) % size;
    let sum = 0;
    for (let i = 0; i < n; i++) {
        const p = (vertical ? i * w + a : a * w + i) * 4, q = (vertical ? i * w + b : b * w + i) * 4;
        sum += Math.abs(c[p]! - c[q]!) + Math.abs(c[p + 1]! - c[q + 1]!) + Math.abs(c[p + 2]! - c[q + 2]!);
    }
    return sum / n / 3;
}

test.each(painted.map(m => m.id))('%s: seamless, in its colour, the same every time', id => {
    for (const f of finishes(id)) {
        const def = painted.find(m => m.id === id)!, r = def.paint!(f, 64), label = JSON.stringify(f);
        expect(r.width <= 1024 && r.height <= 1024, label).toBe(true);
        expect(r.color.length, label).toBe(r.width * r.height * 4);
        expect(r.metres[0] >= 0.05 && r.metres[1] >= 0.05, label).toBe(true);
        for (const vertical of [true, false]) {
            const size = vertical ? r.width : r.height;
            let most = 0;
            for (let i = 0; i < size - 1; i++) most = Math.max(most, step(r, vertical, i));
            expect(step(r, vertical, -1), `${label} ${vertical ? 'left-right' : 'top-bottom'}`).toBeLessThanOrEqual(most * 1.4 + 1);
        }
        if (def.params?.some(p => p.id === 'second')) continue;
        const want = Number.parseInt(finishLook(f).color.slice(1), 16), mean = [0, 0, 0];
        for (let i = 0; i < r.color.length; i += 4) for (let k = 0; k < 3; k++) mean[k]! += r.color[i + k]!;
        const got = mean.map(v => v / (r.color.length / 4));
        const off = Math.hypot(got[0]! - (want >> 16), got[1]! - ((want >> 8) & 255), got[2]! - (want & 255));
        expect(off, `${label}: mean ${got.map(Math.round)}`).toBeLessThan(75);
    }
    const f = {material: id};
    expect(painted.find(m => m.id === id)!.paint!(f, 64)).toEqual(painted.find(m => m.id === id)!.paint!(f, 64));
});

test('odd parameters do not break a painter', () => {
    for (const def of painted) {
        for (const end of ['min', 'max'] as const) {
            const params = Object.fromEntries((def.params ?? []).flatMap(p => (p.type === 'number' ? [[p.id, p[end]]] : [])));
            const r = def.paint!({material: def.id, params}, 48);
            expect(r.width > 0 && r.height > 0, def.id).toBe(true);
            expect(r.metres.every(m => m > 0 && m < 14), `${def.id} ${end} ${r.metres}`).toBe(true);
        }
    }
}, 60_000);
