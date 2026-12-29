// A copy of all houses while the server runs:   SH_DATA=/var/lib/sourhouse node backup.mjs /a/new/folder
// The folder can be used as SH_DATA as it is. The key and the sessions are not in it: both are quickly made anew, and a copy is easily left lying about.
// Every file is written whole and never changed after, so only one thing can happen meanwhile: a state is thinned out before it was copied. Then the house is read once more.
import {copyFile, cp, mkdir, readdir, readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const from = process.env.SH_DATA, to = process.argv[2];
if (!from || !to) {
    console.error('SH_DATA=<folder of the server> node backup.mjs <new folder>');
    process.exit(2);
}
const NEW = {recursive: false, mode: 0o700};
const list = d => readdir(join(from, d)).catch(() => []);
await mkdir(to, NEW);
await mkdir(join(to, 'projects'), NEW);
await mkdir(join(to, 'assets'), NEW);
let houses = 0, failed = 0;
const assets = new Set();
for (const id of await list('projects')) {
    const dir = join(from, 'projects', id), out = join(to, 'projects', id);
    // what the server has put aside, as it is
    if (id.includes('.')) {
        await cp(dir, out, {recursive: true});
        continue;
    }
    await mkdir(out, NEW);
    for (let i = 0; ; i++) {
        try {
            const text = await readFile(join(dir, 'project.json'), 'utf8'), p = JSON.parse(text);
            for (const {rev} of [...p.states, p]) await copyFile(join(dir, `${rev}.json.gz`), join(out, `${rev}.json.gz`));
            // the conversation about it, if there is one
            const chat = await readFile(join(dir, 'chat.json'), 'utf8').catch(() => null);
            if (chat) {
                const c = JSON.parse(chat);
                if (!c.empty) await copyFile(join(dir, `chat-${c.rev}.json.gz`), join(out, `chat-${c.rev}.json.gz`));
                await writeFile(join(out, 'chat.json'), chat, {mode: 0o600});
                for (const a of c.assets) assets.add(a);
            }
            await writeFile(join(out, 'project.json'), text, {mode: 0o600});
            for (const a of [...p.assets, ...p.states.flatMap(s => s.assets)]) assets.add(a);
            houses++;
            break;
        } catch (e) {
            if (i < 5) continue;
            failed++;
            console.error(`${id} is not in the copy: ${e.code ?? e.message}`);
            break;
        }
    }
}
// a model somebody has cleared from their browser may be missing on the server too: the house says so itself
for (const a of assets) await copyFile(join(from, 'assets', a), join(to, 'assets', a)).catch(e => console.error(`${a}: ${e.code}`));
await cp(join(from, 'sets'), join(to, 'sets'), {recursive: true}).catch(() => undefined);
for (const f of ['people.json', 'spent.json']) await copyFile(join(from, f), join(to, f)).catch(() => undefined);
console.log(`${houses} houses, ${assets.size} models and pictures in ${to}`);
process.exitCode = failed ? 1 : 0;
