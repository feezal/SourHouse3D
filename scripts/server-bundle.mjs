// Makes server/house.mjs, the checks of the program for a Node that knows no TypeScript, and server/version.json for a server that is installed alone.
import {readFileSync, renameSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {rolldown} from 'rolldown';

const at = path => fileURLToPath(new URL(path, import.meta.url));
export async function bundle(file = at('../server/house.mjs')) {
    const b = await rolldown({input: at('../src/io/for-server.ts'), platform: 'node', treeshake: true});
    // a server that starts just now must not read half of it
    const part = `${file}.${process.pid}.part`;
    await b.write({file: part, format: 'esm', minify: false});
    await b.close();
    renameSync(part, file);
    const {version} = JSON.parse(readFileSync(at('../package.json'), 'utf8'));
    writeFileSync(at('../server/version.json'), `${JSON.stringify({version})}\n`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await bundle();
