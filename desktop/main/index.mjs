// The desktop application: the page of the browser version in a window of its own (docs/desktop.md). Here is only what needs Electron and puts the
// parts together; each part is a file beside this one that can be tested without it.
//  - the page is served under an address of its own (pages.mjs) and gets nothing from anywhere else;
//  - it has no Node and no Electron, only the few functions of preload.cjs, and each of them is checked here;
//  - files are numbers for it (files.mjs), the assistant's key it never sees (keys.mjs), a server of one's own is reached for it (api.mjs);
//  - a person's own AI program is let in here, if they want that, and answered by the page (mcp.mjs).
import {join} from 'node:path';
import {copyFileSync, readFileSync} from 'node:fs';
import {app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, protocol, safeStorage, screen, session, shell} from 'electron';
import {makeApi, serverAddress} from './api.mjs';
import {Files, filesOf, HOUSE, withEnding} from './files.mjs';
import {makeKeys} from './keys.mjs';
import {makeMcp} from './mcp.mjs';
import {checkedMenus, entries, shape, template} from './menu.mjs';
import {makePages, ORIGIN, SCHEME} from './pages.mjs';
import {readJson, writeJson} from './store.mjs';
import {say} from './texts.mjs';
import {look} from './update.mjs';
import {placed} from './window-state.mjs';

const root = join(import.meta.dirname, '..'), mac = process.platform === 'darwin';
/** `source` only once there is something released (scripts/pack.mjs) */
const about = app.isPackaged ? readJson(join(root, 'package.json')) : JSON.parse(readFileSync(join(root, '../package.json'), 'utf8'));
const VERSION = about.version, SOURCE = typeof about.source === 'string' ? about.source : '';
/** links of the page that may open in the browser: those there are, not any */
const OUTSIDE = ['platform.claude.com', 'github.com'];

app.setName('SourHouse3D');
app.setAppUserModelId('io.github.feezal.sourhouse3d');
// where the system allows no sandbox (the AppImage then says --no-sandbox by itself), asking for one all the same lets every helper process fail, start and fail again
if (!app.commandLine.hasSwitch('no-sandbox')) app.enableSandbox();
protocol.registerSchemesAsPrivileged([{scheme: SCHEME, privileges: {standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true}}]);

const handed = filesOf(process.argv.slice(app.isPackaged ? 1 : 2), process.cwd());
const first = app.requestSingleInstanceLock({files: handed});
const folder = app.getPath('userData'), SETTINGS = join(folder, 'settings.json');
/** lang, theme, server, software, window, last (folder of a file) */
const settings = readJson(SETTINGS);
const keep = patch => {
    Object.assign(settings, patch);
    try {
        writeJson(SETTINGS, settings);
    } catch (e) {
        console.error('the settings could not be kept:', e.code ?? e.name);
    }
};
// The software renderer is for whoever has no usable graphics card and asked for it. Chromium calls it unsafe because of strange pages; here there is only our own.
const software = settings.software === true;
if (software) for (const [k, v] of [['use-angle', 'swiftshader'], ['enable-unsafe-swiftshader'], ['ignore-gpu-blocklist']]) app.commandLine.appendSwitch(k, v);

let t = say(settings.lang ?? 'en');
/** @type {BrowserWindow | null} */
let window = null;
let files, keys, mcp;
/** files that were handed over before the page could take them; null: it can */
let waiting = [];
/** what the page says about itself: its menus, the name of the house, its file, whether that is behind */
let page = {menus: checkedMenus(null), name: '', file: null, behind: false};
let drawn = '';

const ask = async o => {
    const how = {type: 'question', noLink: true, ...o, title: 'SourHouse3D'};
    return (await (window && !window.isDestroyed() ? dialog.showMessageBox(window, how) : dialog.showMessageBox(how))).response;
};

// ---- files

function hand(paths) {
    for (const path of paths) {
        const file = files.grant(path);
        files.used(path);
        if (waiting) waiting.push(file);
        else window?.webContents.send('open', file);
    }
}
function front() {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
}
/** something to choose from begins where the last file was */
const place = () => (typeof settings.last === 'string' ? settings.last : app.getPath('documents'));

