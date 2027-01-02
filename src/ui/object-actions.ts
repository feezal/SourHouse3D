// What can be done to the one thing that is selected. The inspector's buttons, the palette and the menus all run these.
import type {Action, Editor} from '../app/editor.ts';
import {sharesOf} from '../geom/planting.ts';
import {resolvePlanting} from '../model/commands/planting.ts';
import {itemType} from '../catalog/index.ts';
import {chargerOf, isPlugged} from '../catalog/charging.ts';
import {CANDLES} from '../catalog/types.ts';
import {openingSpecs} from '../geom/openings.ts';
import {foldStair, isFoldedOut, isFolding} from '../geom/folding-stair.ts';
import {flipStair, stairPreset} from '../geom/stairs.ts';
import {t} from '../i18n/index.ts';
import {isModelStair, modelStair, removeUnderlay, roofAsRamp, roofToRamp, turnSlope, usualLook} from '../model/commands/index.ts';
import {plug} from '../tools/charge.ts';
import {gardenStateActions} from './garden-states.ts';
import {terraceActions} from './terrace-actions.ts';
import {connectActions} from '../tools/connect.ts';
import {PHONE} from './base.ts';
import {convertStairs, openStairs} from './stair-models.ts';
import {lampsOf} from '../io/entities.ts';
import {asShutter} from '../model/coats.ts';
import {entityOf} from '../model/store.ts';
import type {EntityRef, HomeDoc, Id} from '../model/types.ts';

/** What comes next where the selected thing was taken: what lies below it, and from the lowest one the topmost again. */
export function beneath(editor: Editor): EntityRef | null {
    const {store, lastPress} = editor, one = store.selection.length === 1 ? store.selection[0]! : null;
    if (!one || !lastPress?.under || store.busy) return null;
    const seen = known.get(lastPress);
    let list = seen?.doc === store.doc && seen.levelId === store.levelId ? seen.list : null;
    if (!list) known.set(lastPress, {doc: store.doc, levelId: store.levelId, list: (list = lastPress.under())});
    const i = list.findIndex(r => r.id === one.id);
    return i < 0 || list.length < 2 ? null : list[(i + 1) % list.length]!;
}
/** the 3D view has to go through the whole house for it, and the inspector asks at every change */
const known = new WeakMap<object, {doc: HomeDoc; levelId: Id; list: EntityRef[]}>();

