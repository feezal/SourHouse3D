// Select, and pull at the thing itself. Everything selected shows its measures; a click on one and a number changes it.
import {wallThickness} from '../geom/garden-walls.ts';
import {footAt, hangs} from '../geom/hanging.ts';
import {itemType} from '../catalog/index.ts';
import {openingPlace} from '../geom/openings.ts';
import {groundHeight} from '../geom/terrain.ts';
import {gripPlane} from '../geom/on-roof.ts';
import {planeAt} from '../geom/roof.ts';
import {heightOn, isSloped, slopeEnds, slopeFrame, slopePlane} from '../geom/slope.ts';
import {add, boundsOf, dist, dot, lerp, leftOf, mul, nearestOnSegment, norm, pointInPolygon, rotate, roundPt, sub} from '../geom/vec.ts';
import {fmtLength, language, t} from '../i18n/index.ts';
import {idFor, levelOf, onLevel} from '../model/doc.ts';
import {entityOf} from '../model/store.ts';
import type {EntityKind, EntityRef, HomeDoc, Id, Line, Pt, RefKind, Roof, ShapeNode} from '../model/types.ts';
import {isContour, isOff} from '../model/commands/index.ts';
import {beamsAt} from './aim.ts';
import {dragSpray, gateHandles, sprayHandles, sprayShapes, switchAt, switchGate} from './tech.ts';
import {cableShapes, isPlugged, plug, plugHandles} from './charge.ts';
import {middleOf, nodesOf, putNodes} from '../geom/shape.ts';
import {BaseTool, atHeight, movedPx} from './base.ts';
import {levelIdOf, measuresOf, moveWallLine, ridgeOf, translate, zoneBase, type Measure} from './commands.ts';
import {
    carry, Context, dragCorner, dragEdge, dragOnRoof, dragOpening, dragRotate, dragThings, dragSideBend, dragVertex, dragWall, floorSeen, isRing, outlineOf, pointsOf,
    sizeItem, sizeOpening, type Drag,
} from './drags.ts';
import {bendPoint, dragBase, dragBend, dragEaves, dragFoot, eaveHeight, dragHouseCorner, dragRidge, dragStairEnd, sizeStair, stairEnd, wallUnder} from './shape.ts';
import {dragSlopeEnd} from './ramp.ts';
import {dragBack, dragDormerEave, dragFront, dragWindowEdge, onRoofBody, onRoofHandles, sizeOnRoof} from './roof-handles.ts';
import {dragFrontWindow, dragFrontWindowEdge, frontWindowBody, frontWindowHandles, frontWindows, sizeFrontWindow} from './front.ts';
import {dormerFace} from '../geom/dormer-windows.ts';
import {otherStoreysOpenings} from './opening.ts';
import {offerNear} from './near.ts';
import {angleOf} from './snap.ts';
import {clearOf, hatchPlace, isFolding} from '../geom/folding-stair.ts';
import {flipStair, stairStrip} from '../geom/stairs.ts';
import {crowded, dist3, isUpright, uprights, nearestInSpace, nearestOnPlan} from '../geom/lines.ts';
import {atThing, insertPoint, stackOf} from '../model/commands/index.ts';
import {faceOf} from '../geom/line-faces.ts';
import {dragBank, dragPad, padHandles, type PadRef} from './pad-drags.ts';
import {dragGround} from './terrain.ts';
import {dragLinePiece, dragLinePoint, dragLineRiser} from './line-drags.ts';
import {onGround} from './line-snap.ts';
import {TUNE} from './tuning.ts';
import type {Hud, MenuAsk, OverlayShape, PlanPointer, Tool} from './types.ts';
import {showMeasure} from './units.ts';

interface Press {
    e: PlanPointer;
    ref: EntityRef | null;
    handle: string | null;
    /** begun once the pointer has moved far enough */
    drag: Drag | null;
    /** a marquee instead */
    marquee: boolean;
}
type OutlinedRef = {kind: 'zone' | 'room' | 'roof' | 'barrier' | 'landline'; id: Id};
const MOVABLE = new Set<RefKind>(['item', 'stair', 'zone', 'barrier', 'line', 'dimension', 'underlay', 'roof', 'wall', 'room', 'spot', 'landline']);
const COPYABLE = new Set<RefKind>(['item', 'stair', 'zone', 'barrier', 'line', 'spot', 'landline']);
/** arrow presses closer together than this are one undo step (ms) */
const NUDGE_REST = 600;
/** so soon after a line was taken another click on it is the same one (ms) */
const TAKEN = 450;

interface After { drag: Drag; until: number; doc: HomeDoc }

export class SelectTool extends BaseTool {
    readonly id = 'select';
    /** what is locked never comes to it */
    readonly looks = true;
    override cursor = 'default';
    #press: Press | null = null;
    #box: {a: Pt; b: Pt} | null = null;
    /** a finished drag that can still be corrected by typing */
    #after: After | null = null;
    /** the measure that is being typed */
    #edit: {ref: EntityRef; id: string; at: {x: number; y: number}} | null = null;
    #nudge: {timer: ReturnType<typeof setTimeout>; by: Pt; refs: EntityRef[]; doc: HomeDoc} | null = null;

    protected override reset(): void {
        this.#endNudge();
        this.#press = null;
        this.#box = null;
        this.#after = null;
        this.#edit = null;
    }

    /** when the thing in hand was taken */
    #taken = 0;

