// What has to be bought for the building services of a house: metres of every sort of pipe and cable, and how many of each thing. Pure.
import {itemType} from '../catalog/index.ts';
import {AREAS, categoryOfGroup, groupOf} from '../catalog/groups.ts';
import {categoryOf, DRIP_SPACING, type TechCategory} from '../catalog/tech.ts';
import type {HomeDoc, Id, Line} from '../model/types.ts';
import {lineLength} from './lines.ts';

/** Lines of one sort; `metres` is what to buy: the sum, rounded up to 0.1 m. */
export interface LineMaterial extends Pick<Line, 'medium' | 'kind' | 'diameter'> { category: TechCategory | null; spacing?: number; pieces: number; length: number; metres: number }
export interface ThingMaterial { category: TechCategory; type: Id; count: number }
export interface Material { lines: LineMaterial[]; things: ThingMaterial[] }

/** a television or a computer hangs on the network, but nobody orders it with the cables */
const BELONGINGS = 'tech-network';
const SERVICES = AREAS.find(a => a.id === 'installations')!.groups;
/** Under which category a thing is ordered; null: it is no part of the building services. */
function orderedAs(typeId: string): TechCategory | null {
    const type = itemType(typeId);
    if (!type) return null;
    const home = categoryOfGroup(groupOf(type).id);
    return home ?? categoryOfGroup(SERVICES.find(g => g.id !== BELONGINGS && g.guests.includes(typeId))?.id ?? '');
}

/** Sorted as one reads it in the storey bar: by category, in it by sort. What is deactivated is not built, and a hop through the air needs nothing. */
export function materialOf(doc: Pick<HomeDoc, 'items' | 'lines'>): Material {
    const lines = new Map<string, LineMaterial>(), things = new Map<string, ThingMaterial>();
    for (const l of Object.values(doc.lines)) {
        if (l.hidden || l.kind === 'radio') continue;
        const spacing = l.kind === 'drip' ? l.spacing ?? DRIP_SPACING : undefined, key = [l.medium, l.kind, l.diameter, spacing].join(' ');
        const of = lines.get(key) ?? {category: categoryOf(l.medium), medium: l.medium, kind: l.kind, diameter: l.diameter, ...(spacing === undefined ? {} : {spacing}), pieces: 0, length: 0, metres: 0};
        of.pieces++;
        of.length += lineLength(l);
        // 12.3 m that came out of a sum as 12.300000001 stay 12.3
        of.metres = Math.ceil(of.length * 10 - 1e-6) / 10;
        lines.set(key, of);
    }
    for (const i of Object.values(doc.items)) {
        const category = i.hidden ? null : orderedAs(i.type);
        if (!category) continue;
        const of = things.get(i.type) ?? {category, type: i.type, count: 0};
        of.count++;
        things.set(i.type, of);
    }
    return {
        lines: [...lines.values()].toSorted((a, b) => a.medium.localeCompare(b.medium) || a.kind.localeCompare(b.kind) || a.diameter - b.diameter || (a.spacing ?? 0) - (b.spacing ?? 0)),
        things: [...things.values()].toSorted((a, b) => a.type.localeCompare(b.type)),
    };
}
