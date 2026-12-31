#!/usr/bin/env node
// What a version means for a release: docs/releasing.md. Used by .github/workflows/release.yml and by npm itself before it publishes.
//   node scripts/release.mjs check v1.0.0-dev.1    is this tag ready to go out?
//   node scripts/release.mjs notes                 what CHANGELOG.md says about this version
//   node scripts/release.mjs files <folder> [linux | mac | win]   is the desktop application there, for this system or for all?
//   node scripts/release.mjs publish               (npm calls it) stops a trial version on its way to "latest"
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-(dev|beta|rc)\.(\d+))?$/;
/** where a version goes: the dist-tag on npm, the moving tags of the image, and whether GitHub calls it a pre-release */
export function plan(version) {
    const m = VERSION.exec(version);
    if (!m) throw new Error(`${version} is no version of ours: 1.2.3, 1.2.3-dev.0, 1.2.3-beta.0 or 1.2.3-rc.0`);
    const [, major, minor, patch, kind] = m;
    if (Number(minor) > 24) throw new Error(`after ${major}.24 comes ${Number(major) + 1}.0`);
    // the betas of the very first version are what everybody gets: there is no final one yet that they could push aside
    const first = kind === 'beta' && `${major}.${minor}.${patch}` === '1.0.0';
    const npm = !kind || first ? 'latest' : kind === 'dev' ? 'dev' : 'next';
    return {npm, prerelease: npm !== 'latest', image: [version, ...(kind ? [npm] : [`${major}.${minor}`, major, 'latest'])]};
}
/** The files of the desktop application, as desktop/electron-builder.yml names them. README.md tells people which one is theirs. */
export const desktopFiles = v => ({
    win: [`SourHouse3D-Setup-${v}.exe`, `SourHouse3D-${v}-portable-x64.exe`, `SourHouse3D-${v}-portable-arm64.exe`],
    mac: [`SourHouse3D-${v}-universal.dmg`, `SourHouse3D-${v}-universal-mac.zip`],
    // the last one is for every system: what connects Claude Desktop (docs/mcp.md)
    linux: [`SourHouse3D-${v}-x86_64.AppImage`, `SourHouse3D-${v}-arm64.AppImage`, `sourhouse3d_${v}_amd64.deb`, `sourhouse3d_${v}_arm64.deb`, `SourHouse3D-${v}.mcpb`],
});
/** the section of one version, without its heading */
export function notes(changelog, version) {
    const lines = changelog.split('\n'), from = lines.findIndex(l => l.startsWith('## ') && l.slice(3).split(/\s/)[0] === version);
    if (from < 0) return '';
    const to = lines.findIndex((l, i) => i > from && l.startsWith('## '));
    return lines.slice(from + 1, to < 0 ? undefined : to).join('\n').trim();
}
/** @returns what is in the way; nothing: it may go out */
export function problems({pkg, changelog, tag}) {
    const list = [];
    let p = null;
    try {
        p = plan(pkg.version);
    } catch (e) {
        list.push(e.message);
    }
    if (tag !== undefined && tag !== `v${pkg.version}`) list.push(`the tag is ${tag}, package.json says ${pkg.version}`);
    if (pkg.private) list.push('package.json says "private": the maintainer has not released this program yet (docs/releasing.md)');
    if (p && !notes(changelog, pkg.version)) list.push(`CHANGELOG.md has nothing about ${pkg.version}`);
    return list;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    const pkg = JSON.parse(read('package.json')), changelog = read('CHANGELOG.md'), [what, tag] = process.argv.slice(2);
    const list = [];
    if (what === 'check' && tag) {
        list.push(...problems({pkg, changelog, tag}));
        // lines for $GITHUB_OUTPUT
        if (!list.length) for (const [k, v] of Object.entries(plan(pkg.version))) console.log(`${k}=${[v].flat().join(' ')}`);
    } else if (what === 'publish') {
        list.push(...problems({pkg, changelog}));
        const {npm} = list.length ? {} : plan(pkg.version), given = process.env.npm_config_tag ?? 'latest';
        if (npm && given !== npm) list.push(`${pkg.version} belongs to the dist-tag "${npm}", not "${given}": npm publish --tag ${npm}`);
    } else if (what === 'notes') {
        // on the page of a release a link to a file of the repository would lead nowhere
        const files = `${pkg.repository.url.replace(/^git\+|\.git$/g, '')}/blob/v${pkg.version}/`;
        console.log(notes(changelog, pkg.version).replace(/\]\((?!https?:|#)/g, `](${files}`));
    }
    else if (what === 'files' && tag) {
        const all = desktopFiles(pkg.version), wanted = process.argv[4] ? all[process.argv[4]] ?? [] : Object.values(all).flat();
        const there = existsSync(tag) ? readdirSync(tag).filter(f => /\.(exe|dmg|zip|AppImage|deb|mcpb)$/.test(f)) : [];
        if (!wanted.length) list.push('there is linux, mac and win');
        for (const f of wanted) if (!there.includes(f)) list.push(`missing: ${join(tag, f)}`);
        for (const f of there) if (!Object.values(all).flat().includes(f)) list.push(`nobody knows this one: ${join(tag, f)}`);
    } else list.push('check <tag>, notes, files <folder> or publish');
    for (const l of list) console.error(l);
    process.exitCode = list.length ? 1 : 0;
}
