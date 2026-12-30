// The cable of a wall box in a car: from the box along the floor, the plug, and the car's open flap. It belongs to the box: a click
// on it takes the box. The part that hangs on the box is among the parts of the piece (`cable`).
import {itemType, resolveParams} from '../catalog/index.ts';
import {CABLE_R} from '../catalog/sets/charger.ts';
import {GRIP, asPlugged, portOf, plugsOf, type Plug} from '../catalog/charging.ts';
import {Model, plain} from '../catalog/kit/index.ts';
import {leaning, leanOf} from '../geom/lean.ts';
import type {MeshData, V3} from '../geom/mesh.ts';
import {rad} from '../geom/vec.ts';
import {levelOf} from '../model/doc.ts';
import type {Finish, HomeDoc, Item} from '../model/types.ts';
import type {BuildContext} from './house.ts';
import {itemParts, leant} from './items.ts';
import type {Part} from './types.ts';

const DARK: Finish = {material: 'plastic', color: '#17181a', params: {gloss: 'matt'}};

function cable(line: readonly V3[]): MeshData {
    const m = new Model();
    m.slot('dark').tube(line, CABLE_R);
    return m.parts()[0]!.mesh;
}
/** What is seen at the car, in its own coordinates: the port, the flap that stands open towards the front, the plug. */
function atCar(at: V3, out: V3): Model {
    const m = new Model(), [x, y, z] = at, s = Math.sign(out[0]) || 1, on = (by: number, up = 0): V3 => [x + out[0] * by, y + out[1] * by + up, z + out[2] * by];
    m.slot('hole', {finish: DARK}).tube([on(-0.03), on(0.0035)], 0.058, {sides: 28}).tube([on(0), on(0.016)], 0.036, {sides: 24});
    m.group({at: [x + s * 0.004, y - 0.062, z + 0.07], turn: s * -24}, () => void m.slot('flap').box([s * 0.064, 0, 0], [0.128, 0.124, 0.007], {r: 0.003, seg: 1}));
    m.slot('dark').tube([on(0.012), on(0.045), on(0.075, -0.004), [x + s * GRIP, y - 0.025, z]], 0.031, {sides: 16, scale: t => 1 - 0.62 * t * t});
    return m;
}

/** The parts of a cable that is in a car. */
export function pluggedParts(doc: HomeDoc, box: Item, plug: Plug): Part[] {
    const level = levelOf(doc, box.levelId), car = plug.car ? doc.items[plug.car] : undefined, port = car && portOf(car);
    if (!level || !car || !port || !plug.line || plug.trouble) return [];
    const dark = box.finishes?.['dark'] ?? itemType(box.type)?.slots.find(s => s.id === 'dark')?.finish ?? plain('rubber');
    const paint = car.finishes?.[port.slot] ?? itemType(car.type)!.slots.find(s => s.id === port.slot)?.finish ?? dark;
    const lean = leanOf(doc, car), tilt = leaning(lean);
    const part = (name: string, mesh: MeshData, finish: Finish): Part =>
        ({key: `item:${box.id}:plug${plug.point}:${name}`, ref: {kind: 'item', id: box.id, part: 'dark'}, levelId: box.levelId, role: 'item', mesh, finish, cable: plug.point});
    return [part('cable', cable(plug.line), dark), ...atCar(port.at, port.out).parts().map(p => ({
        ...part(p.slot, lean ? leant(p.mesh, tilt) : p.mesh, p.finish ?? (p.slot === 'flap' ? paint : dark)),
        node: {position: [car.x, level.elevation + car.elevation, car.y] as V3, rotationY: -rad(car.rotation), ...(car.mirrored ? {mirrored: true} : {})},
    }))];
}

export function buildCables(ctx: BuildContext): void {
    const {doc, cache} = ctx;
    for (const [id, plugs] of plugsOf(doc)) for (const p of plugs) {
        if (p.trouble) continue;
        const box = doc.items[id]!;
        ctx.parts.push(...cache.get(`cable:${id}:${p.point}`, [JSON.stringify(p), box, doc.items[p.car!], levelOf(doc, box.levelId)], () => pluggedParts(doc, box, p)));
    }
}

export interface BothWays { point: number; /** the cable as it hangs on the box; nothing where there is only a socket */ hung: Part[]; /** …and in the car it reaches, whatever is shown now */ plugged: Part[]; plug: Plug | null }
/** A box in both states, point by point, for a program that goes on to switch between them. */
export function cablesOf(doc: HomeDoc, box: Item): BothWays[] {
    const type = itemType(box.type), level = levelOf(doc, box.levelId);
    if (!type?.charger || !level) return [];
    const params = resolveParams(type, box.params), plugs = plugsOf(doc, true).get(box.id) ?? [];
    const hung = itemParts(box, type, level, asPlugged(params, [])), plugged = itemParts(box, type, level, asPlugged(params, plugs));
    return plugs.map(p => ({
        point: p.point, hung: hung.filter(x => x.cable === p.point), plug: p.trouble ? null : p,
        plugged: p.trouble ? [] : [...plugged.filter(x => x.cable === p.point), ...pluggedParts(doc, box, p)],
    }));
}
