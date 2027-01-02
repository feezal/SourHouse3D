// What lies level in a slope, in the hand: pulled up and down with its banks, and the foot of a bank pulled out to make it flatter.
import {groundAt, type PadFacts} from '../geom/terrain.ts';
import type {Bank} from '../geom/earthworks.ts';
import {add, centroid, dist, dot, mul, norm, r4, sub} from '../geom/vec.ts';
import {t} from '../i18n/index.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import {notes, say} from './base.ts';
import {seatOf, zeroOf} from './commands.ts';
import type {Context, Drag} from './drags.ts';
import {riseOf} from './shape.ts';
import {snapValue, type Mark, type Word} from './snap.ts';
import type {OverlayShape, PlanPointer} from './types.ts';

export type PadRef = {kind: 'zone' | 'landline'; id: Id};
const padOf = (doc: HomeDoc, id: Id): PadFacts | undefined => groundAt(doc)?.pads.get(id);
/** the bank one sees best */
const longest = (f: PadFacts): Bank | null => f.banks.flat().reduce<Bank | null>((b, x) => (b && dist(b.edge, b.foot) >= dist(x.edge, x.foot) ? b : x), null);

export function padHandles(doc: HomeDoc, ref: PadRef, floor: number): OverlayShape[] {
    const f = padOf(doc, ref.id), b = f && longest(f), out: OverlayShape[] = [];
    if (!f) return out;
    if (ref.kind === 'zone') {
        const z = doc.zones[ref.id]!, p = centroid(z.polygon), top = doc.site.groundElevation + (z.height + (z.slope?.high ?? z.height)) / 2;
        out.push({type: 'handle', id: 'pad', p, shape: 'height', style: 'accent', view: '3d', elevation: top - floor, title: t('drag.pad')});
    }
    if (b && dist(b.edge, b.foot) > 0.15) {
        const foot = f.pad.lo(b.edge) - Math.max(0, b.fall) - floor;
        out.push({type: 'line', points: [b.edge, b.foot], dash: true, style: 'guide'}, {type: 'handle', id: 'bank', p: b.foot, shape: 'move', style: 'accent', title: t('drag.bank'), ...(b.fall > 0 ? {elevation: foot} : {})});
    }
    return out;
}

/** A level area goes up and down. */
export function dragPad(ctx: Context, start: PlanPointer, id: Id): Drag | null {
    const {doc} = ctx, z = doc.zones[id];
    if (!z) return null;
    const c = centroid(z.polygon), flat = doc.site.groundElevation, zero = zeroOf(doc), rise = riseOf(start, c), under = seatOf(doc, z.polygon) - flat;
    const marks: Mark[] = [{at: under + 0.02, word: 'ground', rank: 0}, {at: zero - flat, word: 'storey', rank: 1},
        ...doc.levels.filter(l => l.elevation < zero).map((l): Mark => ({at: l.elevation - flat, word: 'storey', rank: 1})),
        ...Object.values(doc.zones).filter(x => x.id !== id && x.levelId === z.levelId && padOf(doc, x.id)).map((x): Mark => ({at: x.height, word: 'sameHeight', rank: 1}))];
    let h = z.height, held: string | null = null, word: Word | null = null;
    return {
        label: t('drag.pad'),
        move(e) { const s = snapValue(z.height + rise(e), marks, {...ctx.options(e), held}); h = s.v; word = s.word; held = s.key; },
        recipe(d) { const x = d.zones[id]!; if (x.slope) x.slope.high = r4(x.slope.high + h - x.height); x.height = r4(h); },
        fields: () => [{id: 'zero', label: t('tool.terrain.zero'), value: flat + h - zero, unit: 'm'}, {id: 'house', label: t('tool.terrain.house'), value: h, unit: 'm'}],
        set(f, v) { h = r4(f === 'zero' ? v + zero - flat : v); word = null; },
        note: () => notes(say(word)),
    };
}

/** The foot of a bank: as far out as it is pulled, the bank gets so much flatter. */
export function dragBank(ctx: Context, ref: PadRef): Drag | null {
    const {doc} = ctx, g = groundAt(doc), f = padOf(doc, ref.id), b = f && longest(f);
    if (!g || !f || !b) return null;
    const out = norm(sub(b.foot, b.edge));
    let n = f.pad.n;
    return {
        label: t('drag.bank'),
        move(e) {
            const d = Math.max(0.05, dot(sub(e.p, b.edge), out)), h = g.before(add(b.edge, mul(out, d))), by = Math.abs(h - (b.fall > 0 ? f.pad.lo(b.edge) : f.pad.hi(b.edge)));
            n = Math.min(20, Math.max(0.2, Math.round((d / Math.max(0.01, by)) * 10) / 10));
        },
        recipe(d) { (ref.kind === 'zone' ? d.zones[ref.id]! : d.landlines[ref.id]!).bank = n; },
        fields: () => [{id: 'bank', label: t('hud.bank'), value: n, unit: ''}],
        set(_id, v) { n = r4(Math.min(20, Math.max(0.2, v))); },
        guides: () => [{type: 'line', points: [b.edge, b.foot], dash: true, style: 'guide'}],
    };
}
