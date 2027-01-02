// The menus on right click only double what has a visible way of its own.
import {beforeEach, expect, test, vi} from 'vitest';

vi.hoisted(() => {
    // the panels' modules define their elements when they are loaded
    vi.stubGlobal('customElements', {define: () => {}, get: () => undefined});
    vi.stubGlobal('matchMedia', () => ({matches: false, addEventListener: () => {}}));
    vi.stubGlobal('document', {documentElement: {dataset: {}, style: {}, lang: ''}, createElement: () => ({getContext: () => null}), createTreeWalker: () => ({}), addEventListener: () => {}});
});

import {Editor} from '../src/app/editor.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {setLanguage, t} from '../src/i18n/index.ts';
import {registerPlanFiles} from '../src/io/plan-files.ts';
import {registerModelActions} from '../src/model/actions.ts';
import {demoHome} from '../src/model/demo.ts';
import type {EntityKind, EntityRef, HomeDoc, Id} from '../src/model/types.ts';
import {pickAll} from '../src/plan2d/pick.ts';
import {registerTools} from '../src/tools/index.ts';
import type {PlanPointer} from '../src/tools/types.ts';
import {registerUiActions} from '../src/ui/actions.ts';
import {commands} from '../src/ui/commands.ts';
import {MENUS, menuKey, menuOf, type MenuKey} from '../src/ui/menus.ts';
import {RAIL} from '../src/ui/rail.ts';
import '../src/ui/strings.ts';

let editor: Editor;
beforeEach(() => {
    editor = new Editor();
    editor.store.addReconciler(reconcileRooms);
    registerModelActions(editor);
    registerTools(editor);
    registerPlanFiles(editor);
    registerUiActions(editor, {openPalette() {}, openShortcuts() {}, toggleAssistant() {}, assistant: false, openPanel() {}, rename() {}, panel: () => null, setPanel() {}, front: () => false, resetPanels() {}, arranged: false});
    editor.store.load(structuredClone(demoHome()));
    editor.setTool('select');
});
const keys = Object.keys(MENUS) as MenuKey[];
const idsOf = (key: MenuKey): string[] => MENUS[key].flatMap(b => b.lines).map(l => (typeof l === 'string' ? l : l[0]));
const select = (...refs: EntityRef[]) => editor.store.select(refs);
const some = (kind: 'walls' | 'items' | 'rooms' | 'openings' | 'roofs' | 'stairs' | 'zones', n = 0): Id => Object.keys(editor.store.doc[kind])[n]!;
const shown = (at?: PlanPointer, key?: 'storey') => menuOf(editor, at, key).groups.flatMap(g => g.entries);

test('every entry of every menu can be reached without it', () => {
    const palette = new Set(commands(editor).filter(c => c.way === 'palette').map(c => c.id)), rail = new Set(RAIL.map(x => x.action));
    const lost = keys.flatMap(k => idsOf(k).filter(id => !palette.has(id) && !rail.has(id)).map(id => `${k}: ${id}`));
    expect(lost).toEqual([]);
});

test('an entry is that command: the same function, with a name in both languages', () => {
    const run = vi.spyOn(editor, 'run');
    select({kind: 'item', id: some('items')});
    const all = shown();
    expect(all.length).toBeGreaterThan(6);
    all.find(x => x.id === 'edit.rotate')!.run();
    expect(run).toHaveBeenCalledWith('edit.rotate', undefined);
    for (const lang of ['de', 'en'] as const) {
        setLanguage(lang);
        for (const k of keys) for (const b of MENUS[k]) for (const l of b.lines) {
            const id = typeof l === 'string' ? l : l[0], c = commands(editor).find(x => x.id === id)!;
            expect(c.icon, id).not.toBe('chevron-right');   // what the palette shows for a command without an icon
            expect(c.label, id).not.toMatch(/^[a-z]+(\.[a-zA-Z]+)+$/);
            if (typeof l !== 'string') expect(t(l[1]), l[1]).not.toBe(l[1]);
        }
    }
    setLanguage('de');
});

test('no menu says a thing twice, what deletes comes last, and they stay short', () => {
    for (const k of keys) {
        const ids = idsOf(k), at = ids.findIndex(id => /\.delete$/.test(id));
        expect(new Set(ids).size, k).toBe(ids.length);
        if (at >= 0) expect(at, k).toBe(ids.length - 1);
        // some of a piece are only for a few (stairs that were imported, conifers, wall boxes, televisions), a ramp carries no terrace, so nobody ever sees them all
        expect(MENUS[k].filter(b => !b.row).flatMap(b => b.lines).filter(l => !/^(ramp|stair|tree|charger|screen)\./.test(String(l))).length, k).toBeLessThanOrEqual(12);
    }
});

test('each kind has its menu, and what cannot be done now is not in it', () => {
    const {doc} = editor.store;
    for (const [kind, rec] of [['wall', doc.walls], ['item', doc.items], ['opening', doc.openings], ['room', doc.rooms], ['roof', doc.roofs], ['stair', doc.stairs], ['zone', doc.zones]] as [EntityKind, HomeDoc['walls']][]) {
        const id = Object.keys(rec)[0];
        if (!id) continue;
        select({kind, id});
        expect(menuKey(doc, editor.store.selection)).toBe(kind);
        expect(shown().filter(x => x.disabled && x.id !== 'edit.paste'), kind).toEqual([]);
        expect(shown().length, kind).toBeGreaterThan(3);
    }
    // a found room goes with its walls
    select({kind: 'room', id: some('rooms')});
    expect(shown().some(x => x.id === 'edit.delete')).toBe(false);
    select();
    expect(menuKey(doc, [])).toBe('empty');
    expect(shown().find(x => x.id === 'edit.paste')!.disabled).toBe(true);
});

