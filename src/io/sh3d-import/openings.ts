// Doors and windows of Sweet Home 3D are pieces of furniture that cut the walls they touch. Here they become openings of a wall.
import {openingDefaults, openingSpecs, wallAxisAt, wallAxisLength} from '../../geom/openings.ts';
import {cross, dot, leftOf, nearestOnSegment, pointInPolygon, r4, rotate, sub} from '../../geom/vec.ts';
import {wallAxis} from '../../geom/walls.ts';
import type {FoundRoom} from '../../geom/rooms.ts';
import type {Opening, OpeningType, Pt, Wall} from '../../model/types.ts';
import type {XmlPiece} from './home-xml.ts';
import {hex, type Raw} from './model.ts';
import {pathPolygons} from './path.ts';

/** What the model of a door says about it. */
export interface LeafLook {
    /** numbers of its turning and its sliding leaves */
    hinged: number;
    sliding: number;
    /** share of its face that is glass */
    glass: number;
    leafColor?: string;
    frameColor?: string;
}
const LEAF = /^sweethome3d_(opening|window_pane|window_mirror)_on_(hinge|rail)_(\d+)/;
const PANE = /^sweethome3d_window_(pane|mirror)/;

export function leafLook(raw: Raw, piece: XmlPiece, colorOf: (material: string) => string | undefined): LeafLook {
    const hinges = new Set<string>(), rails = new Set<string>();
    const leaf = new Map<string, number>(), frame = new Map<string, number>();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, glass = 0;
    for (const p of raw.parts) {
        const g = LEAF.exec(p.group ?? ''), m = raw.materials.get(p.material);
        if (g) (g[2] === 'hinge' ? hinges : rails).add(g[3]!);
        let area = 0, front = 0;
        const q = p.positions, t = p.indices;
        for (let i = 0; i < q.length; i += 3) {
            x0 = Math.min(x0, q[i]!); x1 = Math.max(x1, q[i]!);
            y0 = Math.min(y0, q[i + 1]!); y1 = Math.max(y1, q[i + 1]!);
        }
        for (let k = 0; k < t.length; k += 3) {
            const a = t[k]! * 3, b = t[k + 1]! * 3, c = t[k + 2]! * 3;
            const ux = q[b]! - q[a]!, uy = q[b + 1]! - q[a + 1]!, uz = q[b + 2]! - q[a + 2]!, vx = q[c]! - q[a]!, vy = q[c + 1]! - q[a + 1]!, vz = q[c + 2]! - q[a + 2]!;
            const n = Math.abs(ux * vy - uy * vx);
            front += n / 2;
            area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, n) / 2;
        }
        const over = piece.materials.find(o => o.name === p.material || o.key === p.material);
        const opacity = over && over.color ? (over.alpha < 0.99 ? over.alpha : m?.opacity ?? 1) : m?.opacity ?? 1;
        if (opacity < 0.99 || PANE.test(p.group ?? '') || g?.[1] === 'window_pane' || g?.[1] === 'window_mirror') {
            glass += front / 2;
            continue;
        }
        const color = over?.color ?? piece.color ?? colorOf(p.material) ?? (m ? hex(m.color) : undefined);
        const sum = g ? leaf : frame;
        if (color) sum.set(color, (sum.get(color) ?? 0) + area);
    }
    const most = (s: Map<string, number>): string | undefined => [...s].toSorted((a, b) => b[1] - a[1])[0]?.[0];
    const leafColor = most(leaf), frameColor = most(frame), face = (x1 - x0) * (y1 - y0);
    return {
        hinged: hinges.size, sliding: rails.size, glass: face > 0 ? Math.min(1, glass / face) : 0,
        ...(leafColor ?? frameColor ? {leafColor: (leafColor ?? frameColor)!} : {}), ...(frameColor ?? leafColor ? {frameColor: (frameColor ?? leafColor)!} : {}),
    };
}

const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const WINDOW = /window|fenster|fenetre|ventana|finestra|velux|skylight|glazing|verglasung/;
const DOOR = /door|tur\b|tuer|turen|porte\b|puerta|porta\b|gate\b|\btor\b|garage/;
const BLOCKS = /glass[ -]?(block|brick)|glasbaustein|glasstein|(brique|pave)s? de verre|window-blocks/;
const HOLE = /door ?frame|doorway|durchgang|durchbruch|durchreiche|offnung|passage|service ?hatch|archway|\barch\b|opening|wall ?hole/;

