#!/usr/bin/env node
// The command `sourhouse3d`: the page and its server in one process, and the same as a service of systemd (service.mjs).
// Options win over the environment; both end up in the variables server.mjs reads.
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {VERSION} from './version.mjs';

const HELP = `sourhouse3d ${VERSION}: model your own house in the browser

  sourhouse3d [options]          serves the page and keeps the assistant's key, and the houses if you want that
    --port <n>                   default 5274
    --listen <address>           default 127.0.0.1; anything else needs a login or --open
    --data-dir <folder>          where things are kept, default ~/.local/share/sourhouse3d
    --url <address>              what the page is called, e.g. https://house.example.org/; needed for a login
    --open                       no login: everybody who reaches the page may use it, and its houses are kept here

  sourhouse3d --backup <folder>  copies all houses into a new folder, also while the server runs

  sourhouse3d --check-model <file>   looks at a model package (.sourmodel, or its JSON) and says what is wrong with it
    --picture <file.png>         draws it: front, right side, three-quarter view and plan; needs one picture for each model,
                                 so with several of them the id is added to the name
    --set <name>=<value>         with this size or parameter in the picture, e.g. --set width=1200 --set open=100

  As a service (systemd, needs root):
    --install                    sets up and starts the service sourhouse3d; again after an update by hand
    --update [version]           installs a newer version with npm and restarts the service
    --status                     what the service is doing
    --uninstall [--purge]        removes the service; with --purge also its settings, its user and ALL HOUSES it keeps
    --dry-run                    with these: only says what would be done

  -v, --version    -h, --help

Every setting: server/README.md in the package. The service reads them from /etc/sourhouse3d/sourhouse3d.env.`;

const wrong = why => {
    console.error(`${why}\nsourhouse3d --help says what there is`);
    process.exit(2);
};
let it;
try {
    it = parseArgs({allowPositionals: true, options: {
        port: {type: 'string'}, listen: {type: 'string'}, 'data-dir': {type: 'string'}, url: {type: 'string'}, open: {type: 'boolean'}, backup: {type: 'string'},
        'check-model': {type: 'string'}, picture: {type: 'string'}, set: {type: 'string', multiple: true},
        install: {type: 'boolean'}, update: {type: 'boolean'}, status: {type: 'boolean'}, uninstall: {type: 'boolean'}, purge: {type: 'boolean'}, 'dry-run': {type: 'boolean'},
        version: {type: 'boolean', short: 'v'}, help: {type: 'boolean', short: 'h'},
    }});
} catch (e) {
    wrong(e.message);
}
const {values: v, positionals} = it, service = ['install', 'update', 'status', 'uninstall'].filter(x => v[x]);
if (service.length > 1) wrong(`one at a time: --${service.join(', --')}`);
if (positionals.length > (v.update ? 1 : 0)) wrong(`what is "${positionals.at(-1)}"?`);
if (v.purge && !v.uninstall) wrong('--purge belongs to --uninstall');
if (v['dry-run'] && !service.length) wrong('--dry-run belongs to --install, --update, --status or --uninstall');

if ((v.picture || v.set) && !v['check-model']) wrong('--picture and --set belong to --check-model');

if (v.help) console.log(HELP);
else if (v.version) console.log(VERSION);
else if (service.length) {
    const {perform} = await import('./service.mjs');
    process.exitCode = perform(service[0], {version: VERSION, node: process.execPath, cli: fileURLToPath(import.meta.url), wanted: positionals[0], purge: v.purge, dry: v['dry-run']});
} else if (v['check-model'] !== undefined) {
    const {checkModel} = await import('./check-model.mjs');
    process.exitCode = await checkModel(v['check-model'], {picture: v.picture, set: v.set});
} else {
    const {env} = process;
    env.SH_DATA = v['data-dir'] ?? (env.SH_DATA || join(env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'sourhouse3d'));
    if (v.backup !== undefined) {
        process.argv[2] = v.backup;
        await import('./backup.mjs');
    } else {
        env.SH_WWW ||= fileURLToPath(new URL('../dist', import.meta.url));
        for (const [name, value] of [['SH_PORT', v.port], ['SH_LISTEN', v.listen], ['SH_URL', v.url], ['SH_OPEN', v.open && 'yes']]) if (value) env[name] = value;
        // as the first process of a container it would not hear these otherwise; whatever is written is written whole
        for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0));
        await import('./server.mjs');
        console.log(`the page: ${env.SH_URL || `http://localhost:${env.SH_PORT || 5274}/`}`);
    }
}
