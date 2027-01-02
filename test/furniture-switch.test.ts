// The switch "furniture": what goes, what stays with the building, and that the plan and the pointer agree about it.
import {describe, expect, it} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {isFixed, isShown} from '../src/catalog/fixed.ts';
import {techCategory} from '../src/catalog/groups.ts';
import {builtInTypes, itemType} from '../src/catalog/index.ts';
import {demoHome} from '../src/model/demo.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Item} from '../src/model/types.ts';
import {pickAll} from '../src/plan2d/pick.ts';
import {planSvg} from '../src/plan2d/export.ts';
import {washPaper} from '../src/plan2d/palette.ts';
import {planScene} from '../src/plan2d/scene.ts';

describe('what belongs to the building', () => {
    it('is this and the building services, and nothing else', () => {
        expect(builtInTypes().filter(t => techCategory(t.id)).every(isFixed)).toBe(true);
        expect(builtInTypes().filter(t => isFixed(t) && !techCategory(t.id)).map(t => t.id).toSorted()).toEqual([
            'awning', 'block', 'chimney', 'cylinder', 'doorbell', 'garden-gate', 'heat-pump', 'mailbox', 'porch', 'satellite-dish', 'solar-panels', 'solar-thermal', 'terrace-roof', 'tv-aerial',
            'wallbox', 'wallbox-post', 'weather-station',
        ]);
    });
    it('is no model from outside, whatever it says it is, and nothing unknown', () => {
        expect(isFixed({id: 'asset:1', category: 'outdoor'})).toBe(false);
        expect(isFixed(undefined)).toBe(false);
        for (const id of ['kitchen-sink', 'toilet', 'lamp-pendant', 'radiator', 'bin', 'tree-birch', 'garden-table', 'carport', 'car-compact']) expect(isFixed(itemType(id)), id).toBe(false);
    });
    it('is seen with the switch off, like what one holds', () => {
        const sofa = {id: 'a', type: 'sofa-3'};
        expect([isShown(sofa, true), isShown(sofa, false), isShown(sofa, false, new Set(['a'])), isShown({id: 'b', type: 'chimney'}, false)]).toEqual([true, false, true, true]);
    });
});

describe('with the furniture switched off', () => {
    const doc: HomeDoc = structuredClone(demoHome()), levelId = doc.levels.find(l => l.elevation === 0)!.id;
    const put = (type: string, x: number): Item => {
        return (doc.items[type] = {id: type, type, levelId, x, y: -30, rotation: 0, elevation: 0, ...itemType(type)!.size});
    };
    const sofa = put('sofa-3', -30), block = put('block', -20);
    const keys = (held?: ReadonlySet<string>) => planScene(doc, levelId, {furniture: false, roof: false, below: false, floors: false, dimensions: false, wash: washPaper, ...(held ? {held} : {})}).nodes.map(n => n.key).filter(k => k.startsWith('item:'));
    it('the plan draws what stays, and what is held', () => {
        expect(keys()).toContain(`item:${block.id}`);
        expect(keys()).not.toContain(`item:${sofa.id}`);
        expect(keys(new Set([sofa.id]))).toContain(`item:${sofa.id}`);
    });
    it('a plan in a file has the same', () => {
        const count = (furniture: boolean): number => planScene(doc, levelId, {furniture, roof: false, below: false, floors: false, dimensions: false, wash: washPaper}).nodes.filter(n => n.key.startsWith('item:')).length;
        expect(count(false)).toBeLessThan(count(true));
        expect(planSvg(doc, levelId, {furniture: false}).length).toBeLessThan(planSvg(doc, levelId).length);
    });
    it('only what is drawn can be taken', () => {
        const o = {tolerance: 0.05, furniture: false, roof: false};
        expect(pickAll(doc, levelId, sofa, {...o, selection: []}).some(r => r.id === sofa.id)).toBe(false);
        expect(pickAll(doc, levelId, sofa, {...o, selection: [{kind: 'item', id: sofa.id}]}).some(r => r.id === sofa.id)).toBe(true);
        expect(pickAll(doc, levelId, block, {...o, selection: []}).some(r => r.id === block.id)).toBe(true);
    });
    it('whoever takes a piece of furniture gets it all back; a chimney changes nothing', () => {
        const editor = new Editor(new Store(doc), {showFurniture: false});
        editor.welcome([{id: '', type: 'chimney'}]);
        expect(editor.settings.showFurniture).toBe(false);
        expect(editor.shows(sofa)).toBe(false);
        editor.store.select([{kind: 'item', id: sofa.id}]);
        expect(editor.shows(sofa)).toBe(true);
        editor.welcome([{id: '', type: 'sofa-3'}]);
        expect(editor.settings.showFurniture).toBe(true);
        expect(editor.toast?.text).toBeTruthy();
    });
});