async function pickOpen(endings) {
    const known = Array.isArray(endings) ? endings.filter(e => typeof e === 'string' && /^[a-z0-9]{1,12}$/.test(e)).slice(0, 40) : [];
    const {canceled, filePaths} = await dialog.showOpenDialog(window, {defaultPath: place(), properties: ['openFile'], filters: [{name: t('open.kind'), extensions: known}, {name: t('house.kind'), extensions: [HOUSE.slice(1)]}]});
    if (canceled || !filePaths[0]) return null;
    keep({last: join(filePaths[0], '..')});
    files.used(filePaths[0]);
    return files.grant(filePaths[0]);
}
async function pickSave(name) {
    const clean = String(name).replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').trim().slice(0, 120) || `SourHouse3D${HOUSE}`;
    for (let begin = join(place(), clean); ;) {
        const {canceled, filePath} = await dialog.showSaveDialog(window, {defaultPath: begin, filters: [{name: t('house.kind'), extensions: [HOUSE.slice(1)]}]});
        if (canceled || !filePath) return null;
        const {path, added} = withEnding(filePath);
        // the system asked about the name without the ending
        if (added && filesOf([path], '/').length && await ask({message: t('replace', {name: path.split(/[\\/]/).at(-1)}), detail: t('replace.more'), buttons: [t('replace.yes'), t('cancel')], defaultId: 1, cancelId: 1}) !== 0) {
            begin = path;
            continue;
        }
        keep({last: join(path, '..')});
        return files.grant(path);
    }
}

// ---- the menu

const run = id => window?.webContents.send('run', id);
const on = {
    run, about: () => void showAbout(), software: async wanted => {
        keep({software: wanted});
        await again();
    },
    open: path => {
        hand([path]);
        front();
    },
    forgetRecent: () => {
        files.forgetRecent();
        app.clearRecentDocuments();
    },
    folder: () => void shell.openPath(folder), ...(SOURCE ? {update: () => void checkUpdate()} : {}),
};
function drawMenu(anew = false) {
    const now = shape(page.menus) + (settings.lang ?? '');
    if (now === drawn && !anew) {
        const menu = Menu.getApplicationMenu();
        for (const x of entries(page.menus)) {
            const there = menu?.getMenuItemById(x.id);
            if (!there) continue;
            there.enabled = x.enabled;
            if (x.checked !== undefined) there.checked = x.checked;
        }
        return;
    }
    drawn = now;
    const recent = files.recent.map(path => ({path, name: path.split(/[\\/]/).at(-1)}));
    Menu.setApplicationMenu(Menu.buildFromTemplate(template({menus: page.menus, t, mac, recent, software, on})));
}

/** the application's own picture, for where the system does not show it by itself */
const ICON = app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(root, 'made/icon.png');
async function showAbout() {
    const {electron, chrome} = process.versions;
    const chromium = app.isPackaged ? join(mac ? process.resourcesPath : join(process.resourcesPath, '..'), 'LICENSES.chromium.html') : join(root, 'node_modules/electron/dist/LICENSES.chromium.html');
    // a Mac shows the program's picture in every question; elsewhere it would be the sign for a note
    const what = await ask({type: 'info', ...(mac ? {} : {icon: ICON}), message: 'SourHouse3D', detail: t('about.more', {version: VERSION, electron, chrome}), buttons: [t('ok'), t('about.licences'), t('about.chromium')], defaultId: 0, cancelId: 0});
    if (what === 1) showLicences();
    if (what === 2) void shell.openPath(chromium);
}
function showLicences() {
    const w = new BrowserWindow({width: 760, height: 800, title: t('about.licences'), autoHideMenuBar: true, webPreferences: {sandbox: true, contextIsolation: true, javascript: false}});
    if (!mac) w.setMenu(null);
    void w.loadURL(`${ORIGIN}/licences.txt`);
}
async function checkUpdate() {
    try {
        const it = await look(SOURCE, VERSION, (url, o) => outside('update').fetch(url, o));
        if (!it) return void await ask({type: 'info', message: t('update.none'), detail: VERSION, buttons: [t('ok')]});
        if (await ask({type: 'info', message: t('update.there', it), detail: t('update.there.more', {now: VERSION}), buttons: [t('update.show'), t('close')], cancelId: 1}) === 0) void shell.openExternal(it.page);
    } catch {
        await ask({type: 'info', message: t('update.failed'), buttons: [t('ok')]});
    }
}

