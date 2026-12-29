// Writes licences.txt beside the page: the licence of every package something in the build comes from, and nothing else's.
// Read from what the bundler really took, so it is never out of date.
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import {dirname, join, sep} from 'node:path';

const LICENCE = /^(licen[cs]e|notice|copying)/i;
/** the folder of the package a file belongs to */
function home(file) {
    for (let d = dirname(file); d.includes(`${sep}node_modules${sep}`); d = dirname(d)) {
        const p = join(d, 'package.json');
        // some have small package.json files inside that only say how to read their modules
        if (existsSync(p) && JSON.parse(readFileSync(p, 'utf8')).version) return d;
    }
    return null;
}
export function licences(files) {
    const packages = new Map();
    for (const f of files) {
        const at = home(f);
        if (!at) continue;
        const texts = packages.get(at) ?? packages.set(at, new Set()).get(at);
        // fonts and decoders of other people lie in folders of their own, with their licences beside them
        for (const d of new Set([at, dirname(f)])) for (const n of readdirSync(d)) if (LICENCE.test(n) && statSync(join(d, n)).isFile()) texts.add(join(d, n));
    }
    const parts = [...packages].map(([at, texts]) => {
        const p = JSON.parse(readFileSync(join(at, 'package.json'), 'utf8')), from = typeof p.repository === 'string' ? p.repository : p.repository?.url ?? p.homepage ?? '';
        const head = `${p.name} ${p.version}\n${typeof p.license === 'string' ? p.license : 'see below'}${from ? `\n${from.replace(/^git\+/, '').replace(/\.git$/, '')}` : ''}`;
        const body = [...texts].toSorted().map(t => `${t.slice(at.length + 1)}:\n\n${readFileSync(t, 'utf8').trim()}`);
        return {name: p.name, text: [head, ...(body.length ? body : ['(The package brings no licence text of its own.)'])].join('\n\n')};
    }).toSorted((a, b) => (a.name < b.name ? -1 : 1));
    return `SourHouse3D is free software under the GNU Affero General Public License, version 3 only.
Built into it are parts of these packages, each under its own licence.

${parts.map(p => `${'='.repeat(80)}\n${p.text}\n`).join('\n')}`;
}

/** @returns two plugins that share what they saw: one for the page, one for its workers */
export function licencePlugins() {
    const seen = new Set();
    const look = bundle => {
        for (const o of Object.values(bundle)) {
            if (o.type === 'chunk') for (const [id, m] of Object.entries(o.modules)) if (m.renderedLength) seen.add(id.replace(/^\0/, '').replace(/\?.*$/, ''));
        }
    };
    // a file that is only fetched (a font, a decoder) is a module of one line; it still counts by where it lies
    const asset = {transform: {filter: {id: /node_modules.*\?url/}, handler: (_, id) => void seen.add(id.replace(/\?.*$/, ''))}};
    return {
        page: {
            name: 'licences', apply: 'build', ...asset,
            generateBundle(_, bundle) {
                look(bundle);
                this.emitFile({type: 'asset', fileName: 'licences.txt', source: licences([...seen].filter(f => f.includes('node_modules')))});
            },
        },
        worker: {name: 'licences-of-workers', apply: 'build', ...asset, generateBundle: (_, bundle) => look(bundle)},
    };
}
