// The house in words and numbers, for a model that cannot see it.
import {allItemTypes, itemType} from '../catalog/index.ts';
import {openingPlace, sashesOf} from '../geom/openings.ts';
import {area, boundsOf, dist} from '../geom/vec.ts';
import {roomFacts} from '../geom/rooms.ts';
import {stairLayoutOf, stairStrip} from '../geom/stairs.ts';
import {outerSide, plainWalls, ridgeOf, roofKindOf} from '../model/commands/index.ts';
import {onLevel} from '../model/doc.ts';
import type {Finish, HomeDoc, Id, Pt} from '../model/types.ts';
import type {Refs} from './refs.ts';

/** switched off: the model must not look for it in a picture */
const off = (e: {hidden?: boolean} | undefined): string => (e?.hidden ? ', deactivated (not in 3D)' : '');

/** metres as short as they can be said without losing what is stored */
export const n = (v: number): string => String(Math.round(v * 10000) / 10000);
export const at = (p: Pt): string => `(${n(p.x)},${n(p.y)})`;

export function finishText(f: Finish | undefined): string {
    if (!f) return 'default';
    const p = Object.entries(f.params ?? {}).map(([k, v]) => `${k}=${String(v)}`);
    return [f.material, f.color, ...p, f.rotation ? `laid at ${n(f.rotation)}°` : ''].filter(Boolean).join(' ');
}
/** Names come from the person or from files: one line, no quotes that could end the text around them. */
export const said = (s: string): string => `"${s.replace(/[\s"<>]+/g, ' ').trim().slice(0, 80)}"`;

