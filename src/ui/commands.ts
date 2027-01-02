// Everything one can ask for by a visible way, with its name: the lines of the command palette and the tools of the rail.
// The menus on right click take their entries from here and from nowhere else, so none of them has something of its own.
import type {Editor} from '../app/editor.ts';
import {t} from '../i18n/index.ts';
import type {PlanPointer} from '../tools/types.ts';
import {RAIL, optionsOf} from './rail.ts';

export interface Command {
    /** the action's id; `kind.<id>` for a kind of a tool */
    id: string;
    /** where one finds it; the rail stands there with its picture and name anyway */
    way: 'palette' | 'rail';
    group: 'ui.search.tools' | 'ui.search.commands';
    label: string;
    /** what a search looks through */
    hay: string;
    icon: string;
    shortcut?: string | undefined;
    /** the tool a kind belongs to */
    of?: string;
    /** it changes the house, or is there for that */
    changes: boolean;
    enabled(): boolean;
    checked?: (() => boolean) | undefined;
    run(at?: PlanPointer): void;
    /** a switch for a panel: opens it, and never puts it away */
    show?: (() => void) | undefined;
}

export function commands(editor: Editor): Command[] {
    const out: Command[] = [];
    for (const entry of RAIL) {
        const name = t(entry.label), kinds = entry.groups?.flatMap(g => g.kinds) ?? [], action = editor.actions.get(entry.action);
        out.push({id: entry.action, way: kinds.length || entry.panel ? 'rail' : 'palette', group: 'ui.search.tools', label: name, hay: name, icon: entry.icon, shortcut: action?.shortcut, changes: entry.action !== 'tool.select',
            enabled: () => true, run: () => editor.run(entry.action)});
        for (const kind of kinds) {
            // not a tool of its own but a shelf of the catalogue: only the rail can open that
            if (kind.category || kind.opens) continue;
            const label = t(kind.label);
            out.push({id: `kind.${kind.id}`, way: 'palette', group: 'ui.search.tools', label, hay: `${label} ${name} ${kind.id} ${kind.words ? t(kind.words) : ''}`, icon: kind.icon, of: name, changes: true,
                enabled: () => true, run: () => editor.setTool(kind.tool, optionsOf(kind))});
        }
    }
    for (const a of editor.actions.values()) {
        // tools are there with their kinds
        if (a.group === 'tool' || a.id === 'view.palette') continue;
        const label = t(a.label);
        out.push({id: a.id, way: 'palette', group: 'ui.search.commands', label, hay: `${label} ${a.id} ${a.words ? t(a.words) : ''}`, icon: a.icon ?? 'chevron-right', shortcut: a.shortcut, changes: editor.changes(a),
            enabled: () => a.enabled?.() ?? true, checked: a.checked && (() => a.checked!()), run: at => editor.run(a.id, at), show: a.show});
    }
    return out;
}
