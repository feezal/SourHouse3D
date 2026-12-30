// A wall box in hand: its plug goes into the nearest car with one click, and what keeps it from there is said and shown.
import type {Editor} from '../app/editor.ts';
import {itemName} from '../io/entities.ts';
import {chargerOf, isPlugged, plugsOf, setPlugged, type Plug} from '../catalog/charging.ts';
import {rotate, add} from '../geom/vec.ts';
import {fmtLength, t} from '../i18n/index.ts';
import type {HomeDoc, Id, Item} from '../model/types.ts';
import type {OverlayShape} from './types.ts';

/** How much is missing, never rounded to nothing. */
const missing = (p: Plug): string => fmtLength(Math.ceil((p.need - p.length) * 100 - 1e-6) / 100);
/** Why the cable of a point is not in a car, in a sentence; null: it is. */
export function troubleText(doc: HomeDoc, p: Plug | undefined): string | null {
    if (!p?.trouble) return null;
    const car = p.car ? doc.items[p.car] : undefined;
    return t(`plug.${p.trouble}`, {car: car ? itemName(car) : '', by: p.trouble === 'short' ? missing(p) : ''});
}

/** Plugs in, or takes out. That it does not reach is no reason to refuse: it is what one wants to know, and the car can still be moved. */
export function plug(editor: Editor, boxes: readonly Id[], on: boolean, only?: number): void {
    const {store} = editor;
    store.update(t(on ? 'charger.plug' : 'charger.unplug'), d => {
        for (const id of boxes) (chargerOf(store.doc.items[id])?.points ?? []).forEach((_, k) => { if (only === undefined || only === k) setPlugged(d.items[id]!, k, on); });
    });
    if (!on) return;
    const said = boxes.flatMap(id => (plugsOf(store.doc).get(id) ?? []).filter(p => only === undefined || p.point === only)).map(p => troubleText(store.doc, p)).find(x => x !== null);
    if (said) editor.notify(said);
}

/** The handles beside the box, one for each point: at its corners in metres, as a distance on the screen would change with the pointer in 3D. */
export function plugHandles(i: Item): OverlayShape[] {
    const c = chargerOf(i);
    if (!c) return [];
    return c.points.map((_, k): OverlayShape => ({
        type: 'handle', id: `plug:${k}`, shape: 'plug', style: 'accent', elevation: i.elevation + i.h,
        p: add(i, rotate({x: (c.points.length < 2 || k === 0 ? -1 : 1) * (i.w / 2 + 0.06), y: i.d / 2 + 0.02}, i.rotation)), title: t(isPlugged(i, k) ? 'charger.unplug' : 'charger.plug'),
    }));
}
/** The way of a cable that is too short, with what is missing at its end. */
export function cableShapes(doc: HomeDoc, i: Item | undefined, floor: number): OverlayShape[] {
    return !i ? [] : (plugsOf(doc).get(i.id) ?? []).flatMap((p): OverlayShape[] => {
        if (p.trouble !== 'short' || !p.line) return [];
        const end = p.line.at(-1)!;
        return [
            {type: 'line', points: p.line.map(q => ({x: q[0], y: q[2]})), heights: p.line.map(q => q[1] - floor), dash: true, width: 2, style: 'danger'},
            {type: 'label', p: {x: end[0], y: end[2]}, elevation: end[1] - floor, text: t('plug.missing', {by: missing(p)}), style: 'danger'},
        ];
    });
}
export {isPlugged};