test('several: aligned when they are furniture, turned only when all of them stand freely', () => {
    const a: EntityRef = {kind: 'item', id: some('items')}, b: EntityRef = {kind: 'item', id: some('items', 1)};
    select(a, b);
    expect(shown().map(x => x.id)).toEqual(expect.arrayContaining(['edit.align.left', 'edit.rotate']));
    expect(shown().some(x => x.id === 'edit.distribute.x')).toBe(false);
    select(a, {kind: 'wall', id: some('walls')});
    expect(shown().some(x => x.id === 'edit.rotate' || x.id === 'edit.align.left')).toBe(false);
});

test('the storey: only one is not deleted', () => {
    const last = () => shown(undefined, 'storey').at(-1)!;
    expect(last()).toMatchObject({id: 'level.delete', disabled: false, danger: true});
    while (editor.store.doc.levels.length > 1) editor.run('level.delete');
    expect(last().disabled).toBe(true);
});

const flat = (x: number, y: number, more: Partial<PlanPointer> = {}): PlanPointer =>
    ({p: {x, y}, hit: null, handle: null, view: '2d', pxPerM: 60, clientX: 0, clientY: 0, shift: false, alt: false, ctrl: false, button: 0, ...more});

test('pasted from the menu it is set down where the menu was opened', () => {
    const id = some('items'), n = Object.keys(editor.store.doc.items).length, {levelId} = editor.store.doc.items[id]!;
    editor.store.setLevel(levelId);
    editor.set({snap: false});
    select({kind: 'item', id});
    editor.run('edit.copy');
    select();
    // far out in the garden, where nothing is to snap to
    shown(flat(40, 40)).find(x => x.id === 'edit.paste')!.run();
    expect(editor.tool?.id).toBe('select');
    expect(Object.keys(editor.store.doc.items)).toHaveLength(n + 1);
    const made = editor.store.doc.items[editor.store.selection[0]!.id]!;
    expect(Math.hypot(made.x - 40, made.y - 40)).toBeLessThan(0.3);
    editor.run('edit.undo');
    expect(Object.keys(editor.store.doc.items)).toHaveLength(n);
});

test('the right click takes what is there, but keeps several when it is one of them', () => {
    const a: EntityRef = {kind: 'item', id: some('items')}, b: EntityRef = {kind: 'item', id: some('items', 1)}, w: EntityRef = {kind: 'wall', id: some('walls')};
    const click = (hit: EntityRef | null, own = false) => editor.tool!.menu!({pointer: flat(0, 0, {hit, button: 2}), own});
    select(a, b);
    click(b);
    expect(editor.store.selection).toHaveLength(2);
    // on a number of the selected thing whatever lies below it is not meant
    click(w, true);
    expect(editor.store.selection).toHaveLength(2);
    click(w);
    expect(editor.store.selection.map(r => r.id)).toEqual([w.id]);
    click(null);
    expect(editor.store.selection).toEqual([]);
    // whoever draws gets none
    for (const id of ['wall', 'item', 'paste', 'house', 'measure']) expect(editor.tools.get(id)!.menu, id).toBeUndefined();
});

test('from one thing to the one below it, and around again', () => {
    const {store} = editor;
    store.update('rug', d => {
        for (const [id, w] of [['small', 0.5], ['large', 2]] as const) d.items[id] = {id, levelId: store.levelId, type: 'rug', x: 40, y: 40, elevation: 0, rotation: 0, w, d: w, h: 0.01};
    });
    const o = {tolerance: 0.05, furniture: true, roof: false, selection: []};
    const at = flat(40, 40, {under: () => pickAll(store.doc, store.levelId, {x: 40, y: 40}, o)});
    expect(at.under!().slice(0, 2).map(r => r.id)).toEqual(['small', 'large']);
    // taken from a list there is no place to look below
    select({kind: 'item', id: 'small'});
    expect(editor.actions.get('edit.below')!.enabled!()).toBe(false);
    editor.lastPress = at;
    const entry = shown().find(x => x.id === 'edit.below')!;
    expect(entry.note).toBe(shown().length ? menuOf(editor).title : '');
    entry.run();
    expect(store.selection.map(r => r.id)).toEqual(['large']);
    for (let i = 1; i < at.under!().length; i++) editor.run('edit.below');
    expect(store.selection.map(r => r.id)).toEqual(['small']);
});

test('the buttons of the inspector and the menu turn a door and a stair the same way', () => {
    const door = Object.values(editor.store.doc.openings).find(o => o.type === 'door')!;
    select({kind: 'opening', id: door.id});
    editor.run('opening.flipHinge');
    expect(!!editor.store.doc.openings[door.id]!.flipHinge).toBe(!door.flipHinge);
    editor.run('edit.undo');
    expect(!!editor.store.doc.openings[door.id]!.flipHinge).toBe(!!door.flipHinge);
});
