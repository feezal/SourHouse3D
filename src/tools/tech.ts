// Taps, valves, pumps and sprinklers in hand: what opens or runs is switched with one click, and what a sprinkler wets is pulled at.
import type {Editor} from '../app/editor.ts';
import {inFlow} from '../catalog/fixed.ts';
import {portsOf} from '../catalog/tech.ts';
import {gatesOf, type Gate} from '../geom/flow.ts';
import {lawnOf, wetDir, wetOf} from '../geom/wet.ts';
import {add, dist, dot, r4, rotate, sub} from '../geom/vec.ts';
import {t, tx} from '../i18n/index.ts';
import {levelOf} from '../model/doc.ts';
import type {HomeDoc, Id, Item, Pt} from '../model/types.ts';
import {setSpray, sprayGrips, sprayPart, type SprayPart} from '../model/commands/index.ts';
import {atHeight} from './base.ts';
import {floorSeen, type Context, type Drag} from './drags.ts';
import type {OverlayShape, PlanPointer} from './types.ts';

/** What a click on its switch does, in words: "Öffnen", "Einschalten", of a valve box with the name of the outlet. */
export function gateWords(g: Gate): string {
    const word = t(g.runs ? (g.open ? 'gate.off' : 'gate.on') : g.open ? 'gate.shut' : 'gate.open');
    return g.port ? `${word}: ${tx(g.port.label)}` : word;
}
export function switchGate(editor: Editor, thing: Id, gate: string): void {
    const g = gatesOf(editor.store.doc, thing).find(x => x.id === gate);
    if (g) editor.store.update(gateWords(g), d => { const i = d.items[thing]!; i.params = {...i.params, [gate]: !g.open}; });
}

/** In the flow view a click on a thing switches it; of several valves the one that is nearest. True: something was switched. */
export function switchAt(editor: Editor, thing: Id, p: Pt): boolean {
    const {doc} = editor.store, {flow} = editor.settings, i = doc.items[thing], gates = i ? gatesOf(doc, thing) : [];
    if (flow === 'off' || !i || i.hidden || !gates.length || !inFlow(doc, flow).has(thing)) return false;
    const far = (g: Gate): number => { const q = g.port && portsOf(i).find(x => x.id === g.port!.id); return q ? dist(p, {x: q.at[0], y: q.at[2]}) : 0; };
    switchGate(editor, thing, gates.toSorted((a, b) => far(a) - far(b))[0]!.id);
    return true;
}

/** A small switch beside the thing; of a valve box one before each outlet. */
export function gateHandles(doc: HomeDoc, i: Item): OverlayShape[] {
    return gatesOf(doc, i.id).map((g, n): OverlayShape => {
        const port = g.port && portsOf(i).find(x => x.id === g.port!.id);
        // before the outlets, by turns nearer and farther: they stand closer together than fingers and pointers like
        const out = rotate({x: 0, y: 0.12 + (n % 2 ? 0.14 : 0)}, i.rotation);
        return {
            type: 'handle', id: `gate:${g.id}`, shape: 'gate', style: 'accent', on: g.open, title: gateWords(g),
            p: port ? add({x: port.at[0], y: port.at[2]}, out) : add(i, rotate({x: i.w / 2 + 0.06, y: i.d / 2 + 0.02}, i.rotation)), elevation: port ? Math.max(port.at[1], i.elevation + i.h) : i.elevation + i.h,
        };
    });
}

export function sprayHandles(doc: HomeDoc, i: Item): OverlayShape[] {
    const z = lawnOf(doc, i) + 0.03;
    return sprayGrips(doc, i.id).map((g, k): OverlayShape => ({
        type: 'handle', id: `spray:${k}`, p: g.p, shape: g.part === 'sector' ? 'move' : 'edge', angle: g.angle, style: 'accent', elevation: z, title: t(g.part === 'sector' ? 'drag.spray.sector' : 'drag.spray.reach'),
    }));
}
/** The edge of what it waters while it is in hand; the plan has it in its symbol. */
export function sprayShapes(doc: HomeDoc, i: Item): OverlayShape[] {
    const w = wetOf(doc, i.id);
    return w ? [{type: 'area', points: w.ring, style: 'accent', elevation: lawnOf(doc, i) + 0.02, view: '3d'}] : [];
}

const FIELDS: Record<SprayPart, {label: string; unit: 'm' | '°'}> = {
    reach: {label: 'measure.spray.reach', unit: 'm'}, sector: {label: 'measure.spray.sector', unit: '°'}, width: {label: 'measure.spray.width', unit: 'm'}, length: {label: 'measure.spray.length', unit: 'm'},
};
/** Pulls the edge in and out, or one end of the sector round. Decimetres and steps of five degrees; freely with Alt. */
export function dragSpray(ctx: Context, e: PlanPointer, id: Id, index: number): Drag | null {
    const i = ctx.doc.items[id], g = i && sprayGrips(ctx.doc, id)[index], w = i && wetOf(ctx.doc, id);
    if (!i || !g || !w) return null;
    const own = (levelOf(ctx.doc, i.levelId)?.elevation ?? 0) + lawnOf(ctx.doc, i), at = (q: PlanPointer): Pt => (q.view === '3d' ? atHeight(q, floorSeen(q, ctx.floor) + own - ctx.floor) : q.p);
    const start = at(e), from = sprayPart(i, g.part), side = sub(g.p, w.at), long = Math.hypot(side.x, side.y) || 1, round = (v: number, step: number): number => r4(Math.round(v / step) * step);
    let value = from, turned = i.rotation, typed = false;
    const end = 'reach' in w.spray ? w.spray[g.end ?? 'to'] : 0;
    return {
        label: t(g.part === 'sector' ? 'drag.spray.sector' : 'drag.spray.reach'),
        move(q) {
            if (typed) return;
            const p = at(q), by = sub(p, start), free = q.alt || q.ctrl;
            if (g.part !== 'sector') {
                // the width goes out on both sides at once: the sprinkler stays in the middle
                const out = g.part === 'width' ? rotate({x: Math.sign(dot(side, rotate({x: 1, y: 0}, i.rotation))) * 2, y: 0}, i.rotation) : {x: side.x / long, y: side.y / long};
                value = round(from + dot(by, out), free ? 0.01 : 0.1);
                return;
            }
            // as the sprinkler counts: clockwise from its front
            const a = angleFrom(i, w.at, p), step = free ? 1 : 5;
            let d = ((a - end) % 360 + 540) % 360 - 180;
            if (g.end === 'from') {
                d = round(Math.max(-(360 - from), Math.min(from - 40, d)), step);
                value = from - d;
                turned = ((i.rotation + (i.mirrored ? -d : d)) % 360 + 360) % 360;
            } else {
                // over the seam of the circle it stays at the side it came from
                const goal = ((a % 360) + 360) % 360;
                if (from > 300 && goal < 60) d = 360 - from;
                value = round(from + d, step);
            }
        },
        recipe(d) {
            const x = d.items[id]!;
            if (g.end === 'from') x.rotation = r4(turned);
            setSpray(x, g.part, value);
        },
        fields: () => [{id: g.part, label: t(FIELDS[g.part].label), value: typed ? value : sprayPart({...i, params: {...i.params, [g.part]: value}}, g.part), unit: FIELDS[g.part].unit, ...(typed ? {fixed: true} : {})}],
        set(_, v) { typed = true; value = v; },
    };
}
function angleFrom(i: Item, c: Pt, p: Pt): number {
    const v = sub(p, c), f = wetDir(i, 0), s = wetDir(i, 90);
    return (Math.atan2(dot(v, s), dot(v, f)) * 180) / Math.PI;
}
