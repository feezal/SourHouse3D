// The dimensions of the drawing: those the user put there, and the chains around the house an architect draws —
// openings and piers next to the wall, the corners behind them, the whole length outside.
import {add, dist, dot, leftOf, mul, norm, pointInPolygon, rotate, sub, type Bounds} from '../geom/vec.ts';
import {openingPlace} from '../geom/openings.ts';
import {groundRoofs} from '../geom/ground-roofs.ts';
import {lightShafts, SHAFT} from '../geom/shafts.ts';
import {language} from '../i18n/index.ts';
import {onLevel} from '../model/doc.ts';
import {dimensionWalls, setDimensionLength, setSpan, spanEnds, spanRefs, type End, type Span} from '../model/commands/index.ts';
import type {Dimension, EntityRef, HomeDoc, Id, Pt} from '../model/types.ts';
import {outlinesOf} from './geometry.ts';

export interface PlanDimension {
    key: string;
    a: Pt;
    b: Pt;
    /** towards which side its number and the next row lie, and which row (0 = the line is where a and b are) */
    out: Pt;
    row: number;
    /** metres the rows keep clear of the walls: the overhang of a roof that is drawn, or a light shaft */
    clear?: number;
    text: string;
    /** a chain's piece: what a new number changes */
    span?: Span;
}

/** A number that can be clicked and typed. */
export interface PlanMeasure {
    value: number;
    /** the ends that can move, the usual one first */
    ends: End[];
    /** what stands at an end */
    refs(end: End): EntityRef[];
    set(draft: HomeDoc, value: number, end: End): void;
}
export function measureOf(doc: HomeDoc, x: PlanDimension): PlanMeasure | null {
    const {span} = x;
    if (span) {
        const ends = spanEnds(doc, span);
        return ends.length ? {value: span.b - span.a, ends, refs: e => spanRefs(doc, span, e), set: (d, v, e) => void setSpan(d, span, v, e)} : null;
    }
    if (x.row) return null;
    const id = x.key.slice('dimension:'.length), at = dimensionWalls(doc, id);
    return at ? {value: dist(x.a, x.b), ends: ['b', 'a'], refs: e => [{kind: 'wall', id: at[e]}], set: (d, v, e) => void setDimensionLength(d, id, v, e)} : null;
}

/**
 * `plain`: the millimetres written out. 3.015 → 3,01⁵ — the raised five is the builder's half centimetre; any other digit up there would read as a footnote: 3,018.
 * What is not a whole number of millimetres says so: 1.4325 → ≈1,433. The number that is typed at shows it exactly.
 */
export function fmtMeasure(m: number, plain = false): string {
    // half a millimetre is the same number wherever it comes from
    const mm = Math.round(m * 1000 + 1e-3), half = !plain && mm % 10 === 5;
    // the document keeps 0.1 mm: less than half of that is only arithmetic
    const about = Math.abs(m * 1000 - mm) > 0.05 ? '≈' : '';
    return `${about}${((half ? mm - 5 : mm) / 1000).toLocaleString(language(), {minimumFractionDigits: 2, maximumFractionDigits: 3, useGrouping: false})}${half ? '⁵' : ''}`;
}

/** Is it a whole number of half centimetres? */
const halves = (m: number): boolean => Math.round(m * 1000 + 1e-3) % 5 === 0;

export function dimensionLine(x: Dimension): PlanDimension {
    const k = leftOf(norm(sub(x.b, x.a))), o = mul(k, x.offset);
    return {key: `dimension:${x.id}`, a: add(x.a, o), b: add(x.b, o), out: x.offset < 0 ? mul(k, -1) : k, row: 0, text: fmtMeasure(dist(x.a, x.b))};
}

/** The chains as they stand in the drawing: clear of the overhang of a roof that is drawn, and of light shafts. */
export function drawnChains(doc: HomeDoc, levelId: Id, roof: boolean): PlanDimension[] {
    const ground = groundRoofs(doc), roofs = roof ? onLevel(doc.roofs, levelId).filter(r => !r.hidden && !ground.has(r.id)) : [];
    const clear = Math.max(lightShafts(doc).some(s => s.levelId === levelId) ? SHAFT.depth : 0, ...roofs.map(r => Math.max(r.overhang, r.overhangGable)));
    return clear ? chains(doc, levelId).map(x => ({...x, clear})) : chains(doc, levelId);
}

const cache = new WeakMap<object, Map<string, {openings: object; rooms: object; out: PlanDimension[]}>>();

