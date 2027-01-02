// Building services are shown and hidden by category, pipes and cables by a switch of their own: what goes, what stays, that plan, pointer and selection agree about it, and that no file of the house is concerned.
import {describe, expect, it} from 'vitest';
import {DEFAULT_SETTINGS, Editor, type KeptSettings} from '../src/app/editor.ts';
import {Refs} from '../src/assistant/refs.ts';
import {useTool} from '../src/assistant/tools.ts';
import {isLineShown, isShown} from '../src/catalog/fixed.ts';
import {itemType} from '../src/catalog/index.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {packProject} from '../src/io/project-file.ts';
import {emptyHome} from '../src/model/doc.ts';
import {registerModelActions} from '../src/model/actions.ts';
import {Store} from '../src/model/store.ts';
import type {Item, LineMedium} from '../src/model/types.ts';
import {planSvg} from '../src/plan2d/export.ts';
import {washPaper} from '../src/plan2d/palette.ts';
import {pickAll} from '../src/plan2d/pick.ts';
import {planScene} from '../src/plan2d/scene.ts';
import type {Tool} from '../src/tools/types.ts';
import {linesSeen, toggleAllLines, toggleLines} from '../src/ui/tech-view.ts';
import {P, line, put} from './lines-kit.ts';

const cabinet = {id: 'c', type: 'meter-cabinet'}, router = {id: 'r', type: 'router'}, sofa = {id: 's', type: 'sofa-3'}, socket = {id: 'o', type: 'socket'};

describe('what is to be seen', () => {
    it('building services stay without the furniture and go with their category', () => {
        // furniture, hidden, held → cabinet, router, sofa, socket
        const cases: [boolean, ('power' | 'data')[], string[], boolean[]][] = [
            [true, [], [], [true, true, true, true]], [false, [], [], [true, true, false, false]], [true, ['power'], [], [false, true, true, true]], [false, ['power'], [], [false, true, false, false]],
            [true, ['power', 'data'], [], [false, false, true, true]], [true, ['power'], ['c'], [true, true, true, true]], [false, ['power', 'data'], ['r', 's'], [false, true, true, false]],
        ];
        for (const [furniture, away, held, want] of cases) expect([cabinet, router, sofa, socket].map(i => isShown(i, furniture, new Set(held), away)), JSON.stringify([furniture, away, held])).toEqual(want);
    });
    it('a line goes with what runs in it, and one of a newer version stays', () => {
        const of = (medium: string) => ({id: 'l', medium: medium as LineMedium});
        expect([of('gas'), of('heat'), of('water'), of('steam')].map(l => isLineShown(l, ['heating']))).toEqual([false, false, true, true]);
        expect(isLineShown(of('gas'), ['heating'], new Set(['l']))).toBe(true);
    });
});

const house = () => {
    const doc = emptyHome('Haustechnik'), levelId = doc.levels[0]!.id;
    const thing = (id: string, type: string, x: number): Item => ({id, type, levelId, x, y: 0, rotation: 0, elevation: 0, ...itemType(type)!.size});
    put(doc, thing('cabinet', 'meter-cabinet', 0), thing('router', 'router', 3), thing('sofa', 'sofa-3', 6));
    put(doc, line(levelId, [P(0, 2), P(4, 2)], {id: 'cable', medium: 'power', kind: 'cable'}), line(levelId, [P(0, 4), P(4, 4)], {id: 'lan', medium: 'data', kind: 'cable'}));
    return {doc, levelId};
};
const SCENE = {roof: false, below: false, floors: false, dimensions: false, wash: washPaper} as const;

describe('with electricity hidden', () => {
    const {doc, levelId} = house();
    const keys = (o: object) => planScene(doc, levelId, {...SCENE, furniture: true, ...o}).nodes.map(n => n.key).filter(k => /^(item|line):/.test(k)).toSorted();
    it('the plan leaves it out, on the screen and in a file, and has what is held', () => {
        expect(keys({hiddenTech: ['power'], hiddenLines: ['power']})).toEqual(['item:router', 'item:sofa', 'line:lan']);
        expect(keys({hiddenTech: ['power'], hiddenLines: ['power'], held: new Set(['cable'])})).toEqual(['item:router', 'item:sofa', 'line:cable', 'line:lan']);
        // each by itself
        expect(keys({hiddenTech: ['power']})).toEqual(['item:router', 'item:sofa', 'line:cable', 'line:lan']);
        expect(keys({hiddenLines: ['power']})).toEqual(['item:cabinet', 'item:router', 'item:sofa', 'line:lan']);
        const svg = planSvg(doc, levelId, {hiddenLines: ['power']});
        expect([svg.includes('class="line m-power'), svg.includes('class="line m-data')]).toEqual([false, true]);
    });
    it('only what is drawn can be taken', () => {
        const at = (x: number, y: number, selection: {kind: 'line' | 'item'; id: string}[] = []) =>
            pickAll(doc, levelId, {x, y}, {tolerance: 0.05, furniture: true, hiddenTech: ['power'], hiddenLines: ['power'], roof: false, selection}).map(r => r.id);
        expect([at(2, 2), at(2, 4), at(0, 0), at(3, 0)]).toEqual([[], ['lan'], [], ['router']]);
        expect(at(2, 2, [{kind: 'line', id: 'cable'}])).toEqual(['cable']);
    });
});

