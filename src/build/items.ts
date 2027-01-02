// furniture, lamps, plants from the catalogue
import {levelOf} from '../model/doc.ts';
import {rad, rotate} from '../geom/vec.ts';
import {leaning, leanOf} from '../geom/lean.ts';
import {itemType, resolveParams, slotsOf} from '../catalog/index.ts';
import {hungIn} from '../catalog/hang.ts';
import {asPlugged, plugsOf} from '../catalog/charging.ts';
import {isOwn, type ItemPart, type ItemType, type Params} from '../catalog/types.ts';
import {finishLook} from '../materials/index.ts';
import {restsOnRoof, roofTopAt, standsInRoof, upOnRoof} from '../geom/on-roof.ts';
import {stemOf} from '../catalog/on-roofs.ts';
import type {BuildContext} from './house.ts';
import type {Motion, Part} from './types.ts';
import {MeshBuilder, type V3} from '../geom/mesh.ts';
import type {Finish, HomeDoc, Item, Level} from '../model/types.ts';

/** Turns and sideways ways go the other way in a mirrored piece; what changes the mesh itself is mirrored with it. */
function mirrored(m: Motion, side: number): Motion {
    if (side > 0) return m;
    if (m.type === 'hinge') return {...m, turn: -m.turn};
    if (m.type === 'slide') return {...m, by: [-m.by[0], m.by[1], m.by[2]]};
    return m;
}

/** An own picture is printed on paper of the finish's colour, whatever the finish is. */
function dressed(m: Part, finish: Finish): Pick<Part, 'finish' | 'picture'> {
    if (!isOwn(m.picture)) return {finish};
    if (m.screen) return {finish: m.finish, picture: m.picture};
    const under = finishLook(finish).color;
    return {finish: {material: 'paper', color: under}, picture: {...m.picture, under}};
}

/** The parts of one piece, not kept: `buildItems` does that. For whoever needs a piece otherwise than it is in the document. */
export function itemParts(item: Item, type: ItemType, level: Level, params: Params, hung?: ReturnType<typeof hungIn>): Part[] {
    const size = {w: item.w, d: item.d, h: item.h}, alone = type.own?.(size, params, item.id);
    return dressedParts(item, type, level, params, type.build(size, alone?.params ?? params, hung).map((p, i) => formPart(type, p, i)).map(p => ownPart(item, p)), false, alone?.turn);
}
const formPart = (type: ItemType, p: ItemPart, i: number): Part => ({
    key: `${p.slot}:${i}`,
    ref: {kind: 'item', id: '', part: p.slot},
    levelId: '',
    role: p.glass ? 'glass' : type.roof ? 'roof' : 'item',
    mesh: p.picture?.mesh ?? p.mesh,
    finish: p.finish ?? {material: 'paint'},
    ...(p.glow ? {glow: true} : {}),
    ...(p.bulbs ? {bulbs: p.bulbs} : {}),
    ...(p.gleam ? {gleam: p.gleam} : {}),
    ...(p.doubleSided ? {doubleSided: true} : {}),
    ...(p.plant ? {plant: p.plant} : {}),
    ...(p.picture ? {picture: p.picture.image} : {}),
    ...(p.screen ? {screen: true} : {}),
    ...(p.work ? {work: p.work} : {}),
    ...(p.making ? {making: true} : {}),
    ...(p.cable !== undefined ? {cable: p.cable} : {}),
    ...(p.motion ? {motion: p.motion, state: p.state ?? 0, node: {position: p.pivot ?? [0, 0, 0], rotationY: 0}} : {}),
    ...(p.limb ? {limb: p.limb, node: {position: p.pivot ?? [0, 0, 0], rotationY: 0}} : {}),
});
const ownPart = (item: Item, p: Part): Part => ({...p, key: `item:${item.id}:${p.key}`, ref: {...p.ref, id: item.id}, levelId: item.levelId});
/** where a point of the item is in the world */
const placeOf = (item: Item, level: Level) => (p: V3 = [0, 0, 0]): V3 => {
    const o = rotate({x: item.mirrored ? -p[0] : p[0], y: p[2]}, item.rotation);
    return [item.x + o.x, level.elevation + item.elevation + p[1], item.y + o.y];
};
function dressedParts(item: Item, type: ItemType, level: Level, params: Params, built: readonly Part[], roofed = false, turn = 0): Part[] {
    const at = placeOf(item, level), slots = slotsOf(type, params);
    return built.map(m => ({
        ...m,
        ...(roofed ? {role: 'roof' as const} : {}),
        levelId: item.levelId,
        ...dressed(m, item.finishes?.[m.ref.part!] ?? slots.find(s => s.id === m.ref.part)?.finish ?? m.finish),
        node: {position: at(m.node?.position), rotationY: -rad(item.rotation + turn), ...(item.mirrored ? {mirrored: true} : {})},
        ...(m.motion ? {motion: mirrored(m.motion, item.mirrored ? -1 : 1)} : {}),
    }));
}
/** A mesh of something that leans. */
export function leant(m: Part['mesh'], tilt: (p: V3) => V3): Part['mesh'] {
    const b = new MeshBuilder();
    b.append(m, tilt, tilt);
    return b.build();
}

/**
 * Sheet metal around what comes out of a roof: it stands up along the thing and lies on the covering around it, following the roof
 * also over a ridge. Derived from the roof as it is, never stored. In world coordinates.
 */
