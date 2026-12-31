import {spawnSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {expect, test} from 'vitest';
import {notes, plan, problems} from '../scripts/release.mjs';

const ROOT = join(import.meta.dirname, '..'), read = (f: string) => readFileSync(join(ROOT, f), 'utf8');
type Lock = {version: string; dependencies: Record<string, string>; packages: Record<string, {version?: string}>};
const pkg = JSON.parse(read('package.json')) as {version: string; private?: boolean; engines: {node: string}; dependencies: Record<string, string>}, lock = JSON.parse(read('package-lock.json')) as Lock;

test('a trial version never becomes what people get without asking, the betas of 1.0.0 do', () => {
    expect(plan('1.0.0-dev.0')).toEqual({npm: 'dev', prerelease: true, image: ['1.0.0-dev.0', 'dev']});
    expect(plan('1.0.0-beta.2')).toEqual({npm: 'latest', prerelease: false, image: ['1.0.0-beta.2', 'latest']});
    expect(plan('1.1.0-beta.0')).toEqual({npm: 'next', prerelease: true, image: ['1.1.0-beta.0', 'next']});
    expect(plan('1.0.0-rc.0').image).toEqual(['1.0.0-rc.0', 'next']);
    expect(plan('2.3.4')).toEqual({npm: 'latest', prerelease: false, image: ['2.3.4', '2.3', '2', 'latest']});
    for (const v of ['1.0', '1.0.0-dev', '1.0.0-alpha.1', 'v1.0.0', '1.0.0+x', '1.25.0']) expect(() => plan(v), v).toThrow();
});
test('what is in the way of a release is said', () => {
    const changelog = '# Changelog\n\n## 1.0.0-dev.1 (2027-01-02)\n\n- new\n\n## 1.0.0-dev.0\n\n- first\n';
    expect(notes(changelog, '1.0.0-dev.1')).toBe('- new');
    expect(notes(changelog, '1.0.0-dev.0')).toBe('- first');
    expect(notes(changelog, '1.0.0')).toBe('');
    expect(problems({pkg: {version: '1.0.0-dev.1'}, changelog, tag: 'v1.0.0-dev.1'})).toEqual([]);
    expect(problems({pkg: {version: '1.0.0-dev.1', private: true}, changelog, tag: 'v1.0.0-dev.0'})).toHaveLength(2);
    expect(problems({pkg: {version: '1.0.0'}, changelog, tag: 'v1.0.0'})).toEqual([expect.stringContaining('CHANGELOG')]);
});
test('one version everywhere, and the changelog knows it', () => {
    expect([lock.version, lock.packages['']!.version]).toEqual([pkg.version, pkg.version]);
    expect(() => plan(pkg.version)).not.toThrow();
    expect(notes(read('CHANGELOG.md'), pkg.version)).not.toBe('');
});
test('the server installed alone and the one in the package use the same library', () => {
    expect(pkg.dependencies).toEqual((JSON.parse(read('server/package.json')) as Lock).dependencies);
    const alone = JSON.parse(read('server/package-lock.json')) as Lock;
    for (const [name, p] of Object.entries(alone.packages)) if (name) expect(lock.packages[name]?.version, name).toBe(p.version);
});
test('every address names the same repository, or npm and the workflows refuse the release', () => {
    const {repository} = JSON.parse(read('package.json')) as {repository: {url: string}}, own = /github\.com\/([^/]+\/[^/.]+)/.exec(repository.url)![1]!, image = `ghcr.io/${own.toLowerCase()}`;
    const files = ['package.json', 'desktop/package.json', 'README.md', 'README.de.md', 'server/README.md', 'server/service.mjs', 'docs/releasing.md', 'docs/self-hosting.md', 'docs/examples/compose.yaml', '.github/workflows/release.yml', '.github/workflows/desktop.yml'];
    for (const f of files) {
        const text = read(f);
        for (const [, n] of text.matchAll(/(?:github\.com\/|github:|github\.repository == ')([\w-]+\/sourhouse3d)\b/gi)) expect(n, f).toBe(own);
        for (const [i] of text.matchAll(/ghcr\.io\/[\w-]+\/[\w-]+/g)) expect(i, f).toBe(image);
    }
    expect(read('desktop/electron-builder.yml')).toContain(`appId: io.github.${own.split('/')[0]!.toLowerCase()}.sourhouse3d\n`);
    expect(read('desktop/main/index.mjs')).toContain(`setAppUserModelId('io.github.${own.split('/')[0]!.toLowerCase()}.sourhouse3d')`);
});
test('npm is stopped before a trial version goes out as "latest"', () => {
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts/release.mjs'), 'publish'], {encoding: 'utf8', env: {...process.env, npm_config_tag: plan(pkg.version).npm === 'latest' ? 'dev' : 'latest'}});
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(pkg.private ? /private/ : /dist-tag/);
});
test('the README says the same in both languages: the same parts, links, pictures and commands', () => {
    const [en, de] = ['README.md', 'README.de.md'].map(f => {
        const text = read(f), anchors = [...text.matchAll(/^#+ (.+)$/gm)].map(m => m[1]!.toLowerCase().replace(/[^\p{L}\p{N} -]/gu, '').replaceAll(' ', '-'));
        for (const [, a] of text.matchAll(/\]\(#([^)]+)\)/g)) expect(anchors, `${f} #${a}`).toContain(a);
        const files = [...text.matchAll(/(?:\]\(|src="|srcset="|href=")([^)"#]+)/g)].map(m => m[1]!).filter(l => !/^https?:/.test(l));
        for (const l of files) expect(existsSync(join(ROOT, l)), `${f} ${l}`).toBe(true);
        return {parts: [...text.matchAll(/^(#+) /gm)].map(m => m[1]), rows: text.match(/^\|/gm)!.length, points: text.match(/^(?:-|\d\.) /gm)!.length, links: files.filter(l => !/flag-|README\.(?:de\.)?md$/.test(l)).toSorted(), code: [...text.matchAll(/^(?:npm|npx) .*?(?=\s*#|$)/gm)].map(m => m[0])};
    });
    expect(de).toEqual(en);
});
