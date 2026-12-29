// Makes server/house.mjs: the checks of the program, for a Node that knows no TypeScript.
import {renameSync} from 'node:fs';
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
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await bundle();
