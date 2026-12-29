// The menu of the system. What the program can do stands in the page's list of actions (src/desktop/menu.ts sends names, keys and state);
// here it is only checked and drawn, and what belongs to the system is put around it. A choice goes back to the page as the action's name.
const MENUS = ['file', 'edit', 'object', 'view', 'level', 'tool', 'help'];
const text = (x, most = 120) => (typeof x === 'string' ? x.replace(/\p{Cc}/gu, ' ').slice(0, most) : '');
const ID = /^[a-zA-Z][\w.-]{0,60}$/;

function item(x, depth) {
    if (x === null) return null;
    if (!x || typeof x !== 'object') return undefined;
    const label = text(x.label);
    if (Array.isArray(x.items)) return depth ? undefined : {label, items: list(x.items, 1)};
    if (x.recent === true) return {recent: true};
    if (typeof x.id !== 'string' || !ID.test(x.id) || !label) return undefined;
    return {id: x.id, label, keys: text(x.keys, 40), enabled: x.enabled !== false, ...(typeof x.checked === 'boolean' ? {checked: x.checked} : {})};
}
const list = (items, depth = 0) => items.slice(0, 120).map(x => item(x, depth)).filter(x => x !== undefined);
/** What the page says about its menus, and nothing else of it. */
export function checkedMenus(raw) {
    const m = raw && typeof raw === 'object' ? raw : {};
    return Object.fromEntries(MENUS.map(k => [k, Array.isArray(m[k]) ? list(m[k]) : []]));
}

const NAMED = {Ctrl: 'CommandOrControl', Space: 'Space', PageUp: 'PageUp', PageDown: 'PageDown', Home: 'Home', Delete: 'Delete', Backspace: 'Backspace', Tab: 'Tab', Shift: 'Shift', Alt: 'Alt'};
/** taken by macOS itself */
const MACS = ['CommandOrControl+H', 'CommandOrControl+M', 'CommandOrControl+Q', 'CommandOrControl+W', 'CommandOrControl+Shift+Q'];
/** 'Ctrl+Shift+Z|Ctrl+Y' as Electron writes it; undefined where it has no word for it, or where macOS would take the key away from the page: letters typed into a field, for one */
export function accelerator(keys, mac) {
    for (const one of keys ? keys.split('|') : []) {
        const parts = one.split('+').map(p => (Object.hasOwn(NAMED, p) ? NAMED[p] : /^([A-Z0-9.,]|F\d{1,2})$/.test(p) ? p : null));
        if (parts.includes(null)) continue;
        const said = parts.join('+');
        if (mac && (MACS.includes(said) || !(parts.includes('CommandOrControl') || /^F\d/.test(parts.at(-1))))) continue;
        return said;
    }
    return undefined;
}

/**
 * @param o.menus   from checkedMenus
 * @param o.t       texts.mjs
 * @param o.recent  [{path, name}]
 * @param o.on      {run(id), open(path), forgetRecent(), about(), update()?, software(on), folder()}; without `update` there is nothing to look for
 */
export function template({menus, t, mac, recent, software, on}) {
    const draw = x => {
        if (x === null) return {type: 'separator'};
        if (x.recent) {
            return {label: t('recent'), submenu: recent.length ? [...recent.map(r => ({label: r.name, toolTip: r.path, click: () => on.open(r.path)})), {type: 'separator'}, {label: t('recent.forget'), click: on.forgetRecent}] : [{label: t('recent.none'), enabled: false}]};
        }
        if (x.items) return {label: x.label, submenu: x.items.map(draw)};
        const keys = accelerator(x.keys, mac);
        return {
            // the page hears its keys itself, also where the menu does not reach; the menu only shows them (macOS knows no such difference, see main/index.mjs)
            id: x.id, label: x.label.replaceAll('&', '&&'), enabled: x.enabled, registerAccelerator: false, ...(keys ? {accelerator: keys} : {}), ...(x.checked === undefined ? {} : {type: 'checkbox', checked: x.checked}), click: () => on.run(x.id),
        };
    };
    const line = {type: 'separator'}, about = {label: t('about'), click: on.about}, update = on.update ? [{label: t('update'), click: on.update}] : [];
    const own = k => menus[k].map(draw), menu = (k, items, more = {}) => (items.length ? [{label: t(`menu.${k}`), submenu: items, ...more}] : []);
    return [
        ...(mac ? [{label: 'SourHouse3D', submenu: [about, ...update, line, {role: 'services', label: t('services')}, line, {role: 'hide', label: t('hide')}, {role: 'hideOthers', label: t('hideOthers')}, {role: 'unhide', label: t('unhide')}, line, {role: 'quit', label: t('quit.mac')}]}] : []),
        ...menu('file', [...own('file'), ...(mac ? [line, {role: 'close', label: t('close')}] : [line, {role: 'quit', label: t('quit'), accelerator: 'CommandOrControl+Q'}])]),
        ...menu('edit', own('edit')), ...menu('object', own('object')),
        ...menu('view', [...own('view'), line, {role: 'zoomIn', label: t('larger')}, {role: 'zoomOut', label: t('smaller')}, {role: 'resetZoom', label: t('normal')}, line, {role: 'togglefullscreen', label: t('fullscreen')}]),
        ...menu('level', own('level')), ...menu('tool', own('tool')),
        ...(mac ? [{label: t('menu.window'), role: 'window', submenu: [{role: 'minimize', label: t('minimize')}, {role: 'zoom', label: t('zoom')}, line, {role: 'front', label: t('front')}]}] : []),
        ...menu('help', [...own('help'), line, {id: 'app.software', label: t('software'), type: 'checkbox', checked: software, click: () => on.software(!software)}, {label: t('folder'), click: on.folder}, {role: 'toggleDevTools', label: t('devtools')},
            ...(mac ? [] : [line, ...update, about])], mac ? {role: 'help'} : {}),
    ];
}
/** Everything but what is grey and what is ticked: as long as this stays the same the menu that is there can be kept, and an open one stays open. */
export const shape = menus => JSON.stringify(menus, (k, v) => (k === 'enabled' || k === 'checked' ? undefined : v));
export function* entries(menus) {
    for (const items of Object.values(menus)) for (const x of items) {
        if (x?.items) yield* x.items.filter(y => y?.id);
        else if (x?.id) yield x;
    }
}
