// The shell's own actions (view, layout, theme, language, storeys to walk through) and the settings that outlive a reload.
import {AGES} from '../catalog/plants/ages.ts';
import {mouse3dSettings} from '../app/mouse3d.ts';
import type {Action, Editor, KeptSettings, Settings} from '../app/editor.ts';
import {levelOf} from '../model/doc.ts';
import type {Item} from '../model/types.ts';
import {addLevel, removeLevel} from '../model/commands/index.ts';
import {language, setLanguage, t} from '../i18n/index.ts';
import {hiddenLines} from '../catalog/tech.ts';
import {planSvg} from '../plan2d/export.ts';
import {registerObjectActions} from './object-actions.ts';
import {replaceable, startReplacing} from './replacing.ts';
import {placeLike} from './start.ts';
import {techActions} from './tech-view.ts';
import {PHONE, getPrefs, insistInspector, onHandheld, setPrefs} from './base.ts';
import type {PanelId} from './dock.ts';

const SETTINGS_KEY = 'sh.settings';
/** How one house is looked at, as opposed to how this person likes to work. */
const SCENE = ['time', 'day', 'wallView', 'showCeilings', 'showFurniture', 'hiddenTech', 'shownLines', 'showFloors'] as const;

function applyTheme(theme: Settings['theme']): void {
    const dark = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset['theme'] = dark ? 'dark' : 'light';
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}

/** the one piece that is selected: another one like it can be placed */
const another = (editor: Editor): Item | undefined => (editor.store.selection.length === 1 && editor.store.selection[0]!.kind === 'item' ? editor.store.doc.items[editor.store.selection[0]!.id] : undefined);

/** What the shell asks of itself; the actions call it. */
export interface ShellHost {
    openPalette(): void;
    openShortcuts(): void;
    toggleAssistant(): void;
    readonly assistant: boolean;
    /** the panel that stands beside the tools */
    panel(): 'catalog' | 'materials' | 'quantities' | null;
    /** opens it; the one that is there already is put away, or brought to the front if another tab lies over it */
    setPanel(p: 'catalog' | 'materials' | 'quantities'): void;
    /** true if it was behind another tab and is to be seen now */
    front(id: PanelId): boolean;
    resetPanels(): void;
    readonly arranged: boolean;
    /** open and in front, never put away */
    openPanel(panel: 'catalog' | 'materials' | 'quantities'): void;
    /** the name of what is selected, or of the storey, ready to be typed over */
    rename(what: 'selection' | 'level'): void;
}

/** Adds a storey next to the current one and goes there. */
export function addLevelHere(editor: Editor, where: 'above' | 'below'): void {
    const {store} = editor;
    if (editor.actions.has(`level.add.${where}`)) return editor.run(`level.add.${where}`);
    let id = '';
    store.update(t(`ui.level.${where}`), d => void (id = addLevel(d, where, {of: store.levelId})));
    if (id) store.setLevel(id);
}

/** Removes the current storey; says so with a way back, because a whole storey goes at once. */
export function removeLevelHere(editor: Editor): void {
    const {store} = editor;
    if (editor.actions.has('level.delete')) return editor.run('level.delete');
    const level = levelOf(store.doc, store.levelId);
    if (!level || store.doc.levels.length < 2) return;
    store.update(t('ui.level.delete'), d => void removeLevel(d, level.id));
    editor.notify(t('ui.level.deleted', {name: level.name}), 'info', {label: t('ui.undo'), run: () => store.undo()});
}

