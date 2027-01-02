// Actions on the document that need no pointer: undo, delete, duplicate, levels…
import type {Action, Editor} from '../app/editor.ts';
import {t} from '../i18n/index.ts';
import type {PlanPointer} from '../tools/types.ts';
import {COLLECTION, levelOf} from './doc.ts';
import {
    ALIGN_EDGES, addLevel, align, besideStep, centreOf, copyEntities, distribute, duplicate, isOff, levelIdOf, mirror, pasteEntities, piecesOf, remove, removeLevel, setOff, sitsInAnother, switchable, turn, turnStair, type Clip,
} from './commands/index.ts';
import {LOCKS, isBuilt, nextLock, type Lock} from './lock.ts';
import {entityOf, type Store} from './store.ts';
import type {EntityBase, EntityKind, EntityRef, HomeDoc, Id, Pt} from './types.ts';
import './strings.ts';

/** What "everything" means: not the rooms (they follow the walls), not the picture to trace. */
const SELECTABLE: EntityKind[] = ['wall', 'opening', 'roof', 'dormer', 'roofWindow', 'stair', 'item', 'zone', 'barrier', 'line', 'spot', 'landline', 'dimension'];

export const LOCK_ICONS: Record<Lock, string> = {off: 'unlock', building: 'lock-house', all: 'lock'};

/** The user goes to another storey. What is selected on the old one is let go, or its handles would lie on a plan it is not in; roofs are seen from every storey. */
export function goToStorey(store: Store, id: Id): void {
    const stays = store.selection.filter(r => r.kind === 'roof' || r.kind === 'dormer' || r.kind === 'dormerWindow' || r.kind === 'roofWindow' || levelIdOf(store.doc, r) === id);
    if (stays.length !== store.selection.length) store.select(stays);
    store.setLevel(id);
}