/** A shape without corners, about as wide as high. */
function round(piece: XmlPiece): boolean {
    const ring = piece.cutOutShape ? pathPolygons(piece.cutOutShape)[0] : undefined;
    const ratio = (piece.width * piece.wallWidth) / (piece.height * piece.wallHeight);
    if (!ring || ring.length < 16 || ratio < 0.6 || ratio > 1.7) return false;
    let s = 0;
    ring.forEach((p, i) => (s += cross(p, ring[(i + 1) % ring.length]!)));
    return Math.abs(s) / 2 < 0.84;
}
/** Is the hole a plain rectangle? Others are made one, and the report says so. */
export const plainHole = (piece: XmlPiece): boolean => {
    const ring = piece.cutOutShape ? pathPolygons(piece.cutOutShape) : [];
    return ring.length === 0 || (ring.length === 1 && ring[0]!.length <= 5);
};

/** `outer`: one side of the wall looks into a room and the other does not. */
export function openingType(piece: XmlPiece, look: LeafLook | null, sill: number, width: number, height: number, outer: boolean): OpeningType {
    const name = fold(`${piece.name} ${piece.catalogId.replace(/^.*#/, '').replace(/([a-z])([A-Z])/g, '$1 $2')}`);
    const leaves = Math.max(look?.hinged ?? 0, look?.sliding ?? 0, piece.sashes.length);
    // "door to the garage" is an ordinary one
    if (/garage|sektionaltor|sectional/.test(name) && width > 1.8) return 'door-garage';
    const isWindow = WINDOW.test(name), isDoor = DOOR.test(name), low = sill < 0.2 && height > 1.8;
    // a wall of glass blocks opens nowhere, and one with a door in it is a door
    if (BLOCKS.test(name) && leaves === 0 && !DOOR.test(name)) return 'window-blocks';
    if (HOLE.test(name) && leaves === 0) return 'passage';
    const slides = (look?.sliding ?? 0) > 0 || /sliding|schiebe|coulissant/.test(name);
    const glazed = (look?.glass ?? 0) > 0.42;
    if (isWindow || (!isDoor && !low)) {
        if (round(piece) || /round window|rundfenster|bullauge|porthole/.test(name)) return 'window-round';
        if (low) return slides ? 'terrace-sliding' : 'terrace';
        return /fixed|\bfest|\bfix/.test(name) ? 'window-fixed' : 'window';
    }
    if (/exterior|front ?door|entrance|haustur|eingang|entree/.test(name)) return 'door-front';
    if (outer && glazed) return slides ? 'terrace-sliding' : 'terrace';
    if (slides) return 'door-sliding';
    if (outer) return 'door-front';
    if (glazed) return 'door-glass';
    return leaves >= 2 || /double|doppel|zweiflug/.test(name) ? 'door-double' : 'door';
}

export interface Found { opening: Omit<Opening, 'id'>; more: Omit<Opening, 'id'>[] }

/** Where along a wall a point is, and how far off its axis (positive: to the left). */
function along(wall: Wall, p: Pt): {pos: number; off: number; dir: Pt; over: number} {
    const axis = wallAxis(wall), length = wallAxisLength(wall);
    let best = {pos: 0, d: Infinity}, run = 0;
    for (let i = 0; i + 1 < axis.length; i++) {
        const a = axis[i]!, b = axis[i + 1]!, l = Math.hypot(b.x - a.x, b.y - a.y), n = nearestOnSegment(p, a, b);
        if (n.d < best.d) best = {pos: run + n.t * l, d: n.d};
        run += l;
    }
    const pos = (best.pos / (run || 1)) * length, q = wallAxisAt(wall, pos), v = sub(p, q.p);
    return {pos, off: dot(v, leftOf(q.dir)), dir: q.dir, over: Math.abs(dot(v, q.dir))};
}