    get #selection(): readonly EntityRef[] {
        return this.editor.store.selection;
    }
    /** the storey of the one thing that is dragged, as it was */
    #own: Id | null | undefined;
    get #one(): EntityRef | null {
        const s = this.#selection;
        return s.length === 1 ? s[0]! : null;
    }
    #locked(r: EntityRef): boolean {
        return this.editor.held(r) || (entityOf(this.editor.store.doc, r)?.locked ?? false);
    }

    // ── pointer ─────────────────────────────────────────────────────────────

    down(e: PlanPointer): void {
        if (e.button !== 0) return;
        this.#endNudge();
        this.last = e;
        this.#after = null;
        this.#edit = null;
        this.#press = {e, ref: e.hit, handle: e.handle, drag: null, marquee: false};
    }

    move(e: PlanPointer): void {
        this.last = e;
        const p = this.#press;
        if (!p) {
            this.editor.store.setHover(e.handle ? null : e.hit);
            return;
        }
        if (!p.drag && !p.marquee) {
            if (movedPx(p.e, e) < TUNE.drag) return;
            if (p.handle?.startsWith('m:')) this.#through(p);
            this.#beginDrag(p);
            this.#own = this.#one && levelIdOf(this.editor.store.doc, this.#one);
        }
        if (p.marquee) this.#box = {a: p.e.p, b: e.p};
        else if (p.drag) {
            if (!this.live.on) {
                // undone, or ended by somebody else, in the middle of the drag
                this.#press = null;
                return;
            }
            p.drag.move(e);
            this.live.preview(p.drag.recipe);
        }
    }

    /** The drag that just ended, as long as a typed number still corrects it. Undone, or something else done since: nothing left to correct. */
    get #correctable(): After | null {
        const a = this.#after;
        return a && a.doc === this.editor.store.doc && Date.now() < a.until && a.drag.set && a.drag.fields?.().length ? a : null;
    }

    up(e: PlanPointer): void {
        const p = this.#press;
        this.#press = null;
        if (!p) return;
        this.last = e;
        if (p.drag) {
            if (!this.live.on) return;
            this.live.commit();
            this.editor.holdWall(null);
            if (p.drag.selects) this.editor.store.select(p.drag.selects);
            // dragged onto the roof of another storey: the plan goes there with it
            const now = this.#one && levelIdOf(this.editor.store.doc, this.#one);
            if (now && this.#own && now !== this.#own) this.editor.store.setLevel(now);
            this.#after = {drag: p.drag, until: Date.now() + TUNE.typeAfterDrag, doc: this.editor.store.doc};
            setTimeout(() => this.editor.emit('overlay'), TUNE.typeAfterDrag + 20);
        } else if (p.marquee) this.#take(p, e);
        else if (p.handle?.startsWith('plug:') && this.#one) {
            const k = Number(p.handle.slice(5)), i = this.editor.store.doc.items[this.#one.id];
            if (i) plug(this.editor, [i.id], !isPlugged(i, k), k);
        }
        else if (p.handle?.startsWith('gate:') && this.#one) switchGate(this.editor, this.#one.id, p.handle.slice(5));
        else if (p.handle?.startsWith('m:') && this.#one && !this.#adds(p, e)) this.#edit = {ref: this.#one, id: p.handle.slice(2), at: {x: e.clientX, y: e.clientY}};
        else if (!p.handle || this.#adds(p, e)) {
            // nothing is taken, and the lock says that it is the reason
            if (!p.ref && p.e.held) this.editor.knock();
            if (!this.#corner(p, e)) this.#click(p.ref && seenFrom(this.editor.store.doc, p.ref, e), e.shift || e.ctrl);
            this.#switch(p, e);
        }
    }

    /** What is selected stays so, also as one of several; anything else is taken first. */
    menu(ask: MenuAsk | null): void {
        this.#endNudge();
        this.#after = this.#edit = null;
        const s = this.editor.store, ref = ask?.pointer.hit ?? null;
        if (ask && !ask.own && !(ref && s.isSelected(ref.kind, ref.id))) this.#click(ref && seenFrom(s.doc, ref, ask.pointer), false);
        this.editor.emit('overlay');
    }

    #pieceDrag(ctx: Context, e: PlanPointer, id: string, i: number): Drag {
        const {points} = ctx.doc.lines[id]!;
        return isUpright(points[i]!, points[i + 1]!) ? dragLineRiser(ctx, e, id, i) : dragLinePiece(ctx, e, id, i);
    }

    /** A click on the line in hand puts a corner into it, where one clicked. The second half of a double click does not. */
    #corner(p: Press, e: PlanPointer): boolean {
        const {store} = this.editor, one = this.#one, l = p.ref?.kind === 'line' && one?.id === p.ref.id ? store.doc.lines[one.id] : undefined;
        if (!l || l.kind === 'radio' || e.shift || e.ctrl || this.#locked(p.ref!) || Date.now() - this.#taken < TAKEN) return false;
        const on = e.view === '3d' && e.ray ? onRay(l, e.ray, levelOf(store.doc, l.levelId)?.elevation ?? 0) : nearestOnPlan(l, e.p), a = l.points[on.piece]!, b = l.points[on.piece + 1]!;
        // not on top of one that is there, and on the plan not into what goes straight up
        if (Math.min(dist3(on.p, a), dist3(on.p, b)) * e.pxPerM < TUNE.corner || (e.view === '2d' && isUpright(a, b))) return true;
        store.update(t('drag.line.insert'), d => insertPoint(d, l.id, on.piece, on.p));
        return true;
    }

    /** With Shift one collects things: a number of the first that lies over its neighbour is not what was meant. */
    #adds(p: Press, e: PlanPointer): boolean {
        return !!p.handle?.startsWith('m:') && (e.shift || e.ctrl) && !!p.ref && p.ref.kind !== 'room' && p.ref.id !== this.#one?.id;
    }

    /** In the flow view a click on a tap opens it; the second half of a double click does not shut it again. */
    #switch(p: Press, e: PlanPointer): void {
        if (p.ref?.kind !== 'item' || e.shift || e.ctrl || Date.now() - this.#switched < TAKEN) return;
        const at = e.world ? {x: e.world[0], y: e.world[2]} : e.p;
        if (switchAt(this.editor, p.ref.id, at)) this.#switched = Date.now();
    }
    #switched = 0;

    #click(ref: EntityRef | null, more: boolean): void {
        const s = this.editor.store;
        if (!ref) {
            if (!more) s.select([]);
        } else if (more) s.toggleSelect(ref);
        else {
            if (!s.isSelected(ref.kind, ref.id)) this.#taken = Date.now();
            s.select([ref]);
        }
    }

    #beginDrag(p: Press): void {
        const s = this.editor.store, one = this.#one;
        if (p.handle && one) p.drag = this.#handleDrag(p.handle, one, p.e);
        else if (p.ref && this.#grabs(p.ref)) {
            if (!s.isSelected(p.ref.kind, p.ref.id)) s.select(p.e.shift ? [...this.#selection, p.ref] : [p.ref]);
            p.drag = this.#bodyDrag(p.ref, p.e);
        }
        if (!p.drag) {
            p.marquee = !p.handle && this.editor.lock !== 'all';
            return;
        }
        this.live.begin(p.drag.label);
    }

    /** A number was pressed and is pulled at: what lies below it was meant, or the thing it belongs to. */
    #through(p: Press): void {
        p.handle = null;
        if (!p.ref || !this.#grabs(p.ref)) p.ref = this.#one;
    }

    /** A floor is something to begin a marquee on, not something to drag away — unless it was drawn by hand and is selected. */
    #grabs(r: EntityRef): boolean {
        if (this.#locked(r)) return false;
        if (r.kind === 'room') return !this.editor.store.doc.rooms[r.id]?.auto && this.editor.store.isSelected('room', r.id);
        if (r.kind === 'zone' || r.kind === 'roof' || r.kind === 'underlay') return this.editor.store.isSelected(r.kind, r.id);
        return true;
    }

    #bodyDrag(ref: EntityRef, e: PlanPointer): Drag | null {
        const ctx = new Context(this.editor), refs = this.#selection.filter(r => !this.#locked(r));
        if (refs.length < 2) {
            if (ref.kind === 'wall') return dragWall(ctx, e, ref.id);
            if (ref.kind === 'opening') return dragOpening(ctx, e, ref.id);
            if (ref.kind === 'dormerWindow') return dragFrontWindow(ctx, e, ref.id, otherStoreysOpenings(ctx, this.levelId));
            if (ref.kind === 'dormer' || ref.kind === 'roofWindow') return dragOnRoof(ctx, e, {kind: ref.kind, id: ref.id});
        }
        const things = refs.filter(r => MOVABLE.has(r.kind));
        // in 3D one takes a pipe at the piece that is under the hand: on a wall that piece goes up and down on it, or along it
        const l = refs.length === 1 && ref.kind === 'line' && e.view === '3d' && e.ray && !e.alt ? ctx.doc.lines[ref.id] : undefined;
        if (l && l.kind !== 'radio') {
            const {piece, p} = onRay(l, e.ray!, levelOf(ctx.doc, l.levelId)?.elevation ?? 0), up = isUpright(l.points[piece]!, l.points[piece + 1]!), [a, b] = stackOf(l.points, piece);
            if (faceOf(ctx.doc, l.levelId, p, l.diameter) && !(up && (atThing(l, a) || atThing(l, b)))) return this.#pieceDrag(ctx, e, l.id, piece);
        }
        if (!things.length) return null;
        if (!e.alt || !things.every(r => COPYABLE.has(r.kind))) return dragThings(ctx, e, things, ref, null);
        const ids = new Map(things.map(r => [r.id, idFor(r.kind)]));
        return {
            ...dragThings(ctx, e, things, ref, r => ids.get(r.id)!),
            selects: things.map(r => ({kind: r.kind, id: ids.get(r.id)!})),
        };
    }

    /**
     * Pulled at from where it was taken: a handle beside something small stands off the point it moves, and nobody hits one
     * in its middle. Without this the side would jump to the pointer.
     */
    #handleDrag(handle: string, one: EntityRef, e: PlanPointer): Drag | null {
        const by = this.#offBy(handle, one, e), of = (q: PlanPointer): PlanPointer => by ? shifted(q, by) : q, drag = this.#handleDragOf(handle, one, of(e));
        return drag && by ? {...drag, move: q => drag.move(of(q))} : drag;
    }
    #offBy(handle: string, one: EntityRef, e: PlanPointer): Pt | null {
        // on a roof and in a wall the pulls count from the press by themselves
        const s = e.view === '3d' && (one.kind === 'dormer' || one.kind === 'dormerWindow' || one.kind === 'roofWindow' || one.kind === 'opening') ? undefined : this.#handles(one).find(x => x.type === 'handle' && x.id === handle);
        if (s?.type !== 'handle' || s.shape === 'height') return null;
        const doc = this.editor.store.doc, own = levelOf(doc, levelIdOf(doc, one) ?? this.levelId)?.elevation ?? 0, here = levelOf(doc, this.levelId)?.elevation ?? 0;
        const by = sub(e.view === '3d' ? atHeight(e, floorSeen(e, here) + own - here + (s.elevation ?? 0)) : e.p, s.p);
        // farther off it is not a press on that handle that brought us here
        return Math.hypot(by.x, by.y) * e.pxPerM < 60 ? by : null;
    }
    #handleDragOf(handle: string, one: EntityRef, e: PlanPointer): Drag | null {
        const ctx = new Context(this.editor), [what, arg = ''] = handle.split(':');
        const outlined = one as OutlinedRef;
        switch (what) {
            case 'rotate': return dragRotate(ctx, e, one as EntityRef & {kind: 'item' | 'stair'});
            case 'end': return dragCorner(ctx, one.id, arg as 'a' | 'b');
            case 'line': return dragWall(ctx, e, arg || one.id);
            case 'front': return dragFront(ctx, e, one.id);
            case 'back': return dragBack(ctx, e, one.id);
            case 'sill': case 'head': return one.kind === 'dormerWindow' ? dragFrontWindowEdge(ctx, e, one.id, what) : dragWindowEdge(ctx, e, one.id, what);
            case 'foot': return dragFoot(ctx, e, one.id);
            case 'size': if (one.kind === 'stair') return sizeStair(ctx, e, one.id, arg[0] === 'l' ? 'length' : 'width', arg[1] === '+' ? 1 : -1);
                if (one.kind === 'dormerWindow') return sizeFrontWindow(ctx, e, one.id, arg === '+' ? 1 : -1);
                if (one.kind === 'dormer' || one.kind === 'roofWindow') return sizeOnRoof(ctx, e, one as {kind: 'dormer' | 'roofWindow'; id: Id}, arg === '+' ? 1 : -1);
                return one.kind === 'opening' ? sizeOpening(ctx, e, one.id, arg === '+' ? 1 : -1) : sizeItem(ctx, e, one.id, arg[0] as 'w' | 'd', arg[1] === '+' ? 1 : -1);
            case 'vertex': if (one.kind === 'line') return dragLinePoint(ctx, e, one.id, Number(arg));
                return (one.kind === 'roof' ? dragHouseCorner(ctx, e, one.id, Number(arg)) : null) ?? dragVertex(ctx, outlined, Number(arg));
            case 'edge': if (one.kind === 'line') return this.#pieceDrag(ctx, e, one.id, Number(arg));
                return this.#houseSide(ctx, e, one, Number(arg)) ?? dragEdge(ctx, e, outlined, Number(arg));
            case 'spray': return dragSpray(ctx, e, one.id, Number(arg));
            case 'ground': return dragGround(ctx, e, one as {kind: 'spot' | 'landline'; id: Id}, arg ? Number(arg) : undefined);
            case 'pad': return dragPad(ctx, e, one.id);
            case 'bank': return dragBank(ctx, one as PadRef);
            case 'slope': return dragSlopeEnd(ctx, e, one.id, arg as 'low' | 'high');
            case 'base': return dragBase(ctx, e, one.id, arg as 'a' | 'b' | 'both');
            case 'bend': return one.kind === 'wall' ? dragBend(ctx, e, one.id) : dragSideBend(ctx, e, outlined, Number(arg));
            case 'top': return dragStairEnd(ctx, e, one.id);
            case 'ridge': return dragRidge(ctx, e, one.id);
            case 'eave': {
                if (one.kind === 'dormer') return dragDormerEave(ctx, e, one.id);
                const r = ctx.doc.roofs[one.id];
                return r ? dragEaves(ctx, e, one.id, eavePoint(r)) : null;
            }
            default: return null;
        }
    }

    /** A side of a roof that lies on a wall: the wall is what one pulls, with the storeys and the roof. */
    #houseSide(ctx: Context, e: PlanPointer, one: EntityRef, i: number): Drag | null {
        const roof = one.kind === 'roof' ? ctx.doc.roofs[one.id] : undefined, wall = roof && wallUnder(ctx.doc, roof, i);
        if (!roof || !wall) return null;
        const f = roof.footprint, a = f[i]!, b = f[(i + 1) % f.length]!, before = f[(i + f.length - 1) % f.length]!;
        const left = leftOf(norm(sub(b, a))), out = pointInPolygon(add(lerp(a, b, 0.5), mul(left, 0.01)), f) ? mul(left, -1) : left;
        // the neighbour is what gets longer
        const v = sub(a, before), square = Math.abs(dot(norm(v), out)) > 0.999;
        return dragWall(ctx, e, wall.id, square ? {label: t(Math.abs(out.x) > Math.abs(out.y) ? 'hud.width' : 'hud.depth'), value: dist(a, before), out: dot(v, out) > 0 ? out : mul(out, -1), height: eaveHeight(ctx.doc, roof)} : undefined);
    }

    #take(p: Press, e: PlanPointer): void {
        const box = boundsOf([p.e.p, e.p]);
        this.#box = null;
        if (!box) return;
        // to the right: what is inside; to the left: also what is touched — as in every CAD
        const crossing = e.clientX < p.e.clientX;
        const inside = (q: Pt) => q.x >= box.minX && q.x <= box.maxX && q.y >= box.minY && q.y <= box.maxY;
        const doc = this.editor.store.doc, level = this.levelId, refs: EntityRef[] = [];
        const consider = (kind: EntityKind, id: Id) => {
            const pts = outlineOf(doc, {kind, id});
            if (pts.length && !this.editor.held({kind, id}) && (crossing ? touches(pts, kind !== 'wall' && kind !== 'barrier' && kind !== 'line' && kind !== 'landline', box, inside) : pts.every(inside))) refs.push({kind, id});
        };
        for (const [kind, rec] of [['wall', doc.walls], ['item', doc.items], ['stair', doc.stairs], ['zone', doc.zones], ['barrier', doc.barriers], ['line', doc.lines], ['dimension', doc.dimensions]] as const) {
            for (const x of Object.values(rec)) if (x.levelId === level && !x.locked && (kind !== 'item' || this.editor.shows(doc.items[x.id]!)) && (kind !== 'line' || this.editor.showsLine(doc.lines[x.id]!)) && (!x.hidden || (e.view === '2d' && isOff(doc, {kind, id: x.id})))) consider(kind, x.id);
        }
        for (const o of Object.values(doc.openings)) if (doc.walls[o.wallId]?.levelId === level) consider('opening', o.id);
        if (this.editor.terrainShown) for (const [kind, rec] of [['spot', doc.spots], ['landline', doc.landlines]] as const) for (const x of Object.values(rec)) if (!x.locked) consider(kind, x.id);
        // the area under everything is not what somebody meant who caught other things too
        const things = refs.filter(r => r.kind !== 'zone');
        const got = things.length ? things : refs;
        this.editor.store.select(e.shift ? [...this.#selection, ...got.filter(r => !this.editor.store.isSelected(r.kind, r.id))] : got);
    }

    override cancel(): boolean {
        this.#endNudge();
        if (this.#press) {
            this.live.cancel();
            this.#press = null;
            this.#box = null;
            return true;
        }
        if (this.#edit) {
            this.#edit = null;
            return true;
        }
        this.#after = null;
        if (!this.#selection.length) return false;
        this.editor.store.select([]);
        return true;
    }

    // ── keys ────────────────────────────────────────────────────────────────

    key(e: KeyboardEvent): boolean {
        if (e.ctrlKey || e.metaKey) {
            // undo must see a finished step
            this.#endNudge();
            return false;
        }
        const arrow = ({ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]} as Record<string, [number, number]>)[e.key];
        const refs = this.#selection.filter(r => !this.#locked(r));
        if (arrow && refs.length && !this.#press) {
            const step = e.shiftKey ? TUNE.nudgeBig : TUNE.nudge;
            this.#nudgeBy(refs, {x: arrow[0] * step, y: arrow[1] * step});
            return true;
        }
        if (!arrow) this.#endNudge();
        const one = refs.length === 1 ? refs[0]! : null;
        // R turns what is selected; with nothing to turn it draws a room
        if (e.key.toLowerCase() === 'r' && !this.#selection.length && !e.altKey && !e.shiftKey && !this.editor.locked) {
            this.editor.setTool('room', {shape: 'rect'});
            return true;
        }
        if (e.key.toLowerCase() === 'f' && one?.kind === 'opening') {
            this.editor.store.update(t('drag.flip'), d => {
                const o = d.openings[one.id]!;
                if (e.shiftKey) o.flipSide = !o.flipSide;
                else o.flipHinge = !o.flipHinge;
            });
            return true;
        }
        // as while it is being set down (tools/stair.ts)
        if (e.key.toLowerCase() === 'f' && !e.shiftKey && one?.kind === 'stair') {
            this.editor.store.update(t('drag.flip'), d => void Object.assign(d.stairs[one.id]!, flipStair(this.editor.store.doc.stairs[one.id]!)));
            return true;
        }
        return false;
    }

    #nudgeBy(refs: EntityRef[], v: Pt): void {
        const line = refs.length === 1 && refs[0]!.kind === 'wall';
        if (!this.#nudge || !this.live.on) {
            this.live.begin(t('drag.move'));
            this.#nudge = {timer: setTimeout(() => {}, 0), by: {x: 0, y: 0}, refs, doc: this.editor.store.doc};
        }
        const n = this.#nudge;
        clearTimeout(n.timer);
        n.timer = setTimeout(() => this.#endNudge(), NUDGE_REST);
        n.by = add(n.by, v);
        this.live.preview(d => {
            const w = line ? d.walls[n.refs[0]!.id] : undefined;
            if (w) moveWallLine(d, [w.id], dot(n.by, leftOf(norm(sub(w.b, w.a)))));
            else {
                translate(d, n.refs, n.by);
                carry(n.doc, d, n.refs);
            }
        });
    }
    #endNudge(): void {
        if (!this.#nudge) return;
        clearTimeout(this.#nudge.timer);
        this.#nudge = null;
        this.live.commit();
    }

    // ── what is shown ───────────────────────────────────────────────────────

    get #measures(): Measure[] {
        const r = this.#one;
        // a picture that is done with is only looked through: its width across the drawing would be in the way
        if (!r || (r.kind === 'underlay' && this.#locked(r))) return [];
        const all = measuresOf(this.editor.store.doc, r);
        // the drawing shows what one builds with; the panel has the rest
        if (r.kind === 'wall') return all.filter(m => m.id !== 'thickness' && !(m.id.startsWith('base') && m.value < 1e-3));
        // that it stands on the floor and touches the wall one sees, and which way it looks
        if (r.kind === 'item' || r.kind === 'stair') return all.filter(m => m.id !== 'rotation' && !((m.id === 'elevation' || m.distance) && Math.abs(m.value) < 1e-3));
        // a door begins at the floor: that is no number
        if (r.kind === 'opening') return all.filter(m => m.id !== 'sill' || m.value > 1e-3);
        if (r.kind === 'zone') {
            // its length stands at its side already, and one number for the rise is enough
            const run = all.find(m => m.id === 'run')?.value ?? 0, twice = all.some(m => m.id.startsWith('edge-') && Math.abs(m.value - run) < 5e-4);
            return all.filter(m => m.id !== 'pitch' && !(m.id === 'run' && twice) && !(m.id === 'cross' && !m.value));
        }
        if (r.kind !== 'roof') return all;
        const lengths = all.filter(m => m.id.startsWith('edge-')), nr = (m: Measure) => Number(m.id.slice(5));
        // both sides of a rectangle have one length
        const twice = new Set(lengths.length === 4 ? lengths.filter(m => lengths.some(x => nr(m) - nr(x) === 2 && Math.abs(x.value - m.value) < 1e-4)) : []);
        return all.filter(m => !m.id.startsWith('overhang') && m.id !== 'eave' && !twice.has(m));
    }

    override hud(): Hud | null {
        const drag = this.#press?.drag;
        if (drag) {
            return {
                fields: drag.fields?.() ?? [], note: drag.note?.() ?? '',
                set: (id, v) => {
                    drag.set?.(id, v);
                    this.live.preview(drag.recipe);
                },
                done: () => {
                    this.#press = null;
                    this.live.commit();
                },
            };
        }
        if (this.#edit) {
            // two at once when the number that was clicked is both: "2,96 × 1,62"
            const {ref, id, at} = this.#edit, all = measuresOf(this.editor.store.doc, ref);
            const ms = id.split('+').flatMap(k => all.find(x => x.id === k) ?? []);
            if (!ms.length) return null;
            return {
                fields: ms.map(m => ({id: m.id, label: t(m.label), value: m.value, unit: m.unit})), edit: ms[0]!.id, at,
                set: (k, v) => {
                    if (offerNear(this.editor, ref, k, v)) return 'offered';
                    this.editor.store.update(t('drag.measure'), d => void ms.find(m => m.id === k)?.set(d, v));
                },
                done: () => { this.#edit = null; },
                cancel: () => { this.#edit = null; },
            };
        }
        const after = this.#correctable;
        if (after) {
            return {
                quiet: true, fields: after.drag.fields!(),
                set: (id, v) => {
                    const s = this.editor.store;
                    if (s.undoLabel !== after.drag.label) return;
                    s.undo();
                    after.drag.set?.(id, v);
                    s.update(after.drag.label, after.drag.recipe);
                    after.doc = s.doc;
                    after.until = Date.now() + TUNE.typeAfterDrag;
                },
                done: () => { this.#after = null; },
            };
        }
        return null;
    }

    override overlay(): OverlayShape[] {
        const shapes = this.#shapes(), doc = this.editor.store.doc, s = this.#selection;
        // what is not in the 3D picture has no handles and no measures there
        if (this.#box || !s.length || !s.every(r => isOff(doc, r))) return shapes;
        return shapes.filter(x => x.view !== '3d').map(x => ({...x, view: '2d'}));
    }
    /** From which height to which a line goes where it goes up: under the pointer, as the plan leaves it out where many stand side by side. */
    #risers(): OverlayShape[] {
        const {store} = this.editor, h = store.hover, l = h?.kind === 'line' ? store.doc.lines[h.id] : undefined;
        if (!l || this.#press || l.levelId !== this.levelId || store.isSelected('line', l.id)) return [];
        const up = uprights(l), many = up.length ? crowded(onLevel(store.doc.lines, this.levelId).filter(x => !x.hidden && this.editor.showsLine(x))) : null;
        return up.filter((_, i) => many!.has(`${l.id}:${i}`)).map(u => ({type: 'label', p: add(u.p, {x: 0, y: this.#px(22)}), text: `${fmtLength(u.from)} → ${fmtLength(u.to)}`, style: 'accent', view: '2d'}));
    }
    #shapes(): OverlayShape[] {
        return [...this.#risers(), ...this.#inHand()];
    }
    #inHand(): OverlayShape[] {
        const drag = this.#press?.drag;
        if (drag) return drag.guides?.() ?? [];
        if (this.#box) {
            const {a, b} = this.#box, c = [a, {x: b.x, y: a.y}, b, {x: a.x, y: b.y}];
            return [{type: 'area', points: c, style: 'preview'}, {type: 'line', points: c, closed: true, style: 'accent', width: 1}];
        }
        const one = this.#one;
        if (!one) return [];
        // heights count from the thing's own storey, which need not be the one that is shown
        const doc = this.editor.store.doc, own = levelIdOf(doc, one), lift = (levelOf(doc, own ?? this.levelId)?.elevation ?? 0) - (levelOf(doc, this.levelId)?.elevation ?? 0);
        const lifted = (s: OverlayShape): OverlayShape => ({
            ...s, elevation: (s.elevation ?? 0) + lift, ...('elevationB' in s && s.elevationB !== undefined ? {elevationB: s.elevationB + lift} : {}),
        });
        const measures = [...this.#measures], laid = one.kind === 'line' ? doc.lines[one.id] : undefined, rank = ranks(one, measures, !!laid && laid.points.every((_, i) => onGround(doc, laid, i) || atThing(laid, i)));
        // the pointer is on its row in the panel: here it is, even if the drawing does without it otherwise
        const {hover} = this.editor.store, row = hover?.kind === one.kind && hover.id === one.id && hover.part?.startsWith('measure:') ? hover.part.slice(8) : null;
        if (row && !measures.some(m => m.id === row)) measures.push(...measuresOf(doc, one).filter(m => m.id === row));
        const w = measures.find(m => m.id === 'width'), h = measures.find(m => m.id === 'depth');
        const pair = one.kind === 'item' && w && h ? {id: 'm:width+depth', text: `${shown(w).replace(/\sm$/, '')} × ${shown(h)}`} : null;
        const across = one.kind === 'item' ? doc.items[one.id]! : null;
        // on a plan nobody looks for the height of a door
        const door = one.kind === 'opening' && doc.openings[one.id]?.kind === 'door';
        // up a slope the opposite side is at another height
        const leans = h?.elevationB !== undefined;
        // and the side of a roof whose row it is on
        const roof = one.kind === 'roof' && hover?.id === one.id && hover.part?.startsWith('edge-') ? doc.roofs[one.id] : undefined, side = Number(hover?.part?.slice(5));
        const a = roof?.footprint[side], b = roof?.footprint[(side + 1) % roof.footprint.length];
        const lit: OverlayShape[] = roof && a && b ? [{type: 'line', points: [a, b], width: 5, style: 'accent', elevation: roof.eave}] : [];
        // the plan draws the windows of a dormer while it is in hand: there they can be taken
        const face = one.kind === 'dormer' ? dormerFace(doc, one.id) : one.kind === 'dormerWindow' ? dormerFace(doc, one.id.slice(0, one.id.lastIndexOf(':'))) : null;
        return [...lit, ...(face ? frontWindows(face, 0) : []), ...beamsAt(doc, one.kind === 'item' ? doc.items[one.id] : undefined), ...(one.kind === 'item' ? sprayShapes(doc, doc.items[one.id]!) : []), ...(one.kind === 'item' ? cableShapes(doc, doc.items[one.id], levelOf(doc, own ?? this.levelId)?.elevation ?? 0) : []), ...(this.#locked(one) ? [] : this.#handles(one)), ...measures.map(m => ({
            rank: rank(m), ...(m.id === row ? {lit: true} : {}), ...(pair && (m === w || m === h) ? {pair, ...(leans ? {} : {other: opposite(m, across!)})} : {}),
            type: 'dimension' as const, id: `m:${m.id}`, editable: true, a: m.a, b: m.b, style: 'measure' as const,
            offset: m.offset, ...(m.elevation !== undefined ? {elevation: m.elevation} : {}),
            ...(m.elevationB !== undefined ? {elevationB: m.elevationB} : {}), text: shown(m), ...(m.kind === 'upright' && (one.kind === 'roof' || door) ? {view: '3d' as const} : {}),
        }))].map(lifted);
    }

    subject(): ReturnType<NonNullable<Tool['subject']>> {
        const one = this.#one, doc = this.editor.store.doc;
        // a room is all floor: its numbers may lie on it; a pipe has no body its numbers could be behind
        if (!one || one.kind === 'room' || one.kind === 'line' || one.kind === 'underlay' || this.#press?.drag) return null;
        const own = levelOf(doc, levelIdOf(doc, one) ?? this.levelId), lift = (own?.elevation ?? 0) - (levelOf(doc, this.levelId)?.elevation ?? 0);
        if (one.kind === 'dormer' || one.kind === 'dormerWindow' || one.kind === 'roofWindow') {
            const body = one.kind === 'dormerWindow' ? frontWindowBody(doc, one.id) : onRoofBody(doc, {kind: one.kind, id: one.id});
            return body && {...body, elevation: body.elevation + lift};
        }
        let outline = outlineOf(doc, one), elevation = 0, height = 0;
        const thick = (w: number) => {
            const [a, b] = outline;
            if (!a || !b || dist(a, b) < 1e-6) return;
            const n = mul(leftOf(norm(sub(b, a))), w / 2);
            outline = [add(a, n), add(b, n), sub(b, n), sub(a, n)];
        };
        if (one.kind === 'item') ({elevation, h: height} = doc.items[one.id]!);
        else if (one.kind === 'wall') {
            const w = doc.walls[one.id]!;
            thick(w.thickness);
            height = w.height ?? own?.height ?? 0;
        } else if (one.kind === 'opening') {
            const o = doc.openings[one.id]!;
            thick(doc.walls[o.wallId]?.thickness ?? 0.2);
            elevation = o.sill;
            ({height} = o);
        } else if (one.kind === 'barrier') {
            // a straight one is a mere line
            const b = doc.barriers[one.id]!;
            if (outline.length === 2) thick(b.kind === 'wall' ? wallThickness(b) : 0.1);
            ({elevation, height} = b);
        } else if (one.kind === 'roof') elevation = doc.roofs[one.id]!.eave;
        return outline.length > 2 ? {outline, elevation: elevation + lift, height} : null;
    }

    #handles(r: EntityRef): OverlayShape[] {
        const doc = this.editor.store.doc, out: OverlayShape[] = [], below = levelOf(doc, this.levelId)?.elevation ?? 0;
        const handle = (id: string, p: Pt, shape: 'corner' | 'edge' | 'rotate' | 'move', angle?: number, title?: string) =>
            void out.push({type: 'handle', id, p, shape, style: 'accent', ...(angle !== undefined ? {angle} : {}), ...(title ? {title: t(title)} : {})});
        switch (r.kind) {
            case 'item': {
                const i = doc.items[r.id]!, type = itemType(i.type);
                const at = (x: number, y: number) => add(i, rotate({x, y}, i.rotation));
                if (type?.resize?.w ?? true) for (const s of [1, -1] as const) handle(`size:w${s > 0 ? '+' : '-'}`, at(s * i.w / 2, 0), 'edge', i.rotation + 90, 'drag.size');
                if (type?.resize?.d ?? true) for (const s of [1, -1] as const) handle(`size:d${s > 0 ? '+' : '-'}`, at(0, s * i.d / 2), 'edge', i.rotation, 'drag.size');
                const roof = type?.onRoof ? gripPlane(doc, i) : null;
                // on a slope the roof says which way it points
                if (!roof?.sloping) handle('rotate', at(0, i.d / 2 + this.#px(30)), 'rotate', i.rotation, 'drag.rotate');
                const base = levelOf(doc, i.levelId)?.elevation ?? 0;
                // on the roof, or at the thing itself: a lamp hangs, a wall unit is not down on the floor
                for (const s of out) if (s.type === 'handle') s.elevation = roof ? planeAt(roof.plane, s.p) - base : i.elevation;
                out.push(...plugHandles(i), ...gateHandles(doc, i), ...sprayHandles(doc, i));
                break;
            }
            case 'wall': {
                const w = doc.walls[r.id]!, a = angleOf(sub(w.b, w.a));
                handle('end:a', w.a, 'corner', a, 'drag.corner');
                handle('end:b', w.b, 'corner', a, 'drag.corner');
                if (!w.sagitta) handle('line', lerp(w.a, w.b, 0.5), 'edge', a, 'drag.wall');
                // beside the middle, so that both can be had
                handle('bend', w.sagitta ? bendPoint(w) : lerp(w.a, w.b, 0.72), 'move', a, 'drag.bend');
                if (hangs(w)) for (const [k, q] of [['a', 0], ['both', 0.5], ['b', 1]] as const) {
                    out.push({type: 'handle', id: `base:${k}`, p: lerp(w.a, w.b, q), shape: 'height', style: 'accent', view: '3d', elevation: footAt(w, q), title: t('drag.base')});
                }
                break;
            }
            case 'room': {
                const room = doc.rooms[r.id]!;
                // the floor of a cut in a slope has the cut's own
                if (room.terrace?.dormerId) break;
                if (!room.auto) {
                    this.#outline(r as OutlinedRef, handle);
                    break;
                }
                // pulling at a room's side moves the wall there
                room.polygon.forEach((p, i) => {
                    const q = room.polygon[(i + 1) % room.polygon.length]!, mid = lerp(p, q, 0.5);
                    if (dist(p, q) < 0.4) return;
                    const left = leftOf(norm(sub(q, p))), out1 = pointInPolygon(add(mid, mul(left, 0.01)), room.polygon) ? mul(left, -1) : left;
                    const wall = Object.values(doc.walls).find(w => w.levelId === room.levelId && !w.sagitta && nearLine(add(mid, mul(out1, w.thickness / 2)), w.a, w.b));
                    if (wall) handle(`line:${wall.id}`, mid, 'edge', angleOf(sub(q, p)), 'drag.wall');
                });
                break;
            }
            case 'opening': {
                const o = doc.openings[r.id]!, w = doc.walls[o.wallId];
                if (!w) break;
                const place = openingPlace(o, w), a = angleOf(place.dir);
                for (const s of [1, -1] as const) handle(`size:${s > 0 ? '+' : '-'}`, add(place.p, mul(place.dir, s * o.width / 2)), 'edge', a + 90, 'drag.size');
                break;
            }
            case 'stair': {
                const s = doc.stairs[r.id]!;
                if (isFolding(s)) {
                    const q = hatchPlace(s), at = (x: number, y: number) => add(q.c, rotate({x, y: -y}, q.rotation));
                    // beyond the end where the lid hangs: the foot is at the other one
                    handle('rotate', at(0, q.length / 2 + this.#px(34)), 'rotate', q.rotation, 'drag.rotate');
                    for (const k of [1, -1] as const) {
                        handle(`size:l${k > 0 ? '+' : '-'}`, at(k > 0 ? 0 : q.width * 0.3, k * q.length / 2), 'edge', q.rotation, 'drag.size');
                        handle(`size:w${k > 0 ? '+' : '-'}`, at(k * q.width / 2, 0), 'edge', q.rotation + 90, 'drag.size');
                    }
                    for (const x of out) x.elevation = clearOf(doc, s.levelId);
                    handle('foot', {x: s.x, y: s.y}, 'corner', q.rotation, 'measure.reach');
                    break;
                }
                handle('rotate', add(s, rotate({x: 0, y: this.#px(34)}, s.rotation)), 'rotate', s.rotation, 'drag.rotate');
                const strip = stairStrip(s);
                if (strip && (strip.bottom !== 'straight' || strip.top !== 'straight')) {
                    // a rectangle is pulled at its four sides, like furniture
                    const at = (x: number, y: number) => add(strip.start, rotate({x, y: -y}, strip.rotation));
                    for (const k of [1, -1] as const) {
                        handle(`size:l${k > 0 ? '+' : '-'}`, at(0, k > 0 ? strip.length : 0), 'edge', strip.rotation, 'drag.size');
                        handle(`size:w${k > 0 ? '+' : '-'}`, at(k * strip.width / 2, strip.length / 2), 'edge', strip.rotation + 90, 'drag.size');
                    }
                } else handle('top', stairEnd(doc, r.id), 'corner', s.rotation, 'drag.size');
                break;
            }
            case 'roof': {
                const roof = doc.roofs[r.id]!, ridge = ridgeOf(roof);
                this.#outline(r as OutlinedRef, handle);
                // they stand at the eaves
                for (const s of out) s.elevation = roof.eave;
                out.push({type: 'handle', id: 'eave', p: eavePoint(roof), shape: 'height', style: 'accent', view: '3d', elevation: roof.eave, title: t('drag.eave')});
                if (ridge && ridge.height - roof.eave > 0.05) {
                    out.push({type: 'handle', id: 'ridge', p: ridge.p, shape: 'height', style: 'accent', view: '3d', elevation: ridge.height, title: t('drag.ridge')});
                }
                break;
            }
            case 'dormerWindow': return frontWindowHandles(doc, r.id);
            case 'dormer': case 'roofWindow': return onRoofHandles(doc, {kind: r.kind, id: r.id});
            case 'zone': {
                const z = doc.zones[r.id]!;
                this.#outline(r as OutlinedRef, handle);
                out.push(...padHandles(doc, {kind: 'zone', id: r.id}, below));
                if (!isSloped(z) || z.lie === 'level') break;
                // they lie on the slope, and its two ends can be lifted
                const plane = slopePlane(z, zoneBase(doc, z) - (levelOf(doc, z.levelId)?.elevation ?? 0)), ends = slopeEnds(z);
                for (const s of out) if (s.type === 'handle') s.elevation = heightOn(plane, s.p);
                for (const end of ['low', 'high'] as const) {
                    // beside the middle, where the handle of the side is
                    const f = slopeFrame(z), p = add(ends[end], mul(f.right, f.half * 0.4));
                    out.push({type: 'handle', id: `slope:${end}`, p, shape: 'height', style: 'accent', view: '3d', elevation: heightOn(plane, p), title: t('drag.slope')});
                }
                break;
            }
            case 'barrier': this.#outline(r as OutlinedRef, handle); break;
            case 'spot': {
                const s = doc.spots[r.id]!;
                out.push({type: 'point', p: s.at, mark: 'ring', style: 'accent', elevation: s.z - below});
                out.push({type: 'handle', id: 'ground', p: s.at, shape: 'height', style: 'accent', view: '3d', elevation: s.z - below, title: t('drag.ground')});
                break;
            }
            case 'landline': {
                const {points} = doc.landlines[r.id]!;
                this.#outline(r as OutlinedRef, handle);
                out.push(...padHandles(doc, {kind: 'landline', id: r.id}, below));
                for (const s of out) if (s.type === 'handle') s.elevation = groundHeight(doc, s.p) - below;
                // one height for all of it is pulled at one place, an edge at each corner
                if (isContour(doc.landlines[r.id]!)) { const p = lerp(points[0]!, points[1]!, 0.3); out.push({type: 'handle', id: 'ground', p, shape: 'height', style: 'accent', view: '3d', elevation: points[0]!.z - below, title: t('drag.ground')}); }
                else points.forEach((p, i) => out.push({type: 'handle', id: `ground:${i}`, p, shape: 'height', style: 'accent', view: '3d', elevation: p.z - below, title: t('drag.ground')}));
                break;
            }
            case 'line': {
                const l = doc.lines[r.id]!, {points} = l, end = points.length - 1;
                points.forEach((p, i) => {
                    const [lo, hi] = stackOf(points, i), at = {type: 'handle' as const, style: 'accent' as const, id: `vertex:${i}`, p, shape: 'corner' as const, elevation: p.z, title: t(i === 0 || i === end ? 'drag.line.end' : 'drag.corner')};
                    // on the plan what goes straight up is one point: the end of the line, if it is among them
                    const only = hi === end && end > 0 ? end : lo;
                    out.push(lo === hi ? at : i === only ? at : {...at, view: '3d'});
                    const q = points[i + 1];
                    if (!q || l.kind === 'radio' || Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < this.#px(70)) return;
                    // what is at a thing cannot be moved off it, but on a wall it can go up and down
                    const held = atThing(l, i) || atThing(l, i + 1);
                    if (isUpright(p, q)) {
                        const [a, b] = stackOf(points, i);
                        if (!atThing(l, a) && !atThing(l, b)) out.push({type: 'handle', style: 'accent', id: `edge:${i}`, p, shape: 'edge', angle: angleOf(faceOf(doc, l.levelId, p, l.diameter)?.dir ?? {x: 1, y: 0}) + 90, elevation: (p.z + q.z) / 2, title: t('drag.line.piece'), view: '3d'});
                        return;
                    }
                    if (held && !faceOf(doc, l.levelId, lerp(p, q, 0.5), l.diameter)) return;
                    out.push({...(held ? {view: '3d' as const} : {}), type: 'handle', style: 'accent', id: `edge:${i}`, p: lerp(p, q, 0.5), shape: 'edge', angle: angleOf(sub(q, p)), elevation: (p.z + q.z) / 2, title: t('drag.line.piece')});
                });
            }
        }
        return out;
    }
    #px(n: number): number {
        return n / (this.last?.pxPerM ?? 60);
    }
    #outline(r: OutlinedRef, handle: (id: string, p: Pt, shape: 'corner' | 'edge' | 'move', angle?: number, title?: string) => void): void {
        const pts = pointsOf(this.editor.store.doc, r);
        const closed = isRing(this.editor.store.doc, r);
        pts.forEach((p, i) => {
            const q = pts[i + 1] ?? (closed ? pts[0] : undefined), bends = r.kind === 'zone' || r.kind === 'barrier';
            handle(`vertex:${i}`, p, 'corner', undefined, 'drag.corner');
            if (q && p.bulge) return handle(`bend:${i}`, middleOf(pts, i), 'move', angleOf(sub(q, p)), 'drag.side.bend');
            // beside the middle, so that both can be had
            if (q && bends && dist(p, q) > this.#px(110)) handle(`bend:${i}`, lerp(p, q, 0.72), 'move', angleOf(sub(q, p)), 'drag.side.bend');
            if (q && dist(p, q) > this.#px(50)) handle(`edge:${i}`, lerp(p, q, 0.5), 'edge', angleOf(sub(q, p)), 'drag.edge');
        });
    }

    /** On a corner of an area or a fence: it is rounded, or sharp again. On one of its sides: a corner more. */
    doubleClick(e: PlanPointer): void {
        const one = this.#one, doc = this.editor.store.doc;
        if (!one || (one.kind !== 'zone' && one.kind !== 'barrier') || this.#locked(one)) return;
        const thing = one.kind === 'zone' ? doc.zones[one.id]! : doc.barriers[one.id]!, nodes = nodesOf(thing), closed = isRing(doc, one as OutlinedRef), near = 12 / e.pxPerM, N = nodes.length;
        const put = (key: string, next: ShapeNode[]): void => this.editor.store.update(t(key), d => putNodes(one.kind === 'zone' ? d.zones[one.id]! : d.barriers[one.id]!, next));
        const k = nodes.findIndex(n => dist(n, e.p) < near), p = nodes[k - 1] ?? (closed ? nodes[N - 1] : undefined), n = nodes[k], q = nodes[k + 1] ?? (closed ? nodes[0] : undefined);
        if (n && p && q) return n.radius ? put('drag.corner.sharp', nodes.map(({radius, ...m}, i) => (i === k ? m : {...m, ...(radius ? {radius} : {})})))
            : put('drag.corner.round', nodes.map((m, i) => (i === k ? {...m, radius: Math.max(0.1, Math.min(1, Math.round(Math.min(dist(p, n), dist(n, q)) * 4) / 10))} : m)));
        if (n) return;
        const i = nodes.findIndex((a, j) => { const b = nodes[j + 1] ?? (closed ? nodes[0] : undefined); return b && !a.bulge && nearestOnSegment(e.p, a, b).d < near; });
        if (i >= 0) put('drag.corner.more', nodes.toSpliced(i + 1, 0, roundPt(nearestOnSegment(e.p, nodes[i]!, nodes[(i + 1) % N]!).p)));
    }

    override hint(): string {
        const s = this.#selection;
        if (this.#correctable && !this.live.on) return t('tool.select.hint.correct');
        if (!s.length) {
            const {lastPointer, settings} = this.editor;
            const in3d = (lastPointer?.view ?? (settings.layout === '3d' ? '3d' : '2d')) === '3d';
            if (this.editor.lock === 'all') return t(in3d ? 'tool.select.hint.all.3d' : 'tool.select.hint.all');
            if (this.editor.locked) return t('tool.select.hint.held');
            return t(in3d ? 'tool.select.hint.3d' : 'tool.select.hint');
        }
        if (s.length > 1) return t('tool.select.hint.many', {n: s.length});
        const k = s[0]!.kind;
        if (this.editor.held(s[0]!)) return t('tool.select.hint.held.one');
        if (k === 'underlay' && this.#locked(s[0]!)) return t('tool.select.hint.underlay');
        if (k === 'line') return t(this.editor.store.doc.lines[s[0]!.id]?.kind === 'radio' ? 'tool.select.hint.radio' : (this.editor.lastPointer?.view ?? '2d') === '3d' ? 'tool.select.hint.line.3d' : 'tool.select.hint.line');
        return t(k === 'wall' || k === 'item' || k === 'opening' || k === 'dormerWindow' ? `tool.select.hint.${k}` : 'tool.select.hint.one');
    }
}

/** The same pointer a step beside: every level plane is met that much beside. */
const shifted = (e: PlanPointer, by: Pt): PlanPointer => ({
    ...e, p: sub(e.p, by), ...(e.world ? {world: [e.world[0] - by.x, e.world[1], e.world[2] - by.y]} : {}),
    ...(e.ray ? {ray: {origin: [e.ray.origin[0] - by.x, e.ray.origin[1], e.ray.origin[2] - by.y], dir: e.ray.dir}} : {}),
});

/** The place on a line that is nearest to the ray, along its stored points. */
function onRay(l: Line, ray: NonNullable<PlanPointer['ray']>, floor: number): ReturnType<typeof nearestInSpace> {
    const {origin: o, dir: d} = ray, u = 1 / Math.hypot(...d), at = (k: number) => ({x: o[0] + d[0] * u * k, y: o[2] + d[2] * u * k, z: o[1] + d[1] * u * k - floor});
    let best = nearestInSpace(l, at(0)), k = 0;
    // from the point on the line back to the ray and again: that closes in on where the two are nearest
    for (let i = 0; i < 40; i++) {
        const {p} = best, next = ((p.x - o[0]) * d[0] + (p.z + floor - o[1]) * d[1] + (p.y - o[2]) * d[2]) * u;
        if (Math.abs(next - k) < 1e-5) break;
        best = nearestInSpace(l, at(k = next));
    }
    return best;
}

function nearLine(p: Pt, a: Pt, b: Pt): boolean {
    const d = norm(sub(b, a)), v = sub(p, a), t0 = dot(v, d);
    return Math.abs(dot(v, leftOf(d))) < 0.01 && t0 > -0.01 && t0 < dist(a, b) + 0.01;
}

function touches(pts: readonly Pt[], closed: boolean, b: {minX: number; minY: number; maxX: number; maxY: number}, inside: (p: Pt) => boolean): boolean {
    if (pts.some(inside)) return true;
    const c = [{x: b.minX, y: b.minY}, {x: b.maxX, y: b.minY}, {x: b.maxX, y: b.maxY}, {x: b.minX, y: b.maxY}];
    for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) {
        const p = pts[i]!, q = pts[(i + 1) % pts.length]!;
        for (let k = 0; k < 4; k++) if (crosses(p, q, c[k]!, c[(k + 1) % 4]!)) return true;
    }
    return closed && pts.length > 2 && pointInPolygon(c[0]!, pts);
}
function crosses(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
    const side = (p: Pt, q: Pt, r: Pt) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
    return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
}

/** In 3D an opening remembers from which side one looked at it: left and right of it are as seen from there, not as on the plan. */
function seenFrom(doc: HomeDoc, ref: EntityRef, e: PlanPointer): EntityRef {
    // on the plan `part` is only the nearer half of a wall; in 3D it is the face one sees and means
    if (ref.kind === 'wall') return e.view === '3d' && (ref.part === 'left' || ref.part === 'right') ? {...ref, from: ref.part} : ref;
    const w = ref.kind === 'opening' ? doc.walls[doc.openings[ref.id]?.wallId ?? ''] : undefined;
    if (!w || !e.ray) return ref;
    return {...ref, from: dot({x: -e.ray.dir[0], y: -e.ray.dir[2]}, leftOf(norm(sub(w.b, w.a)))) >= 0 ? 'left' : 'right'};
}

/** where the handle for the eaves stands: on a sloping side, off its middle */
function eavePoint(roof: Roof): Pt {
    const i = Math.max(0, roof.edges.findIndex(e => e.type !== 'gable')), n = roof.footprint.length;
    return lerp(roof.footprint[i]!, roof.footprint[(i + 1) % n]!, 0.75);
}

const shown = (m: Measure): string => m.unit === 'm' ? `${showMeasure(m.value, 'm', language())} m` : `${(Math.round(m.value * 10) / 10).toLocaleString(language())}${m.unit === '%' ? ' ' : ''}${m.unit}`;

/** The numbers one builds with come first; see `rank` of the overlay's dimension. */
function ranks(one: EntityRef, all: readonly Measure[], laid = false): (m: Measure) => 0 | 1 | 2 {
    const value = (id: string) => all.find(m => m.id === id)?.value ?? Infinity;
    // of two opposite distances the shorter one: that is the wall it belongs to
    const far = new Set(one.kind === 'item' || one.kind === 'stair' ? [['dist-left', 'dist-right'], ['dist-back', 'dist-front']].map(([a, b]) => value(a!) <= value(b!) ? b! : a!) : []);
    // a line: how long its pieces are, and each height once; what lies on the ground needs none
    const heights = new Set<number>(), line = (m: Measure): 0 | 1 | 2 => {
        if (m.id.startsWith('edge-')) return m.kind === 'upright' || all.length > 24 ? 1 : 0;
        if (/^(side|under)-/.test(m.id)) return 1;
        // what lies on the floor says so itself
        if (laid || heights.has(m.value) || (m.value >= 0 && m.value < 0.03)) return 2;
        heights.add(m.value);
        return 0;
    };
    return m => {
        if (one.kind === 'roof') return m.kind === 'angle' ? 0 : 1;
        if (m.id === 'rise') return 0;
        if (one.kind === 'line') return line(m);
        if (one.kind === 'zone' || one.kind === 'barrier') return m.id === 'height' && Math.abs(m.value) < 0.005 ? 2 : 1;
        if (m.id === 'dist-screen') return 0;
        if (m.kind === 'count') return 2;
        if (m.kind === 'upright') return one.kind === 'item' && m.id === 'elevation' ? 0 : 1;
        return far.has(m.id) ? 2 : m.distance || m.id === 'length-out' ? 1 : 0;
    };
}
/** Width and depth stand at two sides of a thing; the same at the other two. */
function opposite(m: Measure, i: {x: number; y: number}): {a: Pt; b: Pt; offset: number} {
    const mid = lerp(m.a, m.b, 0.5), by = mul(sub(i, mid), 2);
    return {a: add(m.a, by), b: add(m.b, by), offset: -m.offset};
}