export function chains(doc: HomeDoc, levelId: Id): PlanDimension[] {
    let known = cache.get(doc.walls);
    if (!known) cache.set(doc.walls, (known = new Map()));
    const k = known.get(`${levelId}${language()}`);
    if (k && k.openings === doc.openings && k.rooms === doc.rooms) return k.out;
    const out = buildChains(doc, levelId);
    known.set(`${levelId}${language()}`, {openings: doc.openings, rooms: doc.rooms, out});
    return out;
}

function buildChains(doc: HomeDoc, levelId: Id): PlanDimension[] {
    const walls = [...outlinesOf(doc, levelId).values()], rooms = onLevel(doc.rooms, levelId).filter(r => r.auto);
    if (walls.length < 3 || !rooms.length) return [];
    const inRoom = (p: Pt): boolean => rooms.some(r => pointInPolygon(p, r.polygon));
    // the faces that look outside, each with the direction it looks to
    const faces: {a: Pt; b: Pt; n: Pt; wall: Id; curved?: true; /** the outermost point of a curve that bulges outwards */ top?: Pt}[] = [];
    for (const w of walls) {
        if (w.length < 0.05) continue;
        if (w.axis.length !== 2) {
            const chord = leftOf(norm(sub(w.wall.b, w.wall.a))), i = Math.floor(w.axis.length / 2), p = w.axis[i]!;
            const k = mul(leftOf(norm(sub(w.axis[i + 1] ?? p, w.axis[i - 1]!))), w.wall.thickness / 2 + 0.06);
            const l = !inRoom(add(p, k)), r = !inRoom(sub(p, k));
            if (l === r) continue;
            const f = l ? w.left : w.right, out = mul(chord, l ? 1 : -1);
            const bulge = (w.wall.sagitta ?? 0) * (l ? 1 : -1);
            faces.push({
                a: f[0]!, b: f.at(-1)!, n: out, wall: w.wall.id, curved: true,
                ...(bulge > 0 ? {top: add(mul(add(w.wall.a, w.wall.b), 0.5), mul(out, bulge + w.wall.thickness / 2))} : {}),
            });
            continue;
        }
        const n = leftOf(norm(sub(w.wall.b, w.wall.a))), mid = mul(add(w.wall.a, w.wall.b), 0.5), step = w.wall.thickness / 2 + 0.06;
        const quarter = sub(w.wall.b, w.wall.a);
        const outside = (s: number): boolean => [-0.3, 0, 0.3].every(k => !inRoom(add(add(mid, mul(quarter, k)), mul(n, s * step))));
        const left = outside(1), right = outside(-1);
        if (left === right) continue;
        const f = left ? w.left : w.right;
        faces.push({a: f[0]!, b: f.at(-1)!, n: mul(n, left ? 1 : -1), wall: w.wall.id});
    }
    if (faces.length < 3) return [];
    // a house that stands askew is measured along its own walls
    const longest = faces.filter((f, _, all) => !f.curved || all.every(x => x.curved)).reduce((p, q) => (dist(q.a, q.b) > dist(p.a, p.b) + 1e-6 ? q : p));
    let tilt = (Math.atan2(longest.b.y - longest.a.y, longest.b.x - longest.a.x) * 180) / Math.PI;
    tilt -= Math.round(tilt / 90) * 90;
    const turned = faces.map(f => ({...f, a: rotate(f.a, -tilt), b: rotate(f.b, -tilt), n: rotate(f.n, -tilt), ...(f.top ? {top: rotate(f.top, -tilt)} : {})}));
    const box: Bounds = {minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity};
    for (const p of [...walls.flatMap(w => w.polygon), ...faces.flatMap(f => f.top ?? [])]) {
        const q = rotate(p, -tilt);
        box.minX = Math.min(box.minX, q.x); box.maxX = Math.max(box.maxX, q.x); box.minY = Math.min(box.minY, q.y); box.maxY = Math.max(box.maxY, q.y);
    }

    const out: PlanDimension[] = [];
    const said = new Set<string>();
    const sides = [{id: 'n', n: {x: 0, y: -1}}, {id: 'w', n: {x: -1, y: 0}}, {id: 's', n: {x: 0, y: 1}}, {id: 'e', n: {x: 1, y: 0}}];
    for (const side of sides) {
        const u = {x: Math.abs(side.n.y), y: Math.abs(side.n.x)};
        const v = side.n.x > 0 ? box.maxX : side.n.x < 0 ? box.minX : side.n.y > 0 ? box.maxY : box.minY;
        const at = (s: number): Pt => rotate(u.x ? {x: s, y: v} : {x: v, y: s}, tilt);
        const mine = turned.filter(f => dot(f.n, side.n) > 0.98);
        if (!mine.length) continue;
        // How far a bay stands out: from where a straight wall would have its face, which is also where its neighbours end. (Their
        // faces run a little into the curve; nobody would measure that.)
        const bows: {s: number | null; to: number; ends: number[]; id: Id}[] = [];
        for (const f of turned) if (f.curved && Math.abs(dot(f.n, u)) > 0.98) {
            const w = doc.walls[f.wall]!;
            bows.push({s: f.top ? dot(f.top, u) : null, to: dot(add(rotate(w.a, -tilt), mul(f.n, w.thickness / 2)), u), ends: [dot(f.a, u), dot(f.b, u)], id: f.wall});
        }
        const corner = (c: number): number => bows.find(q => q.ends.some(e => Math.abs(e - c) < 1e-6))?.to ?? c;
        const corners: number[] = [], all: number[] = [], jambs: {s: number; id: Id | null}[] = [];
        for (const f of mine) {
            // where the wall goes on in the same line there is no corner to be seen, only two walls in the document
            const goesOn = (p: Pt): boolean => mine.some(g => g !== f && !g.curved && !f.curved && [g.a, g.b].some(q => dist(p, q) < 0.002));
            corners.push(...[f.a, f.b].filter(p => !goesOn(p)).map(p => corner(dot(p, u))));
            for (const x of Object.values(doc.openings)) if (x.wallId === f.wall && !x.hidden) {
                const pl = openingPlace(x, doc.walls[f.wall]!);
                for (const k of [-1, 1]) {
                    const s = dot(rotate(pl.at((k * pl.width) / 2, 0), -tilt), u);
                    all.push(s);
                    // from the front an opening in a curved wall looks narrower than it is: not a number to type
                    jambs.push({s, id: f.curved ? null : x.id});
                }
            }
        }
        // it is said on the side it is nearer to
        const middle = u.x ? (box.minY + box.maxY) / 2 : (box.minX + box.maxX) / 2;
        for (const q of bows) if (q.s !== null) {
            const w = doc.walls[q.id]!, p = rotate(mul(add(w.a, w.b), 0.5), -tilt);
            if ((u.x ? p.y : p.x) > middle === side.n.x + side.n.y > 0) corners.push(q.s, q.to);
        }
        const whole = u.x ? [box.minX, box.maxX] : [box.minY, box.maxY];
        const tidy = (list: number[]): number[] => list.toSorted((a, b) => a - b).filter((s, i, a) => i === 0 || s - a[i - 1]! > 0.004);
        const rows = [tidy([...whole, ...corners, ...all]), tidy([...whole, ...corners]), whole];
        const near = (p: number, q: number): boolean => Math.abs(p - q) < 0.0045;
        const edge = [...whole, ...corners], dir = rotate(u, tilt);
        const spanOf = (a: number, b: number): {span?: Span} => {
            const at = (s: number) => (edge.some(c => near(c, s)) ? [] : jambs.filter(q => near(q.s, s)).map(q => q.id));
            const ja = at(a), jb = at(b), known = (id: Id | null): id is Id => id !== null;
            if (!ja.every(known) || !jb.every(known)) return {};
            const bow = bows.find(q => q.s !== null && ((near(q.s, a) && near(q.to, b)) || (near(q.s, b) && near(q.to, a))));
            return {span: {levelId, dir, a, b, jambs: {a: ja, b: jb}, ...(bow ? {bow: {wall: bow.id, end: near(bow.s!, a) ? 'a' as const : 'b' as const}} : {})}};
        };
        let row = 1, before: number[] = [];
        rows.forEach((list, i) => {
            // a row that says the same as the next one is left out
            if (i < 2 && list.length === rows[i + 1]!.length) return;
            // nor is anything written on both sides of the house
            const words = `${u.x}:${list.map(x => x.toFixed(3)).join()}`;
            if (said.has(words)) return;
            said.add(words);
            // nor twice in a row: a piece that the chain before it has too is left out there
            const inner = before;
            before = list;
            // one way of writing in a row: beside 1,433 a raised five would be read as another kind of number
            const plain = list.some((s, j) => j > 0 && !halves(s - list[j - 1]!));
            for (let j = 0; j + 1 < list.length; j++) {
                const a = list[j]!, b = list[j + 1]!;
                if (inner.some((s, k) => near(s, a) && k + 1 < inner.length && near(inner[k + 1]!, b))) continue;
                out.push({key: `chain:${side.id}:${row}:${j}`, a: at(a), b: at(b), out: rotate(side.n, tilt), row, text: fmtMeasure(b - a, plain), ...spanOf(a, b)});
            }
            row++;
        });
    }
    return out;
}
