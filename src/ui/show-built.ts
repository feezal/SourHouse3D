// "Show it in 3D" after the assistant has built something: what is there to be seen? A house with a roof from outside, a room from above, cut open.
import type {Editor} from '../app/editor.ts';
import {groundRoofs} from '../geom/ground-roofs.ts';
import {pointInPolygon} from '../geom/vec.ts';
import {goToStorey} from '../model/actions.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import {showWholeHouse} from './actions.ts';

export type View = {whole: true} | {whole: false; levelId?: Id; roomId?: Id};

/** `before`: the house without what was built; null = nobody knows any more. */
export function viewOf(doc: HomeDoc, before: HomeDoc | null): View {
    const news = <T extends {id: Id}>(now: Record<Id, T>, was: Record<Id, T> | undefined): T[] => Object.values(now).filter(x => was?.[x.id] !== x);
    const storeys = new Set(Object.values(doc.walls).map(w => w.levelId)).size;
    // without a roof or another storey over it the storey cut open is the whole house, and one sees into it
    const covered = Object.keys(doc.roofs).length > groundRoofs(doc).size || storeys > 1;
    if (covered && (!before || news(doc.roofs, before.roofs).length || news(doc.walls, before.walls).some(w => isOutside(doc, w.id)))) return {whole: true};
    if (!before) return {whole: false};
    const room = Object.values(doc.rooms).find(r => !before.rooms[r.id]), thing = news(doc.items, before.items)[0];
    const around = room ?? (thing && Object.values(doc.rooms).find(r => r.levelId === thing.levelId && pointInPolygon({x: thing.x, y: thing.y}, r.polygon)));
    const levelId = around?.levelId ?? thing?.levelId ?? news(doc.walls, before.walls)[0]?.levelId;
    return {whole: false, ...(levelId ? {levelId} : {}), ...(around ? {roomId: around.id} : {})};
}
/** no room on one of its sides */
function isOutside(doc: HomeDoc, wallId: Id): boolean {
    const w = doc.walls[wallId]!, dx = w.b.x - w.a.x, dy = w.b.y - w.a.y, l = Math.hypot(dx, dy) || 1, off = w.thickness / 2 + 0.1;
    const rooms = Object.values(doc.rooms).filter(r => r.auto && r.levelId === w.levelId);
    const near = (side: 1 | -1) => [0.25, 0.5, 0.75].some(k => rooms.some(r => pointInPolygon({x: w.a.x + dx * k + side * off * dy / l, y: w.a.y + dy * k - side * off * dx / l}, r.polygon)));
    return !near(1) || !near(-1);
}

/** The 3D view is on the screen already. `steps`: how many steps to undo were made, 0 = they are not the last ones any more. */
export function showBuilt(editor: Editor, steps: number): void {
    const {store} = editor, before = steps ? store.steps(steps)[0]?.doc ?? null : null, view = viewOf(store.doc, before);
    if (before) editor.welcome(Object.values(store.doc.items).filter(i => !before.items[i.id]), Object.values(store.doc.lines).filter(l => !before.lines[l.id]));
    if (view.whole) return showWholeHouse(editor);
    if (view.levelId && view.levelId !== store.levelId) goToStorey(store, view.levelId);
    editor.lookInto();
    editor.lookAt(view.roomId ? {to: 'room', id: view.roomId} : {to: 'fit'});
}
