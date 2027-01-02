// What one does with a terrace, a door in a dormer and a cut: said once, for the buttons of the panel, the search and the menus.
import type {Action, Editor} from '../app/editor.ts';
import {doorRoom} from '../geom/dormer-windows.ts';
import {hasDoor} from '../geom/roof.ts';
import {fmtLength, t} from '../i18n/index.ts';
import {canBeTerrace, isWhole, makeTerrace, makeWhole, raiseForDoor, removeTerrace, restoreRoof, setDormerDoor, terracesOn} from '../model/commands/index.ts';
import type {Dormer, HomeDoc, Id, Roof, Room} from '../model/types.ts';

/** The one thing that is selected, as far as these are about it. */
function chosen(editor: Editor): {roof?: Roof; room?: Room; dormer?: Dormer} {
    const {selection, doc, busy} = editor.store, one = selection.length === 1 && !busy ? selection[0]! : null;
    if (one?.kind === 'roof') return doc.roofs[one.id] ? {roof: doc.roofs[one.id]!} : {};
    if (one?.kind === 'room') return doc.rooms[one.id]?.terrace ? {room: doc.rooms[one.id]!} : {};
    const id = one?.kind === 'dormer' ? one.id : one?.kind === 'dormerWindow' ? one.id.slice(0, one.id.lastIndexOf(':')) : '', dormer = doc.dormers[id];
    return dormer && !dormer.locked ? {dormer} : {};
}
/** The flat roof with a former one in it that the selection is about. */
const former = (doc: HomeDoc, {roof, room}: ReturnType<typeof chosen>): Id | null => {
    const r = roof ?? doc.roofs[room?.terrace?.roofId ?? ''];
    return r?.before && !r.locked ? r.id : null;
};
/** One step: a door in the front, and the front as high as it needs. */
export function putDoor(editor: Editor, id: Id): void {
    const {store} = editor;
    store.update(t('dormer.door'), d => setDormerDoor(d, id, true));
    const short = doorRoom(store.doc, id);
    if (short) editor.notify(t('dormer.door.low', {has: fmtLength(short.has), needs: fmtLength(short.needs)}), 'info', {label: t('dormer.raise.short'), run: () => { store.update(t('dormer.raise'), d => void raiseForDoor(d, id)); }});
}

export function terraceActions(editor: Editor): Action[] {
    const {store} = editor, now = () => chosen(editor), action = (id: string, icon: string, enabled: () => boolean, run: () => void): Action => ({id, label: id, words: 'terrace.words', icon, group: 'object', enabled, run});
    return [
        action('terrace.make', 'roof-terrace', () => { const {roof} = now(); return canBeTerrace(store.doc, roof) && !terracesOn(store.doc, roof.id).length; }, () => {
            const {roof} = now();
            if (roof) store.update(t('terrace.make'), d => void makeTerrace(d, roof.id));
            const room = roof && terracesOn(store.doc, roof.id)[0];
            if (!room) return;
            if (room.levelId !== store.levelId) store.setLevel(room.levelId);
            store.select([{kind: 'room', id: room.id}]);
        }),
        action('terrace.whole', 'roof-terrace', () => { const {room} = now(); return !!room && !room.locked && !!room.terrace!.roofId && !isWhole(store.doc, room); }, () => {
            const {room} = now();
            if (room) store.update(t('terrace.whole'), d => makeWhole(d, room.id));
        }),
        action('terrace.restore', 'roof', () => former(store.doc, now()) !== null, () => {
            const id = former(store.doc, now());
            if (!id) return;
            store.update(t('terrace.restore'), d => void restoreRoof(d, id));
            store.select([{kind: 'roof', id}]);
        }),
        action('terrace.remove', 'trash', () => { const {room} = now(); return !!room && !room.locked; }, () => {
            const {room} = now();
            if (room) store.update(t('terrace.remove'), d => removeTerrace(d, room.id));
        }),
        action('dormer.door', 'opening', () => { const {dormer} = now(); return !!dormer && dormer.kind !== 'cut' && !hasDoor(dormer); }, () => {
            const {dormer} = now();
            if (dormer) putDoor(editor, dormer.id);
        }),
        action('dormer.raise', 'dormer', () => { const {dormer} = now(); return !!dormer && doorRoom(store.doc, dormer.id) !== null; }, () => {
            const {dormer} = now();
            if (dormer) store.update(t('dormer.raise'), d => void raiseForDoor(d, dormer.id));
        }),
    ];
}
