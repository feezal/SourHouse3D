// All the page gets of the application: a few functions, none of which takes or gives a path, an address of a channel or anything of Electron's.
// main/index.mjs checks what comes through here once more.
const {contextBridge, ipcRenderer, webUtils} = require('electron');
const ask = (what, ...more) => ipcRenderer.invoke('ask', what, ...more);
const hear = channel => fn => void ipcRenderer.on(channel, (_, x) => fn(x));

contextBridge.exposeInMainWorld('sourhouseDesktop', {
    begin: () => ask('begin'),
    state: s => ask('state', s),
    pickOpen: endings => ask('pickOpen', endings),
    pickSave: name => ask('pickSave', name),
    read: id => ask('read', id),
    write: (id, bytes) => ask('write', id, bytes),
    dropped: file => {
        const path = webUtils.getPathForFile(file);
        return path ? ask('dropped', path) : Promise.resolve(null);
    },
    edit: what => ask('edit', what),
    connect: address => ask('connect', address),
    disconnect: () => ask('disconnect'),
    about: () => ask('about'),
    noGraphics: () => ask('noGraphics'),
    bye: o => ask('bye', o),
    onMcp: fn => {
        hear('mcp')(fn);
        void ask('mcpReady');
    },
    onMcpGone: hear('mcpGone'),
    mcpAnswer: answer => ask('mcpAnswer', answer),
    mcp: (what, x) => ask('mcp', what, x),
    onOpen: hear('open'),
    onRun: hear('run'),
    onClosing: hear('closing'),
});
