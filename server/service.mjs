// SourHouse3D as a service of systemd. What is to be done is first written down as a list of steps, which --dry-run shows and the tests read,
// and only then carried out.
import {spawnSync} from 'node:child_process';
import {chmodSync, chownSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';

export const NAME = 'sourhouse3d', DATA = `/var/lib/${NAME}`, ETC = `/etc/${NAME}`, ENV = `${ETC}/${NAME}.env`, UNIT = `/etc/systemd/system/${NAME}.service`;

/** a word of a command in a unit file: systemd reads %, $, quotes and backslashes itself */
const word = s => {
    if (/[\n\r]/.test(s)) throw new Error('a path with a line break');
    return /^[\w./@+:=-]+$/.test(s) ? s : `"${s.replace(/[\\"]/g, '\\$&').replaceAll('%', '%%').replaceAll('$', '$$$$')}"`;
};

// No MemoryDenyWriteExecute: Node compiles while it runs.
export const unit = ({node, cli}) => `# Written by "${NAME} --install" and written anew by it; own changes belong in: systemctl edit ${NAME}
[Unit]
Description=SourHouse3D, model your own house
Documentation=https://github.com/feezal/SourHouse3D
After=network-online.target
Wants=network-online.target

[Service]
Type=exec
User=${NAME}
Group=${NAME}
EnvironmentFile=${ENV}
ExecStart=${word(node)} ${word(cli)} --data-dir ${DATA}
WorkingDirectory=${DATA}
Restart=on-failure
RestartSec=5
UMask=0077
MemoryMax=512M
LimitCORE=0

ProtectSystem=strict
ReadWritePaths=${DATA}
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
NoNewPrivileges=yes
CapabilityBoundingSet=
AmbientCapabilities=
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectControlGroups=yes
ProtectClock=yes
ProtectHostname=yes
ProtectProc=invisible
ProcSubset=pid
RestrictNamespaces=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
LockPersonality=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK
SystemCallArchitectures=native
SystemCallFilter=@system-service
SystemCallErrorNumber=EPERM

[Install]
WantedBy=multi-user.target
`;

export const settings = () => `# Settings of the service ${NAME}. After a change: systemctl restart ${NAME}
# What each of them means: server/README.md in the package.

SH_PORT=5274
# Only this machine. For others: put a web server with HTTPS in front, or set another address here,
# which needs a login (below) or SH_OPEN=yes.
SH_LISTEN=127.0.0.1

# What the page is called for those who open it
#SH_URL=https://house.example.org/

# Without a login: everybody who can open the page may use the assistant and sees and changes all houses.
#SH_OPEN=yes

# A login with an OpenID Connect provider; all three, and SH_URL.
# The secret goes into the file, not here:  install -m 640 -o root -g ${NAME} /dev/stdin ${ETC}/oidc-client-secret
#SH_OIDC_ISSUER=https://auth.example.org/application/o/house/
#SH_OIDC_CLIENT_ID=
#SH_OIDC_CLIENT_SECRET_FILE=${ETC}/oidc-client-secret
# The root certificate of a CA of your own
#NODE_EXTRA_CA_CERTS=/usr/local/share/ca-certificates/my-root.crt
`;

/** the dist-tag of npm that goes on where this version comes from: nobody gets from a finished version to a trial one unasked */
export const channel = version => (/-dev\b/.test(version) ? 'dev' : version.includes('-') ? 'next' : 'latest');

const run = (...command) => ({run: command});
export function steps(what, {node, cli, version, wanted, purge, user = false}) {
    if (what === 'install') {
        // the service sees no home directories and no /tmp but its own
        for (const p of [node, cli]) if (/^\/(home|root|tmp|run\/user)\//.test(p)) throw new Error(`${p} lies where the service cannot read it. Install Node.js and ${NAME} for the whole system (npm install -g as root).`);
        return [
            ...(user ? [] : [run('useradd', '--system', '--user-group', '--no-create-home', '--home-dir', DATA, '--shell', '/usr/sbin/nologin', '--comment', 'SourHouse3D', NAME)]),
            {folder: DATA, mode: 0o700, owner: NAME, group: NAME},
            {folder: ETC, mode: 0o750, owner: 'root', group: NAME},
            {file: ENV, mode: 0o640, owner: 'root', group: NAME, text: settings(), keep: true},
            {file: UNIT, mode: 0o644, owner: 'root', group: 'root', text: unit({node, cli})},
            run('systemctl', 'daemon-reload'), run('systemctl', 'enable', NAME), run('systemctl', 'restart', NAME),
        ];
    }
    if (what === 'update') {
        const to = wanted ?? channel(version);
        if (!/^[a-z0-9][\w.-]*$/i.test(to)) throw new Error(`"${to}" is no version`);
        // the new version writes its own unit
        return [run('npm', 'install', '--global', `${NAME}@${to}`), run(node, cli, '--install')];
    }
    if (what === 'status') return [run('systemctl', 'status', '--no-pager', NAME)];
    return [
        run('systemctl', 'disable', '--now', NAME), {remove: UNIT}, run('systemctl', 'daemon-reload'),
        ...(purge ? [{remove: DATA}, {remove: ETC}, ...(user ? [run('userdel', NAME)] : [])] : []),
    ];
}

const octal = m => m.toString(8).padStart(4, '0');
export const say = s => (s.run ? `run     ${s.run.map(w => (/^[\w./@:=-]+$/.test(w) ? w : `'${w}'`)).join(' ')}`
    : s.folder ? `folder  ${s.folder}  ${octal(s.mode)} ${s.owner}:${s.group}`
        : s.file ? `write   ${s.file}  ${octal(s.mode)} ${s.owner}:${s.group}${s.keep ? '  (only if it is not there yet)' : ''}`
            : `remove  ${s.remove}`);

const id = (flag, name) => {
    const r = spawnSync('id', [flag, name], {encoding: 'utf8'});
    return r.status === 0 ? Number(r.stdout) : null;
};
const group = name => {
    const r = spawnSync('getent', ['group', name], {encoding: 'utf8'});
    return Number(r.stdout?.split(':')[2]);
};
function carryOut(s) {
    if (s.run) {
        const r = spawnSync(s.run[0], s.run.slice(1), {stdio: 'inherit'});
        if (r.status !== 0) throw Object.assign(new Error(`"${s.run.join(' ')}" failed${r.error ? `: ${r.error.message}` : ''}`), {status: r.status});
    } else if (s.remove) rmSync(s.remove, {recursive: true, force: true});
    else {
        const mine = path => {
            chownSync(path, id('-u', s.owner), group(s.group));
            chmodSync(path, s.mode);
        };
        if (s.folder) {
            mkdirSync(s.folder, {recursive: true, mode: 0o700});
            mine(s.folder);
        } else if (!s.keep || !existsSync(s.file)) {
            mkdirSync(dirname(s.file), {recursive: true});
            const part = `${s.file}.part`;
            writeFileSync(part, s.text, {mode: 0o600});
            mine(part);
            renameSync(part, s.file);
        }
    }
}

/** @returns what the process should end with */
export function perform(what, {dry = false, ...about}) {
    try {
        const list = steps(what, {...about, user: id('-u', NAME) !== null});
        if (dry) {
            for (const s of list) console.log(say(s) + (s.text ? `\n${s.text.replace(/^/gm, '        | ').trimEnd()}` : ''));
            return 0;
        }
        if (what === 'status') return spawnSync(list[0].run[0], list[0].run.slice(1), {stdio: 'inherit'}).status ?? 1;
        if (process.getuid?.() !== 0) throw new Error(`this needs root: sudo ${NAME} --${what}`);
        if (!existsSync('/run/systemd/system')) throw new Error('systemd is not running here');
        if (what === 'uninstall' && !existsSync(UNIT)) list.splice(0, 1);
        for (const s of list) {
            if (what !== 'update') console.log(say(s));
            carryOut(s);
        }
        if (what === 'install') console.log(`\nThe service is started. Its settings: ${ENV}\nWhat it says: journalctl -u ${NAME}`);
        if (what === 'uninstall' && !about.purge) console.log(`\nThe houses in ${DATA} and the settings in ${ETC} are still there. The program itself goes with: npm uninstall -g ${NAME}`);
        return 0;
    } catch (e) {
        console.error(e.message);
        return 1;
    }
}