// ---- ways to the outside, each in a session of its own: no cookie and no cache of one is seen by another, and the page itself has none at all

const refuseAll = s => {
    s.setPermissionRequestHandler((_, __, answer) => answer(false));
    s.setPermissionCheckHandler(() => false);
    return s;
};
const outside = name => refuseAll(session.fromPartition(name));
/** the session with a server of one's own; it stays, or one would have to sign in at every start */
const toServer = () => refuseAll(session.fromPartition('persist:server'));

let api = null;
function makeAnswers() {
    const model = (!app.isPackaged && process.env.SH_UPSTREAM) || 'https://api.anthropic.com';
    api = makeApi({keys, server: typeof settings.server === 'string' ? settings.server : '', model, toModel: (url, o) => outside('model').fetch(url, o), toServer: (url, o) => toServer().fetch(url, o)});
}
/** Is there a server of ours at this address? Then it is the one from now on. */
async function connect(typed) {
    const {base, why} = serverAddress(typed);
    if (!base) return {why};
    let said;
    try {
        const r = await toServer().fetch(`${base}api/status`, {credentials: 'include', headers: {'x-sourhouse': '1', origin: new URL(base).origin}, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10_000)});
        said = r.headers.get('content-type')?.includes('json') ? await r.json() : null;
    } catch {
        return {why: 'away'};
    }
    if (said?.service !== 'sourhouse') return {why: 'other'};
    // without a login a server that keeps nothing is of no use from elsewhere
    if (!said.login && !said.projects) return {why: 'closed'};
    const before = settings.server ?? '';
    keep({server: base});
    makeAnswers();
    return {base, another: before !== base};
}
async function disconnect() {
    keep({server: ''});
    await toServer().clearStorageData();
    makeAnswers();
}

/** Signing in at the own server happens on the provider's pages, in a window that has nothing of this program. It ends where the server sends one back to its page. */
let login = null;
function signIn() {
    if (!settings.server) return;
    if (login) return login.focus();
    const base = new URL(settings.server), api = `${base.pathname}api/`;
    const w = login = new BrowserWindow({parent: window, width: 520, height: 720, title: t('login', {host: base.host}), webPreferences: {session: toServer(), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false}});
    if (!mac) w.setMenu(null);
    // whose page it is stays readable, whatever the page calls itself
    w.on('page-title-updated', e => e.preventDefault());
    const {webContents: c} = w;
    const look = (event, url) => {
        const to = URL.canParse(url) ? new URL(url) : null;
        if (!to || !['https:', 'http:'].includes(to.protocol)) return event.preventDefault();
        const host = to.host;
        if (to.origin === base.origin && to.pathname.startsWith(base.pathname) && !to.pathname.startsWith(api)) {
            event.preventDefault();
            const trouble = to.searchParams.get('login');
            w.destroy();
            void window?.loadURL(`${ORIGIN}/${trouble ? `?login=${encodeURIComponent(trouble)}` : ''}`);
        } else w.setTitle(t('login', {host}));
    };
    c.on('will-redirect', look);
    c.on('will-navigate', look);
    c.setWindowOpenHandler(({url}) => {
        if (url.startsWith('https://')) void shell.openExternal(url);
        return {action: 'deny'};
    });
    w.on('closed', () => (login = null));
    w.loadURL(`${settings.server}api/login`).catch(e => {
        // the way back to the page is stopped above, and that counts as broken off
        if (e.code !== 'ERR_ABORTED' && !w.isDestroyed()) {
            w.destroy();
            void window?.loadURL(`${ORIGIN}/?login=unavailable`);
        }
    });
}

// ---- a person's own AI program

let calm;
/**
 * A window that is minimised or covered is slowed down by Chromium: timers once a second, after some minutes once a minute, and nothing is painted. That is
 * right as long as nobody asks, and is lifted only while somebody does, and a moment longer, as programs ask several times in a row.
 */