function flashing(doc: HomeDoc, item: Item, finish: Finish): Part[] {
    const UP = 0.15, OFF = 0.012, APRON = 0.11, LIFT = 0.012, i = stemOf(item), mb = new MeshBuilder();
    const corner = (a: number, b: number, grow: number): {x: number; y: number} => { const q = rotate({x: a * (i.w / 2 + grow), y: b * (i.d / 2 + grow)}, i.rotation); return {x: i.x + q.x, y: i.y + q.y}; };
    const ring: [number, number][] = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
    ring.forEach(([a, b], k) => {
        const [c, e] = ring[(k + 1) % 4]!, N = Math.max(1, Math.min(8, Math.round((a === c ? i.d : i.w) / 0.12)));
        const p0 = corner(a, b, OFF), p1 = corner(c, e, OFF), o0 = corner(a, b, OFF + APRON), o1 = corner(c, e, OFF + APRON), out = rotate({x: (a + c) / 2, y: (b + e) / 2}, i.rotation);
        const at = (u: {x: number; y: number}, v: {x: number; y: number}, t: number) => ({x: u.x + (v.x - u.x) * t, y: u.y + (v.y - u.y) * t});
        for (let s = 0; s < N; s++) {
            const [q0, q1, r0, r1] = [at(p0, p1, s / N), at(p0, p1, (s + 1) / N), at(o0, o1, s / N), at(o0, o1, (s + 1) / N)];
            const [z0, z1] = [roofTopAt(doc, q0)?.z, roofTopAt(doc, q1)?.z];
            if (z0 === undefined || z1 === undefined) continue;
            mb.polygon([[q0.x, z0 - 0.03, q0.y], [q1.x, z1 - 0.03, q1.y], [q1.x, z1 + UP, q1.y], [q0.x, z0 + UP, q0.y]], {normal: [out.x, 0, out.y]});
            const [y0, y1] = [roofTopAt(doc, r0)?.z ?? z0, roofTopAt(doc, r1)?.z ?? z1];
            mb.polygon([[q0.x, z0 + LIFT, q0.y], [q1.x, z1 + LIFT, q1.y], [r1.x, y1 + LIFT, r1.y], [r0.x, y0 + LIFT, r0.y]], {normal: [0, 1, 0]});
        }
    });
    return mb.empty ? [] : [{key: `item:${item.id}:flashing`, ref: {kind: 'item', id: item.id, part: 'flashing'}, levelId: item.levelId, role: 'roof', mesh: mb.build(), finish}];
}

export function buildItems(ctx: BuildContext): void {
    const {doc, cache} = ctx, plugs = plugsOf(doc);
    for (const item of Object.values(doc.items)) {
        const level = levelOf(doc, item.levelId);
        const type = itemType(item.type);
        if (!level || !type || item.hidden) continue;
        const size = {w: item.w, d: item.d, h: item.h};
        const at = placeOf(item, level);
        // moving a piece keeps its meshes: they are built from the size, the parameters and the type alone
        // a wall box looks otherwise when its cable is in a car
        const given = resolveParams(type, item.params), alone = type.own?.(size, given, item.id), params = alone?.params ?? (type.charger ? asPlugged(given, plugs.get(item.id) ?? []) : given);
        const paramsKey = JSON.stringify(type.charger || alone ? params : item.params ?? {});
        // a picture gives way to a finish of the user's own; its mesh then has metres on it again
        const own = item.finishes ? Object.keys(item.finishes).toSorted().join('|') : '';
        const hung = hungIn(doc, type, item, params);
        // equal pieces share their meshes, so the 3D view keeps and draws them once
        const form = cache.get(`form:${item.type}|${item.w}|${item.d}|${item.h}|${paramsKey}|${own}${hung ? JSON.stringify(hung) : ''}`, [type], () =>
            type.build(size, params, hung).map(p => (item.finishes?.[p.slot] && !isOwn(p.picture?.image) ? {...p, picture: undefined} : p)).map((p, i) => formPart(type, p, i)));
        const lean = type.category === 'vehicles' ? leanOf(doc, item) : null, tilt = leaning(lean);
        // on a slope a piece has meshes of its own: they lean, whoever draws or exports them needs not know
        const built = cache.get(`item-mesh:${item.id}`, [form, lean ? `${lean.x} ${lean.z}` : ''], () =>
            (lean ? form.map(p => ({...p, mesh: leant(p.mesh, tilt), ...(p.node ? {node: {...p.node, position: tilt(p.node.position)}} : {}), ...(p.bulbs ? {bulbs: p.bulbs.map(tilt)} : {})})) : form).map(p => ownPart(item, p)));
        // what lies on the roof goes with it when one looks into the rooms
        const stack = type.inRoof ? standsInRoof(doc, stemOf(item)) : null;
        // a chimney that begins in the roof belongs to it; one that comes up through the house stays when the roof is taken off. A mast never does
        const roofed = Boolean(type.onRoof && restsOnRoof(doc, item)) || (stack ? typeof type.inRoof === 'object' || stack.low - stack.bottom <= 1 : upOnRoof(doc, item));
        ctx.parts.push(...cache.get(`item:${item.id}`, [item, level, built, roofed], () => dressedParts(item, type, level, params, built, roofed, alone?.turn)));
        if (stack) ctx.parts.push(...cache.get(`item:${item.id}:flashing`, [item, doc.roofs, doc.dormers, doc.levels], () => flashing(doc, item, item.finishes?.flashing ?? slotsOf(type, params).find(s => s.id === 'flashing')?.finish ?? {material: 'metal', color: '#8f979c'})));
        for (const l of type.light?.(size, params) ?? []) {
            ctx.lights.push({
                ref: {kind: 'item', id: item.id}, levelId: item.levelId, kind: l.kind,
                position: at(tilt(l.position ?? [0, 0, 0])),
                color: item.light?.color ?? l.color, power: (item.light?.power ?? 1) * l.power, on: item.light?.on ?? false, ...(l.diameter ? {diameter: l.diameter} : {}),
            });
        }
    }
}