/** Is the 3D view on the screen? A phone has no room for two views and shows the plan of them. */
export const sees3d = (editor: Editor): boolean => editor.settings.layout === '3d' || (editor.settings.layout === 'split' && !PHONE?.matches);
/** Round and round: shown, see-through, hidden. */
export const nextRoof = (now: Settings['showRoof']): Settings['showRoof'] => (now === true ? 'sheer' : now === 'sheer' ? false : true);
/** Round and round: whole, half lowered, lowered to the floor. All of them cut is no step of it, from there it begins anew. */
export const nextWalls = (now: Settings['wallView']): Settings['wallView'] => (now === 'full' ? 'half' : now === 'half' ? 'auto' : 'full');
/** Is the whole house to be seen from outside, with its roof? */
export const seesWhole = (editor: Editor): boolean => {
    const {levels, showRoof, camera} = editor.settings;
    return levels === 'all' && showRoof === true && camera === 'orbit' && sees3d(editor);
};
export function showWholeHouse(editor: Editor): void {
    editor.showWhole();
    // only now: a walk begun from the plan has just led back to it. The house takes the plan's place, as with Tab, which leads back
    if (!sees3d(editor)) editor.set({layout: '3d'});
    editor.lookAt({to: 'fit'});
}

export function registerUiActions(editor: Editor, host: ShellHost): void {
    try {
        const kept = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as KeptSettings;
        // an empty lawn is a new beginning: how the last house was looked at (night, walls cut, furniture away) does not lie over it
        const d = editor.store.doc;
        if ([d.walls, d.items, d.roofs, d.zones].every(x => Object.keys(x).length === 0)) for (const k of SCENE) delete kept[k];
        editor.restore(kept);
    } catch { /* nothing stored */ }
    onHandheld(small => editor.followDevice(small));
    applyTheme(editor.settings.theme);
    document.documentElement.lang = language();
    editor.subscribe(e => {
        if (e !== 'settings') return;
        applyTheme(editor.settings.theme);
        try {
            localStorage.setItem(SETTINGS_KEY, JSON.stringify(editor.keep));
        } catch { /* private mode */ }
    });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(editor.settings.theme));

    const s = () => editor.settings;
    const choice = <K extends keyof Settings>(key: K, value: Settings[K], label: string, shortcut?: string): Action => ({
        id: `view.${key === 'wallView' ? 'walls' : key}.${String(value)}`, label, group: 'view', ...(shortcut ? {shortcut} : {}),
        checked: () => s()[key] === value, run: () => editor.set({[key]: value} as Partial<Settings>),
    });
    const toggle = (id: string, key: 'showCeilings' | 'showFurniture' | 'showGrid' | 'showFloors' | 'showDimensions' | 'showPlantNames' | 'showTerrain' | 'snap', label: string, shortcut?: string): Action => ({
        id, label, group: 'view', ...(shortcut ? {shortcut} : {}), checked: () => s()[key], run: () => editor.set({[key]: !s()[key]}),
    });
    const list: Action[] = [
        choice('layout', '2d', 'ui.layout.2d'), choice('layout', 'split', 'ui.layout.split'), choice('layout', '3d', 'ui.layout.3d'),
        {id: 'view.layout.toggle', label: 'ui.layout.toggle', group: 'view', shortcut: 'Tab', run: () => editor.set({layout: s().layout === '3d' ? '2d' : '3d'})},
        choice('theme', 'light', 'ui.theme.light'), choice('theme', 'dark', 'ui.theme.dark'), choice('theme', 'auto', 'ui.theme.auto'),
        {id: 'view.walls', label: 'ui.level.walls', words: 'ui.level.walls.words', icon: 'walls-auto', group: 'view', shortcut: 'Shift+W', run: () => {
            editor.set({wallView: nextWalls(s().wallView)});
            // no wall gives way in a closed house: who asks for it wants to look in
            editor.lookInto();
        }},
        ...(['full', 'half', 'auto', 'cut'] as const).map(v => ({...choice('wallView', v, `ui.level.walls.${v}`), words: 'ui.level.walls.words', icon: `walls-${v}`})),
        choice('levels', 'current', 'ui.view.levels.current'), choice('levels', 'all', 'ui.view.levels.all'), {...choice('levels', 'exploded', 'ui.view.levels.exploded'), icon: 'layers', run: () => editor.fan()},
        {id: 'view.roof', label: 'ui.view.roof', icon: 'roof', group: 'view', shortcut: 'Shift+D', checked: () => s().showRoof !== false, run: () => editor.set({showRoof: nextRoof(s().showRoof)})},
        choice('showRoof', true, 'ui.level.roof'), choice('showRoof', 'sheer', 'ui.level.roof.sheer'), choice('showRoof', false, 'ui.level.roof.off'), toggle('view.ceilings', 'showCeilings', 'ui.view.ceilings'),
        toggle('view.furniture', 'showFurniture', 'ui.view.furniture'), toggle('view.floors', 'showFloors', 'ui.view.floors'), toggle('view.grid', 'showGrid', 'ui.view.grid', '#'),
        toggle('view.dimensions', 'showDimensions', 'ui.view.dimensions', 'Shift+M'), toggle('view.plantNames', 'showPlantNames', 'ui.view.plantNames'), {...toggle('view.terrain', 'showTerrain', 'ui.view.terrain'), words: 'ui.view.terrain.words'},
        ...AGES.map(v => ({...choice('plantAge', v, `ui.status.plants.${v}`), words: 'ui.view.plants.words'})), toggle('view.snap', 'snap', 'ui.view.snap', 'Shift+S'),
        {id: 'view.walk', label: 'ui.view.walk', words: 'ui.view.walk.words', icon: 'walk', group: 'view', shortcut: 'N', checked: () => s().camera === 'walk', run: at => editor.walk(at && {p: at.p})},
        {id: 'view.fit', label: 'ui.view.fit', icon: 'fit', group: 'view', shortcut: 'Home', run: () => editor.lookAt({to: 'fit', press: true})},
        {id: 'view.whole', label: 'ui.view.whole', words: 'ui.view.whole.words', icon: 'whole', group: 'view', shortcut: 'Shift+Home', checked: () => seesWhole(editor), run: () => showWholeHouse(editor)},
        {id: 'view.inspector', label: 'ui.inspector.toggle', group: 'view', shortcut: 'Ctrl+.', checked: () => getPrefs().inspector, run: () => {
            if (getPrefs().inspector && (insistInspector() || host.front('inspector'))) return;
            setPrefs({inspector: !getPrefs().inspector});
            if (getPrefs().inspector) host.front('inspector');
        }},
        {id: 'view.catalog', label: 'ui.catalog', words: 'ui.catalog.words', icon: 'item', group: 'view', checked: () => host.panel() === 'catalog', run: () => host.setPanel('catalog'), show: () => host.openPanel('catalog')},
        {id: 'view.materials', label: 'ui.materials', icon: 'paint', group: 'view', checked: () => host.panel() === 'materials', run: () => host.setPanel('materials'), show: () => host.openPanel('materials')},
        {id: 'view.quantities', label: 'quantities.title', words: 'quantities.words', icon: 'list', group: 'view', checked: () => host.panel() === 'quantities', run: () => host.setPanel('quantities'), show: () => host.openPanel('quantities')},
        {id: 'view.panels.reset', label: 'dock.reset', words: 'dock.reset.words', icon: 'panel', group: 'view', enabled: () => host.arranged, run: () => host.resetPanels()},
        {id: 'view.levels.fold', label: 'ui.level.bar.fold', words: 'ui.level.bar.words', icon: 'layers', group: 'view', checked: () => getPrefs().levelBarFolded, run: () => setPrefs({levelBarFolded: !getPrefs().levelBarFolded})},
        {id: 'view.levels.home', label: 'ui.level.bar.home', words: 'ui.level.bar.words', icon: 'layers', group: 'view', enabled: () => !!getPrefs().levelBar, run: () => setPrefs({levelBar: null})},
        {id: 'view.assistant', label: 'ai.name', words: 'ai.open', icon: 'assistant', group: 'view', shortcut: 'Ctrl+I', checked: () => host.assistant, run: () => host.toggleAssistant()},
        {id: 'edit.rename', label: 'edit.rename', icon: 'edit', shortcut: 'F2', group: 'edit', enabled: () => editor.store.selection.length === 1, run: () => host.rename('selection')},
        {id: 'edit.replace', label: 'edit.replace', words: 'edit.replace.words', icon: 'replace', group: 'object', enabled: () => replaceable(editor).length > 0, run: () => {
            const there = host.panel() === 'catalog';
            host.openPanel('catalog');
            startReplacing(editor, !there);
        }},
        {id: 'edit.another', label: 'edit.another', words: 'edit.another.words', icon: 'plus', group: 'object', enabled: () => another(editor) !== undefined, run: () => { const i = another(editor); if (i) placeLike(editor, i); }},
        {id: 'level.rename', label: 'level.rename', icon: 'edit', group: 'level', changes: true, run: () => host.rename('level')},
        {id: 'view.mouse3d', label: 'mouse3d.name', words: 'mouse3d.words', icon: 'mouse3d', group: 'view', enabled: () => mouse3dSettings(getPrefs().mouse3d).seen, checked: () => mouse3dSettings(getPrefs().mouse3d).on, run: () => {
            const now = mouse3dSettings(getPrefs().mouse3d);
            setPrefs({mouse3d: {...now, on: !now.on}});
        }},
        {id: 'view.palette', label: 'ui.search', group: 'help', shortcut: 'Ctrl+K', run: () => host.openPalette()},
        {id: 'help.shortcuts', label: 'ui.shortcuts', group: 'help', shortcut: '?|F1', run: () => host.openShortcuts()},
        {id: 'view.language.de', label: 'Deutsch', group: 'view', checked: () => language() === 'de', run: () => setLanguage('de')},
        {id: 'view.language.en', label: 'English', group: 'view', checked: () => language() === 'en', run: () => setLanguage('en')},
        ...techActions(editor),
    ];
    registerObjectActions(editor);
    // undo and redo belong to the model's actions; until those are there the keys must still work
    if (!editor.actions.has('edit.undo')) {
        list.push({id: 'edit.undo', label: 'ui.undo', group: 'edit', changes: false, shortcut: 'Ctrl+Z', enabled: () => editor.store.canUndo, run: () => editor.store.undo()});
    }
    if (!editor.actions.has('edit.redo')) {
        list.push({id: 'edit.redo', label: 'ui.redo', group: 'edit', changes: false, shortcut: 'Ctrl+Shift+Z|Ctrl+Y', enabled: () => editor.store.canRedo, run: () => editor.store.redo()});
    }
    const download = (blob: Blob, ext: string): void => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${editor.store.doc.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Haus'} – ${levelOf(editor.store.doc, editor.store.levelId)?.name ?? ''}.${ext}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    };
    const svg = (): string => planSvg(editor.store.doc, editor.store.levelId, {
        furniture: s().showFurniture, hiddenTech: s().hiddenTech, hiddenLines: hiddenLines(s()), roof: s().showRoof !== false, dimensions: s().showDimensions, floors: s().showFloors, garden: s().exportGarden, terrain: editor.terrainShown,
    });
    list.push(
        {id: 'file.export.svg', label: 'ui.file.export.svg', group: 'file', run: () => download(new Blob([svg()], {type: 'image/svg+xml'}), 'svg')},
        {
            id: 'file.export.png', label: 'ui.file.export.png', group: 'file',
            run: async () => {
                const img = new Image();
                img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg())}`;
                await img.decode();
                const canvas = document.createElement('canvas');
                // the SVG is sized in millimetres of paper; this is a sharp print at about 200 dpi, within what a canvas may be
                const k = Math.min(2, 8000 / Math.max(img.naturalWidth, img.naturalHeight, 1));
                canvas.width = Math.round(img.naturalWidth * k);
                canvas.height = Math.round(img.naturalHeight * k);
                canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
                canvas.toBlob(b => b && download(b, 'png'), 'image/png');
            },
        },
    );
    // the same for what other lanes own: theirs wins when it is there
    editor.registerAction(...list.filter(a => !editor.actions.has(a.id)));
}