describe('the editor', () => {
    const editorOf = (settings = {}) => new Editor(new Store(house().doc), settings);
    it('shows the devices and hides pipes and cables until somebody wants to see them', () => {
        const e = editorOf(), {lines} = e.store.doc;
        expect([e.techAway, e.showsLine(lines['cable']!), e.showsLine(lines['lan']!)]).toEqual([[], false, false]);
        e.store.select([{kind: 'line', id: 'cable'}]);
        expect(e.showsLine(lines['cable']!)).toBe(true);
    });
    it('shows the lines of a category that is about to be drawn, and brings back the devices of one that is taken in hand', () => {
        const e = editorOf({hiddenTech: ['power', 'data', 'heating']});
        e.showTech('data');
        expect([e.settings.shownLines, e.settings.hiddenTech, e.toast]).toEqual([['data'], ['power', 'data', 'heating'], null]);
        e.welcome([{id: '', type: 'meter-cabinet'}], [{medium: 'gas'}]);
        expect([e.settings.shownLines, e.settings.hiddenTech]).toEqual([['data', 'heating'], ['data', 'heating']]);
        expect(e.toast?.text).toMatch(/Strom|Electricity/);
        e.toast = null;
        e.showDevices('water');
        e.showDevices(null);
        e.showTech(null);
        expect(e.toast).toBeNull();
    });
    it('selects with "everything" what is seen', () => {
        const e = editorOf({hiddenTech: ['power'], shownLines: ['data']});
        registerModelActions(e);
        e.run('edit.selectAll');
        expect(e.store.selection.map(r => r.id).toSorted()).toEqual(['lan', 'router', 'sofa']);
    });
    it('shows the category whose flow is looked at whatever its switches say, and leaves them alone', () => {
        const e = editorOf({hiddenTech: ['power', 'data']}), {lines} = e.store.doc;
        e.set({flow: 'power'});
        expect([e.techAway, e.showsLine(lines['cable']!), e.showsLine(lines['lan']!)]).toEqual([['data'], true, false]);
        expect([e.settings.hiddenTech, e.settings.shownLines]).toEqual([['power', 'data'], []]);
        // nothing in the hand: the key that leads out of everything leads out of this too
        e.cancel();
        expect([e.settings.flow, e.techAway, e.showsLine(lines['cable']!)]).toEqual(['off', ['power', 'data'], false]);
    });
    it('switches all pipes and cables: with only some of them shown the others come first', () => {
        const e = editorOf({shownLines: ['data', 'water']});
        const seen = [linesSeen(e)];
        for (let i = 0; i < 2; i++) { toggleAllLines(e); seen.push(linesSeen(e)); }
        // what the house has decides, not a category it has nothing of
        toggleLines(e, 'data');
        seen.push(linesSeen(e));
        toggleLines(e, 'power');
        seen.push(linesSeen(e));
        expect(seen).toEqual(['some', 'all', 'none', 'some', 'all']);
        expect(e.settings.hiddenTech).toEqual([]);
    });
    it('ends the flow view with another house, and does not begin with one', () => {
        const e = editorOf();
        e.set({flow: 'water'});
        expect(e.keep).not.toHaveProperty('flow');
        e.arrive();
        expect(e.settings.flow).toBe('off');
        e.restore({flow: 'water'});
        expect(e.settings.flow).toBe('off');
    });
    it('reads what an older, a newer and a broken program has stored', () => {
        const {hiddenTech: _, shownLines: __, ...old} = DEFAULT_SETTINGS;
        const read = (kept: object) => { const e = editorOf(); e.restore(kept as KeptSettings); return [e.settings.hiddenTech, e.settings.shownLines]; };
        expect([read(old), read({hiddenTech: ['data', 'steam'], shownLines: ['water', 'steam']}), read({hiddenTech: 'power', shownLines: 3}), read({hiddenTech: null})]).toEqual([[[], []], [['data'], ['water']], [[], []], [[], []]]);
    });
});

describe('no file of the house is concerned', () => {
    it('it has everything, and so has the plan the assistant looks at', async () => {
        const e = new Editor(new Store(house().doc)), when = new Date(2027, 0, 1), drawn: string[] = [];
        const look = () => useTool('look', {view: 'plan'}, {
            editor: e, refs: new Refs(), levelId: e.store.levelId, photos: new Map(), photograph: () => Promise.resolve(null), draw: svg => { drawn.push(svg); return Promise.resolve(''); }, still: () => true, library: null,
        });
        const files = async () => [packProject(e.store.doc, new Map(), undefined, when), (await feezalGlb(e.store.doc, e.model)).glb].map(b => Buffer.from(b).toString('base64'));
        const before = await files();
        await look();
        e.set({hiddenTech: ['power', 'data'], shownLines: ['water'], flow: 'data', showFurniture: false});
        expect(e.model.parts.some(p => p.ref.id === 'cable')).toBe(true);
        expect(await files()).toEqual(before);
        await look();
        expect(drawn[0]).toContain('class="line m-power');
        expect(drawn[1]).toBe(drawn[0]);
    });
});

describe('the wall a tool works on', () => {
    it('is held until another one is named or another tool is taken', () => {
        const e = new Editor(new Store(house().doc)), told: string[] = [];
        for (const id of ['select', 'line']) e.registerTool({id} as Tool);
        e.subscribe(x => told.push(x));
        e.holdWall('w');
        e.holdWall('w');
        expect([e.wallInHand, told]).toEqual(['w', ['overlay']]);
        e.setTool('line');
        expect(e.wallInHand).toBeNull();
    });
});
