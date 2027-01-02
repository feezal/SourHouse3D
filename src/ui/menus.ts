// The menus on right click: which commands belong to which thing, the most used first, what deletes last. They only double:
// an entry is the name of a command that has a visible way of its own (commands.ts); test/menus.test.ts holds that.
import type {Editor} from '../app/editor.ts';
import {t, tx} from '../i18n/index.ts';
import {sizesFor} from '../catalog/index.ts';
import type {ItemType} from '../catalog/types.ts';
import type {EntityRef, HomeDoc, RefKind} from '../model/types.ts';
import type {PlanPointer} from '../tools/types.ts';
import {commands} from './commands.ts';
import {ICONS} from './icons.ts';
import {beneath} from './object-actions.ts';
import {placeItem} from './start.ts';
import {titleOf} from './titles.ts';

export interface MenuEntry {
    id: string;
    label: string;
    icon?: string;
    shortcut?: string | undefined;
    disabled?: boolean;
    /** a switch, and whether it is on */
    checked?: boolean | undefined;
    danger?: boolean;
    /** in weak letters behind the label */
    note?: string;
    run(): void;
}
export interface MenuGroup { head?: string; /** pictures side by side */ row?: boolean; entries: MenuEntry[] }
export interface Menu { title: string; groups: MenuGroup[] }

/** a command, and what it is called here when its own name says too little or too much */
type Line = string | readonly [id: string, label: string];
interface Block { head?: string; row?: boolean; lines: readonly Line[] }
const lines = (...all: Line[]): Block => ({lines: all});

const LOOK = lines('edit.below', 'view.selection');
const KEEP = lines('edit.lock', 'edit.hide');
const DELETE = lines('edit.delete');

export type MenuKey = RefKind | 'drawnRoom' | 'terrace' | 'many' | 'empty' | 'storey';
export const MENUS: Record<MenuKey, readonly Block[]> = {
    item: [lines('stair.convert', 'stair.convertAll', 'tree.candles', 'screen.on', 'screen.off', 'charger.plug', 'charger.unplug'), lines('edit.duplicate', 'edit.rotate', 'edit.mirror', 'edit.replace'), lines('edit.cut', 'edit.copy', 'edit.rename'), LOOK, KEEP, DELETE],
    wall: [{head: 'ui.menu.add', lines: [['tool.opening', 'ui.tool.opening.short']]}, lines('kind.split', 'view.materials'), lines('edit.duplicate', 'edit.copy', 'edit.rename'), LOOK, KEEP, DELETE],
    opening: [lines('opening.flipHinge', 'opening.flipSide', 'shutter.close', 'shutter.open'), lines('edit.duplicate', 'edit.copy', 'edit.rename'), LOOK, KEEP, DELETE],
    // a found room is the floor one points at: what one wants on the empty floor is here too
    room: [lines('edit.rename', 'view.materials'), lines('edit.paste', ['view.catalog', 'ui.menu.furniture'], 'view.enter'), LOOK, lines('edit.selectAll')],
    terrace: [lines('terrace.whole', 'terrace.restore'), lines('edit.rename', 'view.materials'), lines('edit.paste', ['view.catalog', 'ui.menu.furniture'], 'view.enter'), LOOK, KEEP, DELETE],
    drawnRoom: [lines('edit.rename', 'view.materials'), lines('edit.paste', ['view.catalog', 'ui.menu.furniture'], 'view.enter'), lines('edit.duplicate', 'edit.copy'), LOOK, KEEP, DELETE],
    roof: [lines('ramp.fromRoof', 'terrace.make', 'terrace.restore'), {head: 'ui.menu.add', lines: ['kind.dormer', 'kind.roofwindow']}, lines('view.materials', 'edit.rename'), lines('edit.below', 'view.selection', ['view.roof', 'ui.level.roof']), KEEP, DELETE],
    dormer: [lines('dormer.door', 'dormer.raise'), lines('edit.duplicate', 'edit.copy', 'edit.rename'), LOOK, KEEP, DELETE],
    // it has no name, and is locked with its dormer
    dormerWindow: [lines('dormer.raise'), lines('edit.duplicate', 'edit.copy'), LOOK, DELETE],
    roofWindow: [lines('edit.duplicate', 'edit.copy', 'edit.rename'), LOOK, KEEP, DELETE],
    stair: [lines('stair.foldOut', 'stair.foldUp', 'stair.hang'), lines('edit.duplicate', 'edit.rotate', 'stair.mirror'), lines('edit.cut', 'edit.copy', 'edit.rename'), LOOK, KEEP, DELETE],
    zone: [lines('ramp.turn', 'planting.resolve'), lines('edit.duplicate', 'edit.copy', 'edit.rename'), lines('edit.paste', ['view.catalog', 'ui.menu.furniture'], 'view.walk'), LOOK, KEEP, DELETE],
    barrier: [lines('edit.duplicate', 'edit.copy', 'edit.rename'), LOOK, KEEP, DELETE],
    line: [lines('edit.duplicate', 'edit.copy', 'edit.rename'), LOOK, KEEP, DELETE],
    spot: [lines('edit.rename'), LOOK, KEEP, DELETE],
    landline: [lines('edit.rename'), LOOK, KEEP, DELETE],
    dimension: [LOOK, DELETE],
    underlay: [lines('underlay.scale', 'underlay.straighten', 'underlay.place'), lines('edit.rename', 'edit.lock', 'view.selection'), lines('underlay.delete')],
    many: [
        {head: 'ui.menu.align', row: true, lines: ['edit.align.left', 'edit.align.center', 'edit.align.right', 'edit.align.top', 'edit.align.middle', 'edit.align.bottom', 'edit.distribute.x', 'edit.distribute.y']},
        lines('edit.duplicate', 'edit.rotate', 'edit.mirror', 'edit.replace'), lines('edit.cut', 'edit.copy'), lines('view.selection'), KEEP, DELETE,
    ],
    empty: [
        lines('edit.paste'),
        {head: 'ui.menu.add', lines: ['tool.wall', 'tool.room', ['tool.opening', 'ui.tool.opening.short'], ['view.catalog', 'ui.catalog'], 'tool.zone']},
        lines(['view.fit', 'ui.menu.fit'], 'view.whole', 'view.walk'), lines('edit.selectAll', 'edit.showAll', 'building.lock'),
    ],
    storey: [lines('level.rename'), lines('level.add.above', 'level.add.below'), lines('view.whole', ['view.levels.exploded', 'ui.level.fan']), lines('level.delete')],
};
/** shown grey when there is nothing to do for them; the others are left out */
const STAYS = new Set(['edit.paste', 'level.delete']);
/** switches whose name already says which way they go */
const SAYS = new Set(['edit.hide', 'building.lock']);
/** panels one opens to add something */
const ADDS = new Set(['view.catalog', 'view.materials']);
const DANGER = new Set(['edit.delete', 'underlay.delete', 'level.delete']);