export function registerModelActions(editor: Editor): void {
    const {store} = editor;
    let clip: Clip | null = null;
    let pasted = 0;
    /** storeys that have a copy already */
    const been = new Set<Id>();
    /** the last copy made here, and what it is a copy of */
    let row: {from: Id; to: Id} | null = null;
    const refs = () => store.selection;
    const some = () => refs().length > 0;
    /** A key is quickly pressed: what belongs to the locked building stays, and it is said why. */
    const free = (run: () => void) => () => {
        if (!refs().some(r => editor.held(r))) return run();
        editor.notify(t('lock.refused'), 'info', {label: t('lock.open'), run: () => editor.setLock('off')});
    };
    const entity = (r: EntityRef): EntityBase | undefined => entityOf(store.doc, r);
    /** a found room has no life of its own */
    const real = () => refs().filter(r => !(r.kind === 'room' && store.doc.rooms[r.id]?.auto));
    const movable = () => real().filter(r => !sitsInAnother(r.kind) && !entity(r)?.locked);

    const selectNew = (label: string, make: (d: HomeDoc) => EntityRef[]) => {
        let made: EntityRef[] = [];
        store.update(label, d => {
            made = make(d);
        });
        if (made.length) store.select(made);
        return made.length;
    };
    const copy = () => {
        if (real().length === 0) return;
        clip = copyEntities(store.doc, real());
        pasted = 0;
        been.clear();
    };
    const del = (label: string) => {
        const list = real();
        if (list.length === 0) return editor.notify(t('edit.room.auto'));
        let n = 0;
        store.update(label, d => {
            n = remove(d, list);
        });
        if (n === 0) editor.notify(t('edit.locked'));
    };
    const paste = (at?: PlanPointer) => {
        if (!clip) return;
        const c = clip, levelId = store.levelId, hanging = editor.tool?.id === 'paste' ? (editor.tool as {place?(more: boolean): void}) : null;
        // once more while one hangs on the pointer: that one stays here
        if (hanging) return hanging.place?.(true);
        const loose = editor.tools.has('paste') && c.entries.some(e => !sitsInAnother(e.kind));
        // a place was pointed at: there it is set down
        if (at && loose) {
            editor.setTool('paste', {clip: c, at});
            return (editor.tool as {place?(more: boolean): void} | null)?.place?.(false);
        }
        // to another storey it goes to the very same place first; here it hangs on the pointer. A door alone finds its place beside the other one.
        if ((levelId === c.levelId || been.has(levelId)) && loose) {
            return editor.setTool('paste', {clip: c, ...(editor.lastPointer ? {at: editor.lastPointer} : {})});
        }
        pasted++;
        been.add(levelId);
        selectNew(t('edit.paste'), d => {
            // on another storey it goes to the very same place, on this one a step aside
            const step = 0.5 * (levelId === c.levelId ? pasted : pasted - 1);
            return pasteEntities(d, c, levelId, {x: step, y: step});
        });
    };
    const flip = (axis: 'x' | 'y') => store.update(t(axis === 'x' ? 'edit.mirror' : 'edit.mirror.y'), d => mirror(d, movable(), axis));
    const spin = (sign: 1 | -1) => {
        const list = movable();
        // furniture turns by 45°, whatever is built by right angles
        const step = list.every(r => r.kind === 'item') ? 45 : 90;
        const one = list.length === 1 && list[0]!.kind === 'stair' ? list[0]!.id : null;
        store.update(t('edit.rotate'), d => one ? turnStair(d, one, sign * step) : turn(d, list, sign * step, centreOf(d, list)));
    };
    /** a window of a dormer is locked with its dormer */
    const keepable = () => real().filter(r => r.kind !== 'dormerWindow');
    const pieces = (least: number) => {
        const list = piecesOf(store.doc, refs());
        return list.length >= least && list.some(i => !i.locked);
    };
    const lock = () => {
        const list = keepable(), on = !list.every(r => entity(r)?.locked);
        store.update(t('edit.lock'), d => {
            for (const r of list) {
                const e = entityOf(d, r) as EntityBase | undefined;
                if (!e) continue;
                if (on) e.locked = true;
                else delete e.locked;
            }
        });
    };
    const able = () => switchable(store.doc, refs());
    const allOff = () => { const list = able(); return list.length > 0 && list.every(r => isOff(store.doc, r)); };
    /** One that is still there: all go. They stay selected: the same key brings them back, and in 3D nothing could be pointed at. */
    const onOff = () => {
        const list = able(), off = !allOff(), rest = refs().length - list.length;
        if (!list.length) return;
        let n = 0;
        store.update(t(off ? 'edit.hide' : 'edit.activate'), d => void (n = setOff(d, list, off)));
        const said = [off ? t(`edit.off.${n === 1 ? 'one' : 'many'}`, {n}) : '', rest ? t('edit.off.rest') : ''].filter(Boolean).join(' ');
        if (said) editor.notify(said);
    };
    const hidden = () => SELECTABLE.some(k => Object.values(store.doc[COLLECTION[k]]).some(e => (e as EntityBase).hidden));
    const storey = (where: 'above' | 'below') => {
        let id = '';
        store.update(t(`level.add.${where}`), d => {
            id = addLevel(d, where, {of: store.levelId});
        });
        goToStorey(store, id);
        editor.notify(t('level.added', {name: levelOf(store.doc, id)?.name ?? ''}), 'success');
    };
    const step = (by: 1 | -1) => {
        const next = store.doc.levels[store.doc.levels.findIndex(l => l.id === store.levelId) + by];
        if (next) goToStorey(store, next.id);
    };
    const canStep = (by: 1 | -1) => store.doc.levels[store.doc.levels.findIndex(l => l.id === store.levelId) + by] !== undefined;

    const edit = (id: string, icon: string, shortcut: string | undefined, enabled: () => boolean, run: Action['run'], more: Partial<Action> = {}): Action =>
        ({id, label: id, icon, ...(shortcut ? {shortcut} : {}), group: 'edit', enabled, run, ...more});
    editor.registerAction(
        edit('edit.undo', 'undo', 'Ctrl+Z', () => store.canUndo || store.busy, () => store.undo(), {changes: false}),
        edit('edit.redo', 'redo', 'Ctrl+Shift+Z|Ctrl+Y', () => store.canRedo, () => store.redo(), {changes: false}),
        edit('edit.cut', 'cut', 'Ctrl+X', () => real().length > 0, free(() => {
            copy();
            del(t('edit.cut'));
        })),
        edit('edit.copy', 'copy', 'Ctrl+C', () => real().length > 0, copy, {changes: false}),
        edit('edit.paste', 'paste', 'Ctrl+V', () => clip !== null, paste),
        edit('edit.duplicate', 'duplicate', 'Ctrl+D', () => real().length > 0, () => {
            const list = real(), {items} = store.doc, first = items[list[0]!.id], was = row && row.to === first?.id ? items[row.from] : undefined;
            // one after the other they make a row; a copy that was pushed somewhere says itself how the row goes on
            const like: Pt | undefined = first && was ? {x: first.x - was.x, y: first.y - was.y} : undefined;
            const step = besideStep(store.doc, list, like);
            if (first && !step && list.every(r => r.kind === 'item')) return editor.notify(t('edit.nospace'));
            const n = selectNew(t('edit.duplicate'), d => duplicate(d, list, step ?? undefined));
            if (n === 0) return editor.notify(t('edit.nospace'));
            row = first ? {from: first.id, to: store.selection[0]!.id} : null;
        }),
        edit('edit.delete', 'delete', 'Delete|Backspace', some, free(() => del(t('edit.delete')))),
        edit('edit.selectAll', 'select-all', 'Ctrl+A', () => true, () => {
            store.select(SELECTABLE.flatMap(kind =>
                Object.values(store.doc[COLLECTION[kind]] as unknown as Record<Id, EntityBase>)
                    .filter(e => !e.locked && (kind !== 'item' || editor.shows(store.doc.items[e.id]!)) && (kind !== 'line' || editor.showsLine(store.doc.lines[e.id]!)) && !(editor.locked && isBuilt(store.doc, {kind, id: e.id})) && (!e.hidden || isOff(store.doc, {kind, id: e.id})) && levelIdOf(store.doc, {kind, id: e.id}) === store.levelId)
                    .map(e => ({kind, id: e.id}))));
            // "everything" is this storey, not the house: said before somebody deletes it
            const said = SELECTABLE.flatMap(kind => {
                const n = store.selection.filter(r => r.kind === kind).length;
                return n ? [t(`edit.count.${kind}.${n === 1 ? 'one' : 'many'}`, {n})] : [];
            });
            if (said.length) editor.notify(t('edit.selected', {name: levelOf(store.doc, store.levelId)?.name ?? '', list: said.join(', ')}));
        }),
        edit('edit.mirror', 'mirror-x', 'Shift+H', () => movable().length > 0, free(() => flip('x')), {group: 'object'}),
        edit('edit.mirror.y', 'mirror-y', 'Shift+V', () => movable().length > 0, free(() => flip('y')), {group: 'object'}),
        edit('edit.rotate', 'rotate', 'R', () => movable().length > 0, free(() => spin(1)), {group: 'object'}),
        edit('edit.rotate.back', 'rotate-back', 'Shift+R', () => movable().length > 0, free(() => spin(-1)), {group: 'object'}),
        ...ALIGN_EDGES.map(e => edit(`edit.align.${e}`, `align-${e}`, undefined, () => pieces(2), () => store.update(t(`edit.align.${e}`), d => align(d, refs(), e)), {group: 'object'})),
        ...(['x', 'y'] as const).map(a => edit(`edit.distribute.${a}`, `distribute-${a}`, undefined, () => pieces(3),
            () => store.update(t(`edit.distribute.${a}`), d => distribute(d, refs(), a)), {group: 'object'})),
        edit('edit.lock', 'lock', 'Ctrl+L', () => keepable().length > 0, lock,
            {group: 'object', checked: () => some() && keepable().length > 0 && keepable().every(r => entity(r)?.locked)}),
        {
            id: 'edit.hide', words: 'edit.hide.words', shortcut: 'Ctrl+H', group: 'object', enabled: () => able().length > 0, checked: allOff, run: onOff,
            // it says what it will do
            get label() { return allOff() ? 'edit.activate' : 'edit.hide'; }, get icon() { return allOff() ? 'eye' : 'hide'; },
        },
        edit('edit.showAll', 'show', 'Ctrl+Shift+H', hidden, () => store.update(t('edit.showAll'), d => {
            for (const k of SELECTABLE) for (const e of Object.values(d[COLLECTION[k]] as unknown as Record<Id, EntityBase>)) if (e.hidden) delete e.hidden;
        }), {group: 'object', words: 'edit.hide.words'}),
        {
            id: 'building.lock', words: 'lock.words', shortcut: 'Ctrl+Shift+L', group: 'edit', changes: false, enabled: () => editor.lockable, checked: () => editor.locked,
            // it says what it will do
            get label() { return `lock.next.${nextLock(editor.lock)}`; }, get icon() { return LOCK_ICONS[nextLock(editor.lock)]; },
            run: () => editor.setLock(nextLock(editor.lock)),
        },
        // and straight to each step
        ...LOCKS.map((to): Action => ({
            id: `building.lock.${to}`, label: `lock.to.${to}`, words: 'lock.words', icon: LOCK_ICONS[to], group: 'edit', changes: false, enabled: () => editor.lockable, checked: () => editor.lock === to, run: () => editor.setLock(to),
        })),
        {id: 'level.up', label: 'level.up', icon: 'level-up', shortcut: 'PageUp', group: 'level', enabled: () => canStep(1), run: () => step(1)},
        {id: 'level.down', label: 'level.down', icon: 'level-down', shortcut: 'PageDown', group: 'level', enabled: () => canStep(-1), run: () => step(-1)},
        {id: 'level.add.above', label: 'level.add.above', icon: 'level-add', shortcut: 'Ctrl+PageUp', group: 'level', changes: true, run: () => storey('above')},
        {id: 'level.add.below', label: 'level.add.below', icon: 'level-add', shortcut: 'Ctrl+PageDown', group: 'level', changes: true, run: () => storey('below')},
        {
            id: 'level.delete', label: 'level.delete', icon: 'delete', group: 'level', changes: true, enabled: () => store.doc.levels.length > 1,
            run: () => {
                const name = levelOf(store.doc, store.levelId)?.name ?? '';
                store.update(t('level.delete'), d => void removeLevel(d, store.levelId));
                editor.notify(t('level.deleted', {name}), 'info', {label: t('edit.undo'), run: () => store.undo()});
            },
        },
    );
}