function awake(yes) {
    clearTimeout(calm);
    const set = slow => { if (window && !window.isDestroyed()) window.webContents.setBackgroundThrottling(slow); };
    if (yes) set(false);
    else calm = setTimeout(() => set(true), 3000);
}
/** Programs that can only start a command start this one. It has to stay in one place: an AppImage and the portable program lie somewhere else at every start. */
const BETWEEN = 'sourhouse3d-mcp.mjs', between = join(folder, BETWEEN);
function startMcp() {
    mcp = makeMcp({
        folder, between, opened: () => {
            try {
                copyFileSync(app.isPackaged ? join(process.resourcesPath, BETWEEN) : join(root, 'mcp', BETWEEN), between);
            } catch (e) {
                console.error('the go-between could not be laid down:', e.code ?? e.name);
            }
        }, busy: awake, toPage: x => window?.webContents.send('mcp', x), gone: id => { if (window && !window.isDestroyed()) window.webContents.send('mcpGone', id); },
        closed: () => (closing === 'open' ? '' : 'SourHouse3D is about to be closed, or waits for the person to answer whether the house shall be saved.'),
    });
    void mcp.start();
}
/** The package for Claude Desktop, of this very version, to where people look for what they double-click. */
function layPackage() {
    const name = `SourHouse3D-${VERSION}.mcpb`, to = join(app.getPath('downloads'), name);
    copyFileSync(app.isPackaged ? join(process.resourcesPath, 'SourHouse3D.mcpb') : join(root, 'made/SourHouse3D.mcpb'), to);
    shell.showItemInFolder(to);
    return {name};
}

// ---- closing: nothing gets lost, and a file that is behind is asked about

/** 'open' → 'asking' (the page is saving) → 'may' */
let closing = 'open', restart = false, patience;
/** the page is up and will answer. Before that nobody can have changed anything, and waiting for it would look like a program that hangs */
let up = false;
function askPage() {
    if (closing === 'asking') return;
    if (!up) return leave();
    closing = 'asking';
    window.webContents.send('closing');
    const wait = () => (patience = setTimeout(async () => {
        if (await ask({type: 'warning', message: t('silent'), detail: t('silent.more'), buttons: [t('silent.wait'), t('silent.leave')], cancelId: 0}) === 1) leave();
        else if (closing === 'asking') wait();
    }, 8000));
    wait();
}
function leave() {
    clearTimeout(patience);
    closing = 'may';
    if (restart) app.relaunch({execPath: process.env.APPIMAGE || process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, args: process.argv.slice(1).filter(a => !filesOf([a], process.cwd()).length)});
    // Chromium writes localStorage with some delay, and an end does not always wait for that: which house was open last would be forgotten
    session.defaultSession.flushStorageData();
    setTimeout(() => window?.close(), 100);
}
/** What the page has to say when it is about to be closed: 'save' = save the file and ask again, 'stay' */
async function bye({saved, behind, asked}) {
    clearTimeout(patience);
    if (closing !== 'asking') return 'stay';
    if (saved && !behind) return leave(), 'leave';
    // it was to be saved, and the person has thought better of it
    if (asked) return stay();
    const q = saved
        ? {message: t('behind', {name: page.name, file: page.file?.name ?? ''}), detail: t('behind.more'), buttons: [t('behind.save'), t('behind.leave'), t('cancel')]}
        : {type: 'warning', message: t('unsaved', {name: page.name}), detail: t('unsaved.more'), buttons: [t('unsaved.save'), t('unsaved.leave'), t('cancel')]};
    const a = await ask({...q, defaultId: 0, cancelId: 2});
    if (a === 0) return 'save';
    if (a === 1) return leave(), 'leave';
    return stay();
}
function stay() {
    closing = 'open';
    restart = false;
    return 'stay';
}
/** Closes and starts anew. An AppImage and the portable program for Windows unpack themselves into a folder that is gone by then: the file somebody started counts. */
async function again() {
    restart = true;
    window?.close();
}

// ---- the window