/** Mirroring and turning are for things that stand freely; a wall or a door among them and they would not all follow. */
export const turnable = (sel: readonly EntityRef[]): boolean => sel.every(r => r.kind === 'item' || r.kind === 'stair' || r.kind === 'zone' || r.kind === 'barrier' || r.kind === 'line');

export function menuKey(doc: HomeDoc, sel: readonly EntityRef[]): MenuKey {
    const one = sel[0];
    return !one ? 'empty' : sel.length > 1 ? 'many' : one.kind === 'room' && doc.rooms[one.id]?.terrace ? 'terrace' : one.kind === 'room' && !doc.rooms[one.id]?.auto ? 'drawnRoom' : one.kind;
}

/** The menu of what is selected, of the empty ground when nothing is, or of the current storey. `at`: the place it was asked for with the pointer. */
export function menuOf(editor: Editor, at?: PlanPointer, key?: 'storey'): Menu {
    const {store} = editor, sel = store.selection, all = new Map(commands(editor).map(c => [c.id, c])), what = key ?? menuKey(store.doc, sel);
    const groups = MENUS[what].map(({head, row, lines: list}): MenuGroup => ({
        ...(head ? {head: t(head)} : {}), ...(row ? {row} : {}),
        entries: list.flatMap((line): MenuEntry[] => {
            const [id, label] = typeof line === 'string' ? [line, null] : line, c = all.get(id);
            // where everything is locked only what looks is left, and the way out
            if (!c || (editor.lock === 'all' && (c.changes || ADDS.has(id))) || (what === 'many' && /^edit\.(rotate|mirror)/.test(id) && !turnable(sel))) return [];
            const on = c.enabled();
            if (!on && !STAYS.has(id)) return [];
            const next = id === 'edit.below' ? beneath(editor) : null;
            return [{
                id, label: label ? t(label) : c.label, disabled: !on, shortcut: c.shortcut, checked: SAYS.has(id) || c.show ? undefined : c.checked?.(), danger: DANGER.has(id),
                ...(c.icon in ICONS ? {icon: c.icon} : {}), ...(next ? {note: titleOf(store.doc, next).name} : {}), run: c.show ?? (() => c.run(at)),
            }];
        }),
    }));
    const title = what === 'storey' ? store.doc.levels.find(l => l.id === store.levelId)?.name ?? '' : what === 'many' ? t('ui.insp.many', {n: sel.length}) : what === 'empty' ? '' : titleOf(store.doc, sel[0]!).name;
    return {title, groups: groups.filter(g => g.entries.length > 0)};
}

/** More ready-made sizes than this are chosen in the inspector: a shelf comes in 34. */
const SIZES = 8;
/** A piece in the catalogue: what a click on its tile does, and on the sizes below it. */
export function menuOfPiece(editor: Editor, x: ItemType): Menu {
    const all = sizesFor(x), sizes = all.length <= SIZES ? all : [];
    return {
        title: tx(x.name),
        groups: [
            {entries: [{id: 'place', label: t('ui.menu.place'), icon: 'item', run: () => placeItem(editor, x.id)}]},
            ...(sizes.length ? [{head: t(x.kinds ? 'ui.insp.kinds' : 'ui.insp.sizes'), entries: sizes.map(s => ({id: `size.${tx(s.label)}`, label: tx(s.label), run: () => placeItem(editor, x.id, {size: s.size, ...(s.params ? {params: s.params} : {})})}))}] : []),
        ],
    };
}