export function registerObjectActions(editor: Editor): void {
    const {store} = editor;
    const openings = () => store.selection.flatMap(r => (r.kind === 'opening' ? store.doc.openings[r.id] ?? [] : [])).filter(o => openingSpecs[o.type].flips && !o.locked);
    // glass blocks have no hinge
    const hinged = () => openings().filter(o => o.type !== 'window-blocks');
    const stair = () => {
        const s = store.selection.length === 1 && store.selection[0]!.kind === 'stair' ? store.doc.stairs[store.selection[0]!.id] : undefined;
        return s && !s.locked && stairPreset(s.preset)?.mirrors !== false ? s : undefined;
    };
    const models = () => store.selection.flatMap(r => (r.kind === 'item' && isModelStair(store.doc.items[r.id]) && typeof modelStair(store.doc, r.id) !== 'string' ? [r.id] : []));
    const picture = () => (store.selection.length === 1 && store.selection[0]!.kind === 'underlay' ? store.selection[0]!.id : null);
    const flip = (key: 'flipHinge' | 'flipSide'): Action => ({
        id: `opening.${key}`, label: `opening.${key}`, icon: key === 'flipSide' ? 'mirror-y' : 'mirror-x', group: 'object', enabled: () => (key === 'flipHinge' ? hinged() : openings()).length > 0,
        run: () => {
            const ids = (key === 'flipHinge' ? hinged() : openings()).map(o => o.id);
            store.update(t(`opening.${key}`), d => { for (const id of ids) d.openings[id]![key] = !d.openings[id]![key]; });
        },
    });
    const windows = () => store.selection.flatMap(r => (r.kind === 'opening' ? store.doc.openings[r.id] ?? [] : [])).filter(o => openingSpecs[o.type].shutter && !o.locked);
    const shut = (id: string, closed: 0 | 1): Action => {
        const which = () => windows().filter(o => o.shutter && (o.shutter.closed ?? 0) !== closed);
        return {
            id, label: id, words: 'shutter.words', icon: closed ? 'shutters-closed' : 'shutters', group: 'object', enabled: () => which().length > 0,
            run: () => {
                const ids = which().map(o => o.id);
                store.update(t(id), d => { for (const x of ids) d.openings[x]!.shutter!.closed = closed; });
            },
        };
    };
    const trees = () => store.selection.flatMap(r => (r.kind === 'item' && itemType(store.doc.items[r.id]?.type ?? '')?.params?.some(p => p.id === CANDLES) && !store.doc.items[r.id]!.locked ? [store.doc.items[r.id]!] : []));
    const candles = (id: string, count: number): Action => {
        const which = () => trees().filter(i => lampsOf(i).length > 0 !== count > 0);
        return {
            id, label: id, words: 'tree.candles.words', icon: 'candle', group: 'object', enabled: () => which().length > 0,
            run: () => {
                const ids = which().map(i => i.id);
                store.update(t(id), d => { for (const x of ids) d.items[x]!.params = {...d.items[x]!.params, [CANDLES]: count}; });
            },
        };
    };
    const screens = (on: boolean) => store.selection.flatMap(r => {
        const i = r.kind === 'item' ? store.doc.items[r.id] : undefined;
        return i && !i.locked && itemType(i.type)?.display && (i.light?.on ?? false) !== on ? [i.id] : [];
    });
    const turnTo = (id: string, on: boolean): Action => ({
        id, label: id, words: 'screen.words', icon: 'power', group: 'object', enabled: () => screens(on).length > 0,
        run: () => {
            const ids = screens(on);
            store.update(t(id), d => { for (const x of ids) d.items[x]!.light = {...d.items[x]!.light, on}; });
        },
    });
    const boxes = (on: boolean) => store.selection.flatMap(r => {
        const i = r.kind === 'item' ? store.doc.items[r.id] : undefined, c = i && !i.locked ? chargerOf(i) : null;
        return i && c?.points.some((_, k) => isPlugged(i, k) !== on) ? [i.id] : [];
    });
    const plugs = (id: string, on: boolean): Action => ({
        id, label: id, words: 'charger.words', icon: 'plug', group: 'object', enabled: () => boxes(on).length > 0, run: () => plug(editor, boxes(on), on),
    });
    const ramps = () => store.selection.flatMap(r => (r.kind === 'zone' && store.doc.zones[r.id]?.slope && !store.doc.zones[r.id]!.locked ? [r.id] : []));
    const turn = (id: string, by: 90 | 180): Action => ({
        id, label: id, words: 'ramp.words', icon: 'ramp', group: 'object', enabled: () => ramps().length > 0,
        run: () => {
            const ids = ramps();
            store.update(t(id), d => { for (const x of ids) turnSlope(d, x, by); });
        },
    });
    const drawnDrive = () => {
        const r = store.selection.length === 1 && store.selection[0]!.kind === 'roof' ? store.doc.roofs[store.selection[0]!.id] : undefined;
        return r && !r.locked && !store.busy ? roofAsRamp(store.doc, r.id) && r.id : null;
    };
    const ladders = (out?: boolean) => store.selection.flatMap(r => {
        const s = r.kind === 'stair' ? store.doc.stairs[r.id] : undefined;
        return s && isFolding(s) && !s.locked && (out === undefined || isFoldedOut(s) !== out) ? [s.id] : [];
    });
    const fold = (id: string, out: boolean): Action => ({
        id, label: id, words: 'stair.fold.words', icon: 'stair-folding', group: 'object', enabled: () => ladders(out).length > 0,
        run: () => {
            const ids = ladders(out);
            store.update(t(id), d => { for (const x of ids) foldStair(d.stairs[x]!, out); });
        },
    });
    const beds = () => store.selection.flatMap(r => { const z = r.kind === 'zone' ? store.doc.zones[r.id] : undefined; return z && !z.locked && sharesOf(z.planting).length ? [z.id] : []; });
    editor.registerAction(
        {
            id: 'planting.resolve', label: 'planting.resolve', words: 'planting.resolve.words', icon: 'tree', group: 'object', enabled: () => beds().length > 0,
            run: () => {
                const ids = beds();
                let made: Id[] = [];
                store.update(t('planting.resolve'), d => { made = ids.flatMap(id => resolvePlanting(d, id)); });
                editor.notify(t('planting.resolve.done', {n: made.length}));
            },
        },
        turnTo('screen.on', true), turnTo('screen.off', false),
        plugs('charger.plug', true), plugs('charger.unplug', false),
        ...connectActions(editor), ...terraceActions(editor), ...gardenStateActions(editor),
        turn('ramp.turn', 180), turn('ramp.across', 90),
        {
            id: 'ramp.fromRoof', label: 'ramp.fromRoof', words: 'ramp.fromRoof.words', icon: 'ramp', group: 'object', enabled: () => !!drawnDrive(),
            run: () => {
                const id = drawnDrive(), made = id ? roofAsRamp(store.doc, id) : null;
                if (!id || !made) return;
                let ids: Id[] = [];
                store.update(t('ramp.fromRoof'), d => { ids = roofToRamp(d, id); });
                // it may have changed the storey: a drive lies in the garden
                const level = store.doc.zones[ids[0] ?? '']?.levelId;
                if (level && level !== store.levelId) store.setLevel(level);
                store.select(ids.map(x => ({kind: 'zone', id: x})));
                editor.notify(made.soil.length ? t('ramp.fromRoof.done', {n: made.soil.length}) : t('ramp.fromRoof.plain'));
            },
        },
        flip('flipHinge'), flip('flipSide'),
        {
            id: 'shutter.hinged', label: 'shutter.hinged', words: 'shutter.words', icon: 'shutters', group: 'object', enabled: () => windows().some(o => o.shutter?.kind !== 'hinged'),
            run: () => {
                const ids = windows().filter(o => o.shutter?.kind !== 'hinged').map(o => o.id);
                store.update(t('shutter.hinged'), d => { for (const id of ids) d.openings[id]!.shutter = asShutter(d.openings[id]!.shutter, 'hinged'); });
            },
        },
        shut('shutter.close', 1), shut('shutter.open', 0),
        candles('tree.candles', 20), candles('tree.candles.off', 0),
        {
            id: 'stair.mirror', label: 'stair.mirror', icon: 'flip', group: 'object', enabled: () => stair() !== undefined,
            run: () => {
                const s = stair()!;
                store.update(t('stair.mirror'), d => void Object.assign(d.stairs[s.id]!, flipStair(s)));
            },
        },
        fold('stair.foldOut', true), fold('stair.foldUp', false),
        {
            id: 'stair.hang', label: 'stair.hang', words: 'stair.fold.words', icon: 'flip', group: 'object', enabled: () => ladders().length > 0,
            run: () => {
                const ids = ladders();
                store.update(t('stair.hang'), d => { for (const id of ids) Object.assign(d.stairs[id]!, flipStair(d.stairs[id]!)); });
            },
        },
        {
            id: 'stair.convert', label: 'stair.convert', words: 'stair.convert.words', icon: 'stair', group: 'object', enabled: () => models().length > 0,
            run: () => {
                const ids = models();
                // whose look several of them take is asked in the dialog; of one the panel says it
                if (ids.length > 1) openStairs(editor, ids);
                else if (ids.length) convertStairs(editor, [{item: ids[0]!, like: usualLook(store.doc)}]);
            },
        },
        {
            id: 'stair.convertAll', label: 'stair.convertAll', words: 'stair.convert.words', icon: 'stair', group: 'object',
            enabled: () => Object.values(store.doc.items).filter(i => isModelStair(i) && typeof modelStair(store.doc, i.id) !== 'string').length > 1, run: () => openStairs(editor),
        },
        // it is locked against slips of the hand; whoever asks for this makes none
        {id: 'underlay.delete', label: 'underlay.delete', icon: 'delete', group: 'object', enabled: () => picture() !== null, run: () => { const id = picture()!; store.update(t('underlay.delete'), d => removeUnderlay(d, id)); }},
        {
            id: 'edit.below', label: 'edit.below', words: 'edit.below.words', icon: 'below', group: 'edit', enabled: () => beneath(editor) !== null,
            run: () => {
                const next = beneath(editor);
                if (next && entityOf(store.doc, next)) store.select([next]);
            },
        },
        {
            id: 'view.enter', label: 'view.enter', words: 'view.enter.words', icon: 'enter', group: 'view', enabled: () => store.selection.length === 1 && store.selection[0]!.kind === 'room',
            run: () => {
                const {id} = store.selection[0]!;
                // on a phone its panel lies over the view one wants to have
                if (PHONE?.matches) store.select([]);
                editor.stepInto(id);
            },
        },
        {id: 'view.selection', label: 'view.selection', icon: 'zoom', group: 'view', enabled: () => store.selection.length > 0, run: () => editor.lookAt({to: 'selection'})},
    );
}
