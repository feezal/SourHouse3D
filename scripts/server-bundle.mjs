// Makes what a Node that knows no TypeScript needs of the program: server/house.mjs (the checks of a house), server/models.mjs (model packages),
// and server/version.json for a server that is installed alone.
import {readFileSync, renameSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {rolldown} from 'rolldown';

const at = path => fileURLToPath(new URL(path, import.meta.url));
async function one(from, file, minify = false) {
    const b = await rolldown({input: at(from), platform: 'node', treeshake: true});
    // a server that starts just now must not read half of it
    const part = `${file}.${process.pid}.part`;
    await b.write({file: part, format: 'esm', minify});
    await b.close();
    renameSync(part, file);
}
export async function bundle() {
    await one('../src/io/for-server.ts', at('../server/house.mjs'));
    await one('../src/packages/for-node.ts', at('../server/models.mjs'), true);
    const {version} = JSON.parse(readFileSync(at('../package.json'), 'utf8'));
    writeFileSync(at('../server/version.json'), `${JSON.stringify({version})}\n`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await bundle();
