// From a device one has selected straight to its line: the tool is in the hand, and the line has begun at a connection that is still free.
import type {Action, Editor} from '../app/editor.ts';
import {lineKindName, portsOf, type PortPlace} from '../catalog/tech.ts';
import {register} from '../i18n/index.ts';
import type {HomeDoc, Id, Line} from '../model/types.ts';
import type {LineOptions} from './line.ts';

/** The free connections one can choose among. Outlets that differ in their number only are one choice: the first that is free. */
export function freePorts(doc: HomeDoc, id: Id): PortPlace[] {
    const i = doc.items[id];
    if (!i || i.hidden) return [];
    const used = new Set(Object.values(doc.lines).flatMap(l => [l.from, l.to].flatMap(e => (e?.item === id && e.port !== undefined ? [e.port] : [])))), seen = new Set<string>();
    return portsOf(i).filter(p => {
        const sort = p.id.replace(/\d+$/, '');
        return !used.has(p.id) && !seen.has(sort) && !!seen.add(sort);
    });
}
export function connect(editor: Editor, {item, id, medium}: PortPlace): void {
    const {store} = editor, level = store.doc.items[item]!.levelId, role = medium !== 'heat' ? {} : {role: isReturn(id) ? 'return' as const : 'flow' as const};
    if (level !== store.levelId) store.setLevel(level);
    editor.setTool('line', {medium, ...role, from: {item, port: id}} satisfies LineOptions);
}
const isReturn = (port: string): boolean => /return\d*$/.test(port);

/** For the search, which knows no connections by name: one for each sort of line, called as the line is. */
const SORTS: Record<string, Pick<Line, 'medium' | 'kind' | 'role'>> = {
    power: {medium: 'power', kind: 'cable'}, water: {medium: 'water', kind: 'pipe'}, garden: {medium: 'garden', kind: 'hose'}, gas: {medium: 'gas', kind: 'pipe'},
    flow: {medium: 'heat', kind: 'pipe', role: 'flow'}, return: {medium: 'heat', kind: 'pipe', role: 'return'}, data: {medium: 'data', kind: 'cable'}, air: {medium: 'air', kind: 'duct'},
};
register(Object.fromEntries(Object.entries(SORTS).map(([k, sort]) => {
    const {de, en} = lineKindName(sort);
    return [`line.connect.${k}`, {de: `${de} anschließen`, en: `Connect a ${en.charAt(0).toLowerCase()}${en.slice(1)}`}];
})));
export function connectActions(editor: Editor): Action[] {
    return Object.entries(SORTS).map(([k, {medium, role}]) => {
        const port = (): PortPlace | undefined => {
            const {selection, doc} = editor.store, one = selection.length === 1 && selection[0]!.kind === 'item' ? selection[0]!.id : null;
            const fits = one ? freePorts(doc, one).filter(p => p.medium === medium && (!role || isReturn(p.id) === (role === 'return'))) : [];
            return fits.find(p => p.id.startsWith('out')) ?? fits[0];
        };
        return {id: `line.connect.${k}`, label: `line.connect.${k}`, words: 'line.connect.words', icon: 'pipes', group: 'object', enabled: () => port() !== undefined, run: () => { const p = port(); if (p) connect(editor, p); }};
    });
}
