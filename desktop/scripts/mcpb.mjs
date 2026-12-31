// SourHouse3D-<version>.mcpb: what makes Claude Desktop, and others that take this open format (https://github.com/modelcontextprotocol/mcpb), work on the
// house with a double click. A zip of the go-between (../mcp/sourhouse3d-mcp.mjs) and of what the program shows about it. The key is asked for there.
//   node scripts/mcpb.mjs <folder>
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {zipSync} from 'fflate';

const here = join(import.meta.dirname, '..'), PROGRAM = 'sourhouse3d-mcp.mjs';
const TEXTS = {
    en: {description: 'Lets the AI work on the house that is open in SourHouse3D.', long: 'SourHouse3D has to be open, with the access for AI programs switched on under "File > Your own AI program". The key is made there too. What the AI reads of the house goes to the provider of its model.',
        key: 'Key', keyMore: 'In SourHouse3D: File > Your own AI program > Add a program. It begins with sh3d_ and is shown once.'},
    de: {description: 'Damit arbeitet die KI an dem Haus, das in SourHouse3D offen ist.', long: 'SourHouse3D muss offen sein, mit eingeschaltetem Zugang unter „Datei > Eigenes KI-Programm“. Dort entsteht auch der Schlüssel. Was die KI vom Haus liest, geht an den Anbieter ihres Modells.',
        key: 'Schlüssel', keyMore: 'In SourHouse3D: Datei > Eigenes KI-Programm > Programm hinzufügen. Er beginnt mit sh3d_ und wird einmal gezeigt.'},
};
const words = t => ({description: t.description, long_description: t.long, user_config: {key: {title: t.key, description: t.keyMore}}});

export function manifest({version, homepage, license, repository}) {
    const {user_config: {key}, ...about} = words(TEXTS.en);
    return {
        manifest_version: '0.3', name: 'sourhouse3d', display_name: 'SourHouse3D', version, ...about, author: {name: 'Sebastian Raff', url: 'https://github.com/feezal'}, homepage, license,
        repository: {type: 'git', url: repository.url.replace(/^git\+/, '')}, icon: 'icon.png', keywords: ['house', 'floor plan', '3d'],
        server: {type: 'node', entry_point: PROGRAM, mcp_config: {command: 'node', args: [`\${__dirname}/${PROGRAM}`], env: {SOURHOUSE_KEY: '${user_config.key}'}}},
        // which ones there are, SourHouse3D itself says
        tools_generated: true,
        user_config: {key: {type: 'string', ...key, sensitive: true, required: true}},
        compatibility: {platforms: ['darwin', 'win32', 'linux'], runtimes: {node: '>=18.0.0'}},
        localization: {resources: 'mcpb-resources/${locale}.json', default_locale: 'en-US'},
    };
}
export function makeMcpb(folder, name = v => `SourHouse3D-${v}.mcpb`) {
    const pkg = JSON.parse(readFileSync(join(here, '../package.json'), 'utf8')), text = x => new TextEncoder().encode(typeof x === 'string' ? x : `${JSON.stringify(x, null, 2)}\n`);
    const file = join(folder, name(pkg.version)), read = f => new Uint8Array(readFileSync(join(here, f)));
    mkdirSync(folder, {recursive: true});
    // the same content gives the same file
    writeFileSync(file, zipSync({
        'manifest.json': text(manifest(pkg)), [PROGRAM]: read(`mcp/${PROGRAM}`), 'icon.png': read('../public/icon-512.png'), 'LICENSE': read('../LICENSE'),
        'mcpb-resources/de.json': text(words(TEXTS.de)),
    }, {level: 9, mtime: new Date(2026, 0, 1)}));
    return file;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(makeMcpb(process.argv[2] ?? join(here, 'out')));