function createWindow() {
    const {bounds, maximized, full} = placed(settings.window, screen.getAllDisplays().map(d => d.workArea));
    const w = window = new BrowserWindow({
        ...bounds, minWidth: 480, minHeight: 400, show: false, title: 'SourHouse3D', backgroundColor: nativeTheme.shouldUseDarkColors ? '#2a2a2c' : '#ffffff',
        ...(process.platform === 'linux' ? {icon: ICON} : {}),
        webPreferences: {preload: join(root, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: false, spellcheck: false, navigateOnDragDrop: false},
    });
    if (maximized) w.maximize();
    if (full) w.setFullScreen(true);
    const remember = () => keep({window: {...w.getNormalBounds(), maximized: w.isMaximized(), full: w.isFullScreen()}});
    w.once('ready-to-show', () => w.show());
    w.on('close', e => {
        remember();
        if (closing === 'may') return;
        e.preventDefault();
        askPage();
    });
    w.on('closed', () => {
        window = null;
        mcp.stop();
        // the licences may still be open, and would keep a program running that nobody sees
        app.quit();
    });
    const {webContents: c} = w;
    // the page wants to keep somebody because something is not saved: that was asked about already
    c.on('will-prevent-unload', e => { if (closing === 'may') e.preventDefault(); });
    c.on('did-start-navigation', d => {
        if (!d.isMainFrame || d.isSameDocument) return;
        waiting ??= [];
        up = false;
        mcp.pageIsGone();
    });
    c.on('render-process-gone', async (_, {reason}) => {
        if (closing === 'may' || reason === 'clean-exit') return;
        clearTimeout(patience);
        console.error('the page is gone:', reason);
        mcp.pageIsGone();
        closing = 'open';
        if (await ask({type: 'error', message: t('gone'), detail: t('gone.more'), buttons: [t('gone.again'), t('quit')], cancelId: 0}) === 0) c.reload();
        else leave();
    });
    void c.loadURL(`${ORIGIN}/`);
}

/** For every page there ever is in this program, also one nobody thought of. */
app.on('web-contents-created', (_, c) => {
    c.on('will-attach-webview', e => e.preventDefault());
    c.on('will-navigate', (e, url) => {
        if (c.session !== session.defaultSession) return;
        const to = URL.canParse(url) ? new URL(url) : null, ours = to?.protocol === `${SCHEME}:` && to.host === 'app';
        if (ours && c === window?.webContents && to.pathname === '/') return;
        e.preventDefault();
        if (ours && c === window?.webContents && to.pathname === '/api/login') signIn();
    });
    c.setWindowOpenHandler(({url}) => {
        const to = URL.canParse(url) ? new URL(url) : null;
        if (to?.href === `${ORIGIN}/licences.txt`) showLicences();
        else if (to?.protocol === 'https:' && (OUTSIDE.includes(to.host))) void shell.openExternal(to.href);
        return {action: 'deny'};
    });
});

/** What the page may ask for (preload.cjs). Only the page itself, in the one window, is answered. */
const COMMANDS = {
    begin: () => {
        const those = waiting ?? [];
        waiting = null;
        return {files: those, server: settings.server || '', software, platform: process.platform};
    },
    state: raw => {
        up = true;
        const {lang, theme, name, file, behind, menus} = raw && typeof raw === 'object' ? raw : {};
        const l = lang === 'de' ? 'de' : 'en', th = ['light', 'dark'].includes(theme) ? theme : 'system';
        if (l !== settings.lang || th !== settings.theme) keep({lang: l, theme: th});
        t = say(l);
        if (nativeTheme.themeSource !== th) nativeTheme.themeSource = th;
        page = {menus: checkedMenus(menus), name: typeof name === 'string' ? name.slice(0, 120) : '', file: null, behind: behind === true};
        try {
            if (file) page.file = {name: files.path(file).split(/[\\/]/).at(-1), path: files.path(file)};
        } catch { /* forgotten: it is asked for with the next save */ }
        window.setTitle([`${page.behind ? '• ' : ''}${page.name}`, page.file?.name, 'SourHouse3D'].filter(Boolean).join(' – '));
        if (mac) {
            window.setRepresentedFilename(page.file?.path ?? '');
            window.setDocumentEdited(page.behind);
        }
        drawMenu();
    },
    pickOpen, pickSave,
    read: id => files.read(id),
    write: async (id, bytes) => {
        const r = await files.write(id, bytes);
        files.used(files.path(id));
        return r;
    },
    /** the path comes from the preload, which has it from Chromium: a page cannot invent it */
    dropped: path => {
        if (!filesOf([String(path)], '/').length) return null;
        files.used(path);
        return files.grant(path);
    },
    edit: what => { if (['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll', 'delete'].includes(what)) window.webContents[what](); },
    mcpReady: () => mcp.pageIsUp(), mcpAnswer: it => mcp.answer(it), mcp: (what, x) => (what === 'package' ? layPackage() : mcp.ask(what, x)),
    connect, disconnect, about: () => void showAbout(),
    bye: o => bye({saved: o?.saved === true, behind: o?.behind === true, asked: o?.asked === true}),
    noGraphics: async () => {
        if (settings.toldGraphics && !software) return;
        if (software) return void await ask({type: 'warning', message: t('graphics'), detail: t('graphics.still'), buttons: [t('ok')]});
        if (await ask({type: 'warning', message: t('graphics'), detail: t('graphics.more'), buttons: [t('graphics.software'), t('graphics.leave')], defaultId: 0, cancelId: 1}) === 0) {
            keep({software: true});
            await again();
        // it is in the help menu; the same question at every start would be a nuisance
        } else keep({toldGraphics: true});
    },
};
ipcMain.handle('ask', (e, what, ...more) => {
    if (!window || e.senderFrame !== window.webContents.mainFrame || new URL(e.senderFrame.url).host !== 'app' || !Object.hasOwn(COMMANDS, what)) throw new Error('nobody may ask that');
    return COMMANDS[what](...more);
});

async function start() {
    await app.whenReady();
    if (settings.lang !== 'de' && settings.lang !== 'en') settings.lang = app.getLocale().startsWith('de') ? 'de' : 'en';
    t = say(settings.lang);
    if (['light', 'dark'].includes(settings.theme)) nativeTheme.themeSource = settings.theme;
    files = new Files(folder);
    files.changed = () => drawMenu(true);
    keys = makeKeys({folder,
        safe: {
            // 'basic_text': Chromium's own stand-in on a Linux without a keyring, with a password everybody knows
            ready: async () => (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text') && await safeStorage.isAsyncEncryptionAvailable(),
            lock: text => safeStorage.encryptStringAsync(text), open: async bytes => (await safeStorage.decryptStringAsync(bytes)).result,
        },
        ask: async () => ['session', 'plain', 'no'][await ask({type: 'warning', message: t('key'), detail: t('key.more'), buttons: [t('key.session'), t('key.plain'), t('cancel')], defaultId: 0, cancelId: 2})],
    });
    makeAnswers();
    const pages = makePages(join(root, 'page')), ours = session.defaultSession;
    protocol.handle(SCHEME, request => {
        const url = new URL(request.url);
        if (url.host !== 'app') return new Response(null, {status: 404});
        if (url.pathname.startsWith('/api/')) return api(request);
        return ['GET', 'HEAD'].includes(request.method) ? pages(url.pathname) : new Response(null, {status: 405});
    });
    // the policy of the page forbids it already; this holds for everything else in that session too
    ours.webRequest.onBeforeRequest(({url}, go) => go({cancel: !/^(sourhouse|blob|data|devtools|chrome-extension):/.test(url)}));
    // pictures from the clipboard, and that the houses are not cleared away when the disk gets full
    const allowed = ['clipboard-read', 'clipboard-sanitized-write', 'persistent-storage'], mine = c => c !== null && c === window?.webContents;
    ours.setPermissionRequestHandler((c, what, answer) => answer(mine(c) && allowed.includes(what)));
    ours.setPermissionCheckHandler((c, what) => mine(c) && allowed.includes(what));
    // an export is a download of the page: the system asks where to
    ours.on('will-download', (_, item) => item.setSaveDialogOptions({defaultPath: join(place(), item.getFilename())}));
    drawMenu(true);
    hand(handed);
    startMcp();
    createWindow();
}

app.on('second-instance', (_, __, ___, data) => {
    if (Array.isArray(data?.files)) hand(data.files.filter(f => typeof f === 'string' && filesOf([f], '/').length));
    front();
});
// macOS hands files over like this, also before the program is ready
app.on('open-file', (e, path) => {
    e.preventDefault();
    if (files) {
        hand(filesOf([path], '/'));
        front();
    } else handed.push(...filesOf([path], '/'));
});
// one house, one window: without it there is nothing left to do, on macOS either
app.on('window-all-closed', () => app.quit());

if (!first) app.quit();
else start().catch(e => {
    console.error(e);
    dialog.showErrorBox(t('broken'), String(e.message));
    app.exit(1);
});
