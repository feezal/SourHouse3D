import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {expect, test} from 'vitest';
import {channel, say, settings, steps, unit, type Step} from '../server/service.mjs';

const CLI = join(import.meta.dirname, '../server/cli.mjs'), VERSION = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {version: string}).version;
const HERE = {node: '/usr/bin/node', cli: '/usr/lib/node_modules/sourhouse3d/server/cli.mjs', version: '1.0.0'};
const cli = (...args: string[]) => {
    const r = spawnSync(process.execPath, [CLI, ...args], {encoding: 'utf8'});
    return {code: r.status, out: r.stdout, err: r.stderr};
};
const commands = (l: Step[]) => l.flatMap(s => (s.run ? [s.run.join(' ')] : []));

test('installs with a user of its own; secrets are for root and the service only', () => {
    const l = steps('install', HERE);
    expect(commands(l)).toEqual([expect.stringMatching(/^useradd --system .* sourhouse3d$/), 'systemctl daemon-reload', 'systemctl enable sourhouse3d', 'systemctl restart sourhouse3d']);
    expect(l.flatMap(s => (s.folder ? [[s.folder, s.mode, s.owner, s.group]] : []))).toEqual([['/var/lib/sourhouse3d', 0o700, 'sourhouse3d', 'sourhouse3d'], ['/etc/sourhouse3d', 0o750, 'root', 'sourhouse3d']]);
    const env = l.find(s => s.file?.endsWith('.env'))!;
    // what somebody has written there survives the next --install
    expect([env.mode, env.owner, env.group, env.keep]).toEqual([0o640, 'root', 'sourhouse3d', true]);
    expect(commands(steps('install', {...HERE, user: true}))).toHaveLength(3);
});
test('refuses a place the service could not read', () => {
    for (const cli of ['/home/anna/.npm/_npx/1/node_modules/sourhouse3d/server/cli.mjs', '/root/x/cli.mjs', '/tmp/x/cli.mjs']) expect(() => steps('install', {...HERE, cli})).toThrow(/npm install -g/);
    expect(() => steps('install', {...HERE, node: '/home/anna/.nvm/versions/node/v24.0.0/bin/node'})).toThrow(/npm install -g/);
});
test('an update stays on its channel unless told otherwise, and lets the new version write the unit', () => {
    expect([channel('1.0.0-dev.3'), channel('1.0.0-beta.1'), channel('1.0.0-rc.0'), channel('1.2.3')]).toEqual(['dev', 'next', 'next', 'latest']);
    expect(commands(steps('update', {...HERE, version: '1.0.0-dev.3'}))).toEqual(['npm install --global sourhouse3d@dev', `/usr/bin/node ${HERE.cli} --install`]);
    expect(commands(steps('update', {...HERE, wanted: '1.1.0'}))[0]).toBe('npm install --global sourhouse3d@1.1.0');
    for (const wanted of ['--global', 'x y', 'https://example.org/x.tgz', '../x']) expect(() => steps('update', {...HERE, wanted})).toThrow(/no version/);
});
test('removing the service leaves the houses alone; only --purge takes them', () => {
    const removed = (l: Step[]) => l.flatMap(s => (s.remove ? [s.remove] : []));
    expect(removed(steps('uninstall', {...HERE, user: true}))).toEqual(['/etc/systemd/system/sourhouse3d.service']);
    expect(removed(steps('uninstall', {...HERE, user: true, purge: true}))).toEqual(['/etc/systemd/system/sourhouse3d.service', '/var/lib/sourhouse3d', '/etc/sourhouse3d']);
});
test('the unit: paths with odd characters stay one word, and the settings switch nothing on by themselves', () => {
    expect(unit({node: '/usr/bin/node', cli: '/opt/my "100% $x"/cli.mjs'})).toContain('ExecStart=/usr/bin/node "/opt/my \\"100%% $$x\\"/cli.mjs" --data-dir /var/lib/sourhouse3d\n');
    expect(() => unit({node: '/x\ny', cli: '/c'})).toThrow();
    expect(settings().split('\n').filter(l => l && !l.startsWith('#'))).toEqual(['SH_PORT=5274', 'SH_LISTEN=127.0.0.1']);
    expect(say({run: ['useradd', '--comment', 'a b']})).toBe("run     useradd --comment 'a b'");
});
// where there is a systemd it reads the unit itself; --root keeps the machine's own out of it
test.skipIf(spawnSync('systemd-analyze', ['--version']).status !== 0)('systemd understands the unit', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sh-unit-'));
    try {
        const file = join(dir, 'sourhouse3d.service');
        writeFileSync(file, unit({node: process.execPath, cli: CLI}));
        const r = spawnSync('systemd-analyze', ['verify', '--man=no', file], {encoding: 'utf8'});
        expect((r.stdout + r.stderr).split('\n').filter(l => l.includes('sourhouse3d'))).toEqual([]);
    } finally {
        rmSync(dir, {recursive: true});
    }
});
test('the command: version, help, a dry run that does nothing, and clear words for a mistake', () => {
    expect(cli('--version')).toEqual({code: 0, out: `${VERSION}\n`, err: ''});
    expect(cli('--help').out).toContain('--install');
    const dry = cli('--uninstall', '--purge', '--dry-run');
    expect([dry.code, dry.out]).toEqual([0, expect.stringContaining('remove  /var/lib/sourhouse3d')]);
    expect(existsSync('/etc/systemd/system/sourhouse3d.service')).toBe(false);
    for (const args of [['--nonsense'], ['stray'], ['--purge'], ['--dry-run'], ['--install', '--status'], ['--install', '1.0.0']]) expect(cli(...args).code, args.join(' ')).toBe(2);
});
