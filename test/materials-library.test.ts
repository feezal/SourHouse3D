import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {Texture} from 'three';
import {materialDef} from '../src/materials/index.ts';
import type {Finish} from '../src/model/types.ts';
import {finishMaps} from '../src/view3d/maps.ts';
import {MaterialLibrary} from '../src/view3d/materials.ts';
import type {PaintDone, PaintJob} from '../src/view3d/paint-worker.ts';

/** paints as the worker does, one task later */
class Painter {
    static jobs = 0;
    onmessage: ((e: {data: PaintDone}) => void) | null = null;
    postMessage({id, finish, pxPerMetre}: PaintJob): void {
        Painter.jobs++;
        setTimeout(() => this.onmessage?.({data: {id, maps: finishMaps(materialDef(finish.material), finish, pxPerMetre)}}), 0);
    }
    terminate(): void {}
}
beforeEach(() => {
    Painter.jobs = 0;
    vi.stubGlobal('Worker', Painter);
});
afterEach(() => vi.unstubAllGlobals());
const wood = (color: string): Finish => ({material: 'wood', color});
const painted = (l: MaterialLibrary) => vi.waitFor(() => expect(l.busy).toBe(false));

describe('the pictures of the finishes', () => {
    it('have one relief for all colours, and it goes with the last of them', async () => {
        const l = new MaterialLibrary(() => undefined, 64), [a, b] = [l.get(wood('#8a6b4c')), l.get(wood('#c9b8a0'))];
        await painted(l);
        expect(a.map!.source).not.toBe(b.map!.source);
        expect(a.normalMap!.source).toBe(b.normalMap!.source);
        expect(a.roughnessMap!.source).toBe(b.roughnessMap!.source);
        expect(a.normalMap).not.toBe(b.normalMap);
        const one = l.get({material: 'parquet'});
        await painted(l);
        expect(one.normalMap!.source).not.toBe(a.normalMap!.source);
        l.dispose();
    });
    it('are on a small machine only on the graphics card, go when nobody wears them, and are painted again', async () => {
        const up: Texture[] = [], worn = new Set<ReturnType<MaterialLibrary['get']>>(), gone: Texture[] = [];
        const l = new MaterialLibrary(() => undefined, 64, {upload: t => {
            expect((t.image as {data: unknown}).data).not.toBeNull();
            t.addEventListener('dispose', () => gone.push(t));
            up.push(t);
        }, worn: () => worn});
        const first = l.get(wood('#8a6b4c')), lawn = l.get({material: 'plaster', color: '#dddddd'});
        await painted(l);
        expect(up.every(t => (t.image as {data: unknown}).data === null)).toBe(true);
        expect((first.map!.image as {width: number}).width).toBeGreaterThan(0);
        // worn without being asked for again
        worn.add(lawn);
        const most = l.bytes;
        let top = 0;
        for (let i = 0; i < 30; i++) {
            l.begin();
            l.get(wood(`#10${(16 + i).toString(16)}40`));
            l.end();
            await painted(l);
            top = Math.max(top, l.bytes);
        }
        // the one of now, six to come back to, and the lawn
        expect(top).toBeLessThan(most * 6);
        expect(gone.length).toBeGreaterThan(20);
        expect(lawn.map).not.toBeNull();
        expect(gone).not.toContain(up.find(t => t.source === lawn.map!.source));
        const before = Painter.jobs;
        l.begin();
        const again = l.get(wood('#8a6b4c'));
        expect([again === first, Painter.jobs]).toEqual([false, before + 1]);
        await painted(l);
        expect(again.normalMap).not.toBeNull();
        // the graphics card has forgotten everything
        const old = again.map;
        l.reload();
        expect([again.map, l.busy]).toEqual([null, true]);
        await painted(l);
        expect(again.map).not.toBe(old);
        expect(again.map).not.toBeNull();
        l.dispose();
    });
});