function levelText(doc: HomeDoc, levelId: Id, refs: Refs): string[] {
    const out: string[] = [], walls = plainWalls(doc, levelId);
    if (walls.length) out.push('Walls (axis from → to, thickness):');
    for (const w of walls) {
        const outer = outerSide(walls, w), raw = doc.walls[w.id]!;
        const finishes = [raw.finishLeft && `left ${finishText(raw.finishLeft)}`, raw.finishRight && `right ${finishText(raw.finishRight)}`].filter(Boolean).join('; ');
        out.push(`- ${refs.name('wall', w.id)} ${at(w.a)}→${at(w.b)} t ${n(w.thickness)}${outer ? `, outer wall, outside on its ${outer}` : ''}${raw.height ? `, height ${n(raw.height)}` : ''}${raw.sagitta ? `, curved ${n(raw.sagitta)}` : ''}${finishes ? `, ${finishes}` : ''}`);
        for (const o of Object.values(doc.openings)) {
            if (o.wallId !== w.id) continue;
            const s = sashesOf(o);
            out.push(`  - ${refs.name('opening', o.id)} ${o.type} at ${at(openingPlace(o, raw).p)} ${n(o.width)}×${n(o.height)} sill ${n(o.sill)}${s > 1 ? `, ${s} sashes` : ''}${o.panes ? `, bars ${o.panes.join('×')} panes per sash` : ''}${o.frameColor ? `, frame ${o.frameColor}` : ''}${o.leafColor ? `, leaf ${o.leafColor}` : ''}${o.shutter ? `, shutter ${o.shutter.kind}` : ''}`);
        }
    }
    const rooms = onLevel(doc.rooms, levelId);
    if (rooms.length) out.push('Rooms (clear inner outline):');
    for (const r of rooms) {
        const f = roomFacts(doc, r.id);
        out.push(`- ${refs.name('room', r.id)} ${said(r.name)} ${n(Math.round((f?.area ?? area(r.polygon)) * 10) / 10)} m² ${r.polygon.map(at).join(' ')}; floor ${finishText(r.floor)}; ceiling ${finishText(r.ceiling)}${r.auto ? '' : '; drawn by hand'}`);
    }
    const stairs = onLevel(doc.stairs, levelId);
    if (stairs.length) out.push('Stairs:');
    for (const s of stairs) {
        const b = boundsOf(stairLayoutOf(doc, s).outline), strip = s.preset === 'winder-ends' ? stairStrip(s) : null;
        out.push(`- ${refs.name('stair', s.id)} ${s.preset}, first step at ${at(s)}, goes up towards ${facing(s.rotation + 180)}, width ${n(s.width)}${strip ? `, a rectangle ${n(strip.length)} long, one gets on ${strip.bottom} and off ${strip.top} (seen going up along it)` : ''}${b ? `, takes ${at({x: b.minX, y: b.minY})}–${at({x: b.maxX, y: b.maxY})}` : ''}, treads ${finishText(s.treads)}${s.barGap ? `, bar_gap ${n(s.barGap)}` : ''}`);
    }
    const items = onLevel(doc.items, levelId);
    if (items.length) out.push('Things (middle, size width×depth×height, where the front looks):');
    for (const i of items) {
        const fin = Object.entries(i.finishes ?? {}).map(([k, f]) => `${k}: ${finishText(f)}`).join('; ');
        const par = Object.entries(i.params ?? {}).map(([k, v]) => `${k}=${String(v)}`).join(' ');
        const own = Object.entries(i.pictures ?? {}).flatMap(([k, p]) => (doc.assets[p.asset] ? [`${itemType(i.type)?.onlyMotif?.includes('motif') ? '' : `frame ${Number(k) + 1}: `}${said(doc.assets[p.asset]!.name)}`] : [])).join(', ');
        out.push(`- ${refs.name('item', i.id)} ${i.type}${i.name ? ` ${said(i.name)}` : ''} ${at(i)} ${n(i.w)}×${n(i.d)}×${n(i.h)} faces ${facing(i.rotation)}${i.elevation ? `, at height ${n(i.elevation)}` : ''}${par ? `, ${par}` : ''}${fin ? `, ${fin}` : ''}${own ? `, shows the person's own picture instead of the motif (left blank in what you are shown): ${own}` : ''}${off(i)}`);
    }
    for (const r of onLevel(doc.roofs, levelId)) {
        const ridge = ridgeOf(r), b = boundsOf(r.footprint)!;
        out.push(`Roof ${refs.name('roof', r.id)} ${roofKindOf(r) ?? 'mixed'} over ${at({x: b.minX, y: b.minY})}–${at({x: b.maxX, y: b.maxY})}, eave ${n(r.eave)} above this floor${ridge ? `, ridge ${n(ridge.height)}` : ''}, pitch ${[...new Set(r.edges.filter(e => e.type !== 'gable').map(e => n(e.pitch)))].join('/')}°, overhang ${n(r.overhang)}/${n(r.overhangGable)} at gables, ${finishText(r.covering)}`);
        for (const x of Object.values(doc.dormers)) if (x.roofId === r.id) out.push(`  - ${refs.name('dormer', x.id)} dormer ${x.kind}, ${n(x.width)} wide, on edge ${x.edge} at ${n(x.along)}`);
        for (const x of Object.values(doc.roofWindows)) if (x.roofId === r.id) out.push(`  - ${refs.name('roofWindow', x.id)} roof window ${n(x.width)}×${n(x.height)}, on edge ${x.edge} at ${n(x.along)}, sill ${n(x.sill)}`);
    }
    for (const z of onLevel(doc.zones, levelId)) out.push(`Ground ${refs.name('zone', z.id)} ${z.kind} ${z.polygon.map(at).join(' ')} ${finishText(z.finish)}${off(z)}`);
    for (const b of onLevel(doc.barriers, levelId)) out.push(`${b.kind} ${refs.name('barrier', b.id)} ${b.points.map(at).join(' ')} height ${n(b.height)}${b.style ? ` ${b.style}` : ''}${b.barGap ? ` bar_gap ${n(b.barGap)}` : ''}${off(b)}`);
    return out.length ? out : ['Nothing on this storey yet.'];
}

/** Where a front with this rotation looks on the plan. */
export function facing(rotation: number): string {
    const r = ((rotation % 360) + 360) % 360, names = {0: 'bottom', 90: 'left', 180: 'top', 270: 'right'} as Record<number, string>;
    return names[Math.round(r * 10) / 10] ?? `${n(Math.round(r * 10) / 10)}°`;
}

export function describe(doc: HomeDoc, refs: Refs, current: Id, only?: Id): string {
    const out = [`House ${said(doc.name)}. North is ${n(doc.site.north)}° clockwise from the top of the plan. The ground outside lies at ${n(doc.site.groundElevation)}.`];
    for (const l of doc.levels) {
        const head = `## Storey ${refs.name('level', l.id)} ${said(l.name)}: floor at ${n(l.elevation)}, clear height ${n(l.height)}${l.id === current ? ' (the one on the screen)' : ''}`;
        if (only && l.id !== only) out.push(`${head} — ${plainWalls(doc, l.id).length} walls, ${onLevel(doc.items, l.id).length} things, not listed`);
        else out.push(head, ...levelText(doc, l.id, refs));
    }
    const own = allItemTypes().filter(t => t.id.startsWith('asset:'));
    if (own.length) out.push('## Imported models in this project (usable as item types)', ...own.slice(0, 80).map(t => `${t.id} ${said(t.name.en)} ${n(t.size.w)}×${n(t.size.d)}×${n(t.size.h)}`));
    return out.join('\n');
}

/** One line about what is selected, so that "this wall" means something. */
export function selectionText(doc: HomeDoc, refs: Refs, sel: readonly {kind: Parameters<Refs['name']>[0]; id: Id}[]): string {
    return sel.slice(0, 20).map(r => {
        const i = r.kind === 'item' ? doc.items[r.id] : undefined, w = r.kind === 'wall' ? doc.walls[r.id] : undefined, room = r.kind === 'room' ? doc.rooms[r.id] : undefined;
        const more = i ? ` (${itemType(i.type)?.id ?? i.type} at ${at(i)}${off(i)})` : w ? ` (wall ${at(w.a)}→${at(w.b)}, ${n(dist(w.a, w.b))} long)` : room ? ` (room ${said(room.name)})` : ` (${r.kind})`;
        return refs.name(r.kind, r.id) + more;
    }).join(', ');
}
