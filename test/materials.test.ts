import {expect, test} from 'vitest';
import {allMaterials, carriedColor, finishLook, finishParams, materialDef} from '../src/materials/index.ts';

const hex = /^#[0-9a-f]{6}$/;

test('the library is complete and consistent', () => {
    const all = allMaterials();
    for (const id of ['paint', 'plaster', 'parquet', 'roof-tiles', 'grass', 'fabric', 'leather', 'wood', 'metal', 'glass', 'plastic', 'lacquer']) {
        expect(all.some(m => m.id === id), id).toBe(true);
    }
    for (const m of all) {
        expect(m.name.de && m.name.en, m.id).toBeTruthy();
        expect(m.uses.length, m.id).toBeGreaterThan(0);
        expect(m.color, m.id).toMatch(hex);
        for (const s of m.swatches ?? []) expect(s.color, m.id).toMatch(hex);
        const ids = new Set((m.params ?? []).map(p => p.id));
        expect(ids.size, m.id).toBe(m.params?.length ?? 0);
        for (const p of m.params ?? []) {
            if (p.type === 'number') expect(p.default >= p.min && p.default <= p.max, `${m.id}.${p.id}`).toBe(true);
            if (p.type === 'select') expect(p.options.some(o => o.value === p.default), `${m.id}.${p.id}`).toBe(true);
        }
        expect(new Set(m.presets?.map(p => p.id)).size, m.id).toBe(m.presets?.length ?? 0);
        for (const p of m.presets ?? []) {
            for (const [k, v] of Object.entries(p.params ?? {})) {
                const spec = m.params?.find(s => s.id === k);
                expect(spec, `${m.id}/${p.id}: ${k}`).toBeDefined();
                if (spec?.type === 'select' && !hex.test(String(v))) expect(spec.options.map(o => o.value), `${m.id}/${p.id}`).toContain(v);
                if (spec?.type === 'number') expect(Number(v) >= spec.min && Number(v) <= spec.max, `${m.id}/${p.id}: ${k}`).toBe(true);
            }
            if (p.color) expect(p.color).toMatch(hex);
        }
    }
});

test('defaults follow the other parameters, given values win and stay in range', () => {
    expect(finishParams({material: 'parquet'})).toMatchObject({pattern: 'plank', width: 0.18});
    expect(finishParams({material: 'parquet', params: {pattern: 'herringbone'}})).toMatchObject({width: 0.09, length: 0.54});
    expect(finishParams({material: 'parquet', params: {pattern: 'herringbone', width: 0.12}})).toMatchObject({width: 0.12});
    expect(finishParams({material: 'parquet', params: {width: -3, length: 'x', nonsense: 1}})).toMatchObject({width: 0.02, length: 2.2});
});

test('the look follows tint and parameters', () => {
    expect(finishLook({material: 'metal', params: {kind: 'brass'}})).toMatchObject({color: '#c5a05a', metalness: 0.95});
    expect(finishLook({material: 'parquet', params: {species: 'walnut'}}).color).toBe('#75523a');
    expect(finishLook({material: 'parquet', color: '#112233'}).color).toBe('#112233');
    expect(finishLook({material: 'mirror', color: '#112233'}).color).toBe('#e9edee');
    expect(materialDef('from-the-future').id).toBe('paint');
});

test('a colour of one’s own goes along to another material, the usual one of a material does not', () => {
    const to = (material: string, color: string, next: string) => carriedColor({material, color}, materialDef(next));
    expect(to('roof-tiles', '#a4503c', 'roof-slate')).toBeUndefined();
    expect(to('roof-tiles', '#123456', 'roof-slate')).toBe('#123456');
    expect(to('paint', '#f4f1ea', 'plaster')).toBe('#f4f1ea');
    expect(to('paint', '#f4f1ea', 'roof-slate')).toBeUndefined();
});
