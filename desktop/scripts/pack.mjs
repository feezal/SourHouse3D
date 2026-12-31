// Packs the application: the page, the icons, then electron-builder (electron-builder.yml). Nothing is ever published from here.
//   node scripts/pack.mjs [--page-only] [--dir] [--linux | --mac | --win] [more options of electron-builder]
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {makeIcons} from './icons.mjs';
import {makeMcpb} from './mcpb.mjs';

const here = join(import.meta.dirname, '..'), root = join(here, '..'), args = process.argv.slice(2);
const run = (file, more, cwd) => {
    const r = spawnSync(process.execPath, [file, ...more], {cwd, stdio: 'inherit'});
    if (r.status !== 0) process.exit(r.status ?? 1);
};
run(join(root, 'node_modules/vite/bin/vite.js'), ['build', '--mode', 'desktop', '--logLevel', 'warn'], root);
makeIcons(join(here, 'made'));
// the application has it with it, so that it always fits
makeMcpb(join(here, 'made'), () => 'SourHouse3D.mcpb');
if (!args.includes('--page-only')) {
    // the version stands in the package.json of the program and nowhere else; and as long as that says "private" there is no release to look for
    const {version, private: closed, repository} = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')), source = closed ? '' : repository.url.replace(/^git\+|\.git$/g, '');
    // it is the same file for every system, so one of them makes it (scripts/release.mjs)
    if (args.includes('--linux')) makeMcpb(join(here, 'out'));
    run(join(here, 'node_modules/electron-builder/cli.js'), [...args, '--publish', 'never', `-c.extraMetadata.version=${version}`, ...(source ? [`-c.extraMetadata.source=${source}`] : [])], here);
}