const ANGLE = Math.cos((15 * Math.PI) / 180);
/** The opening a piece makes in the walls of its level, or null when it stands in none. */
export function matchOpening(piece: XmlPiece, walls: readonly Wall[], rooms: readonly FoundRoom[], look: LeafLook | null): Found | null {
    const w = piece.width / 100, d = piece.depth / 100, h = piece.height / 100, turn = (piece.angle * 180) / Math.PI;
    const side = piece.mirrored ? -1 : 1;
    const x = rotate({x: 1, y: 0}, turn), front = rotate({x: 0, y: 1}, turn);
    const put = (u: number, v: number): Pt => ({x: piece.x / 100 + x.x * u + front.x * v, y: piece.y / 100 + x.y * u + front.y * v});
    const width = Math.max(0.05, w * piece.wallWidth), height = Math.max(0.05, h * piece.wallHeight);
    const u = side * (piece.wallLeft + piece.wallWidth / 2 - 0.5) * w;
    // the middle of the wall as the model sees it, and the middle of the whole piece: users push doors in from either side
    const c = put(u, (piece.wallDistance + piece.wallThickness / 2 - 0.5) * d), mid = put(u, 0);
    const sill = piece.elevation / 100 + (1 - piece.wallTop - piece.wallHeight) * h;

    const hits = walls.flatMap(wall => {
        const p = along(wall, c), q = along(wall, mid);
        if (Math.abs(dot(p.dir, x)) < ANGLE || p.over > width / 2) return [];
        const off = Math.min(Math.abs(p.off), Math.abs(q.off));
        return off <= wall.thickness / 2 + Math.min(0.3, d / 2) + 0.01 ? [{wall, p, off, mid: Math.abs(q.off)}] : [];
    }).toSorted((a, b) => a.off + a.p.over - (b.off + b.p.over));
    const hit = hits[0];
    if (!hit) return null;
    const {wall, p} = hit, left = leftOf(p.dir);
    const spot = wallAxisAt(wall, p.pos).p, reach = wall.thickness / 2 + 0.3;
    const inside = (s: number) => {
        const q = {x: spot.x + left.x * s * reach, y: spot.y + left.y * s * reach};
        return rooms.some(r => pointInPolygon(q, r.polygon) && !r.holes.some(o => pointInPolygon(q, o)));
    };
    const inLeft = inside(1), inRight = inside(-1), outer = inLeft !== inRight;
    const type = openingType(piece, look, sill, width, height, outer), spec = openingSpecs[type], base = openingDefaults(type);

    // a sash says where it hangs and which way it goes
    const sash = piece.sashes[0];
    const toFront = sash ? Math.sin(sash.endAngle) <= 1e-6 : true;
    const opens = (toFront ? 1 : -1) * dot(front, left);
    const flipSide = outer ? !inLeft : opens < 0;
    const hangs = sash ? (sash.xAxis > 0.5 ? 1 : -1) * side * dot(x, p.dir) : 1;
    const leaves = Math.max(piece.sashes.length, look?.hinged ?? 0, look?.sliding ?? 0) || (spec.kind === 'window' && spec.sashes > 1 ? (width > 1.05 ? 2 : 1) : spec.sashes);
    const sashes = Math.min(spec.sashRange[1], Math.max(spec.sashRange[0], leaves));
    const coats = type === 'passage' || type === 'window-blocks' ? {} : {...(look?.frameColor ? {frameColor: look.frameColor} : {}), ...(look?.leafColor ? {leafColor: look.leafColor} : {})};
    const opening: Omit<Opening, 'id'> = {
        ...base, wallId: wall.id, pos: r4(p.pos), width: r4(width), height: r4(height), sill: r4(Math.max(0, sill)),
        ...(piece.name ? {name: piece.name} : {}), ...(spec.sashes > 0 ? {sashes} : {}),
        ...(spec.flips && flipSide ? {flipSide: true} : {}), ...(sashes === 1 && spec.flips && hangs < 0 ? {flipHinge: true} : {}),
        ...coats,
        ...(piece.visible ? {} : {hidden: true}),
    };
    // walls drawn in layers: the other layers the piece reaches through get a plain hole
    const more = hits.slice(1).filter(o => o.p.over < 0.01 && o.mid < o.wall.thickness / 2 + d / 2 - 0.01 && Math.abs(o.p.off - p.off) > 0.01)
        .map((o): Omit<Opening, 'id'> => ({...openingDefaults('passage'), wallId: o.wall.id, pos: r4(o.p.pos), width: opening.width, height: opening.height, sill: opening.sill}));
    return {opening, more};
}
