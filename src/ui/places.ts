// The places one can step into: the rooms of a storey, and the parts of the garden and the terraces that have a name.
// The storey bar, the command palette and the inspector all take them from here.
import {isIndoors, roomFacts} from '../geom/rooms.ts';
import {area, pointInPolygon} from '../geom/vec.ts';
import {language} from '../i18n/index.ts';
import type {HomeDoc, Id, Pt} from '../model/types.ts';

export interface Place { id: Id; name: string; /** m² */ area: number; outside: boolean }

/** a name nobody gave (geom/rooms.ts `newName`), in either language */
const NUMBERED = /^(Raum|Room) \d+$/;
/** What is smaller is a shaft or a gap between two walls, unless somebody gave it a name; and lower than this nobody gets in. */
const SMALL = 1.5, TINY = 0.4, LOW = 1.2;

/** Inside first, then outside, each by name as the inspector lists them. */
export function placesOn(doc: HomeDoc, levelId: Id): Place[] {
    const rooms = Object.values(doc.rooms).filter(r => r.levelId === levelId && !r.hidden).flatMap((r): Place[] => {
        const f = roomFacts(doc, r.id), size = f?.area ?? area(r.polygon);
        if (size < (NUMBERED.test(r.name.trim()) ? SMALL : TINY) || (f && f.heightMax < LOW)) return [];
        return [{id: r.id, name: r.name, area: size, outside: !isIndoors(doc, r)}];
    });
    const garden = Object.values(doc.zones).filter(z => z.levelId === levelId && !z.hidden && z.name?.trim() && z.kind !== 'water' && z.kind !== 'pool')
        .map((z): Place => ({id: z.id, name: z.name!, area: area(z.polygon), outside: true}));
    return [...rooms, ...garden].sort((a, b) => Number(a.outside) - Number(b.outside) || a.name.localeCompare(b.name, language(), {numeric: true}));
}
/** Which of them somebody stands in; of several the smallest, a terrace before the garden around it. */
export function placeAt(doc: HomeDoc, levelId: Id, p: Pt): Id | null {
    const around = placesOn(doc, levelId).filter(x => pointInPolygon(p, (doc.rooms[x.id] ?? doc.zones[x.id])!.polygon));
    return around.sort((a, b) => Number(a.outside) - Number(b.outside) || a.area - b.area)[0]?.id ?? null;
}
