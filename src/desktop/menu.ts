// The menu of the desktop application, made of the actions that are there anyway: names, keys, whether they can be used just now. It has nothing
// of its own. An action that nobody has put into an order here comes at the end of the menu of its group, so a new one is never missing.
import type {Action} from '../app/editor.ts';
import {t} from '../i18n/index.ts';
import type {MenuId, MenuItem, MenuLine} from './bridge.ts';

/** the name of an action, a line, the recent files, or a menu within the menu: by its label and what the names begin with */
type Entry = string | null | 'recent' | {label: string; of: string};
export const ORDER: Record<MenuId, Entry[]> = {
    file: ['file.new', 'file.open', 'recent', 'file.projects', 'file.demo', null, 'file.save', 'file.saveAs', 'file.duplicate', null, 'file.import.sh3d', 'file.import.model', 'file.underlay', null,
        {label: 'desktop.export', of: 'file.export.'}, 'file.print.quantities', null, 'file.server', 'file.programs'],
    edit: ['edit.undo', 'edit.redo', null, 'edit.cut', 'edit.copy', 'edit.paste', 'edit.duplicate', 'edit.delete', null, 'edit.selectAll', 'edit.rename'],
    object: ['edit.rotate', 'edit.rotate.back', 'edit.mirror', 'edit.mirror.y', 'edit.replace', null, {label: 'desktop.align', of: 'edit.align.'}, {label: 'desktop.distribute', of: 'edit.distribute.'}, null, 'edit.lock', 'edit.hide', 'edit.showAll', null],
    view: ['view.layout.2d', 'view.layout.split', 'view.layout.3d', 'view.layout.toggle', null, 'view.fit', 'view.selection', 'view.whole', 'view.walk', null,
        {label: 'desktop.levels', of: 'view.levels.'}, {label: 'desktop.walls', of: 'view.walls.'}, 'view.roof', 'view.ceilings', 'view.furniture', 'view.floors', 'view.grid', 'view.dimensions', 'view.snap', null,
        {label: 'ui.tech', of: 'view.tech'}, {label: 'ui.flow', of: 'view.flow.'}, {label: 'asis.state', of: 'asis.'}, null,
        'view.catalog', 'view.materials', 'view.quantities', 'view.inspector', 'view.assistant', 'view.panels.reset', null, {label: 'ui.theme', of: 'view.theme.'}, {label: 'ui.language', of: 'view.language.'}],
    level: ['level.up', 'level.down', null, 'level.add.above', 'level.add.below', null, 'level.rename', 'level.delete'],
    tool: [],
    help: ['view.palette', 'help.shortcuts'],
};
/** the menu of the system has these itself */
const ELSEWHERE = ['help.about'];

export function menusOf(actions: ReadonlyMap<string, Action>): Record<MenuId, MenuLine[]> {
    const item = (a: Action): MenuItem => ({id: a.id, label: t(a.label), enabled: a.enabled?.() ?? true, ...(a.shortcut ? {keys: a.shortcut} : {}), ...(a.checked ? {checked: a.checked()} : {})});
    const used = new Set<string>(ELSEWHERE);
    const take = (id: string): MenuItem[] => {
        const a = actions.get(id);
        if (!a || used.has(id)) return [];
        used.add(id);
        return [item(a)];
    };
    const out = {} as Record<MenuId, MenuLine[]>;
    for (const [menu, order] of Object.entries(ORDER) as [MenuId, Entry[]][]) {
        out[menu] = order.flatMap((e): MenuLine[] => {
            if (e === null) return [null];
            if (e === 'recent') return [{recent: true}];
            if (typeof e === 'string') return take(e);
            const items = [...actions.keys()].filter(id => id.startsWith(e.of)).flatMap(take);
            return items.length ? [{label: t(e.label), items}] : [];
        });
    }
    // what is not named above, among it all the tools
    for (const [menu, lines] of Object.entries(out) as [MenuId, MenuLine[]][]) {
        const rest = [...actions.values()].filter(a => a.group === menu && !used.has(a.id)).flatMap(a => take(a.id));
        lines.push(...(rest.length && lines.length ? [null] : []), ...rest);
        // no line at the beginning, at the end, or after another one
        out[menu] = lines.filter((x, i) => x !== null || (i > 0 && lines[i - 1] !== null && lines.slice(i).some(y => y !== null)));
    }
    return out;
}
