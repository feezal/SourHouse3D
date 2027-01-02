#!/usr/bin/env node
// Reads our exports with feezal's own code, from a checkout of feezal that is NOT a dependency of this project:
//   node scripts/check-feezal.mjs [house.sourhouse|house.sh3d] [--demo] [--all] [--installations] [--out folder] [--feezal ~/repos/feezal]
// It prints what feezal understands and fails when something is missing.
import {readFileSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {parseArgs} from 'node:util';
import {restsOnRoof} from '../src/geom/on-roof.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import {importHome} from '../src/io/sh3d-import/import.ts';
import {itemTypeOf} from '../src/io/sh3d-import/item-type.ts';
import {itemType, registerItemType} from '../src/catalog/index.ts';
import {unpackProject} from '../src/io/project-file.ts';
import {setLanguage} from '../src/i18n/index.ts';
import {installationsHouse} from '../dev/installations-house.ts';
import {demoHome} from '../src/model/demo.ts';
import {exportHouse} from '../test/io-house.ts';
import {hangTen, paintedSource} from '../test/picture-wall.ts';

const {values, positionals} = parseArgs({allowPositionals: true, options: {out: {type: 'string'}, feezal: {type: 'string', default: `${homedir()}/repos/feezal`}, all: {type: 'boolean'}, demo: {type: 'boolean'}, installations: {type: 'boolean'}}});
const www = `${values.feezal}/www`, element = `${www}/packages/@feezal/feezal-element-basic-house-3d`;
const {readPlan} = await import(`${element}/runtime/plan.js`);
const {HouseView} = await import(`${element}/runtime/house-view.js`);
const {StateLayer} = await import(`${element}/runtime/state-layer.js`);
const {laying} = await import(`${element}/runtime/laying.js`);
const {roomFloor} = await import(`${element}/runtime/floors.js`);
const {partOfRoof} = await import(`${element}/runtime/roofs.js`);
const {GLTFLoader} = await import(`${www}/node_modules/three/examples/jsm/loaders/GLTFLoader.js`);
const {Box3} = await import(`${www}/node_modules/three/build/three.module.js`);
globalThis.self ??= globalThis;
globalThis.ProgressEvent ??= class {};
// the loader wants an image and not what is on it
globalThis.createImageBitmap ??= async blob => {
    const d = new DataView(await blob.arrayBuffer());
    return {width: d.getUint32(16), height: d.getUint32(20), close() {}};
};

let failed = 0;
const check = (what, ok, more = '') => {
    if (!ok) failed++;
    console.log(ok ? '  ok  ' : ' FAIL ', what, more);
};


/** Another program's house: what an import makes of it goes out again. */
async function imported(bytes) {
    const {doc, assets} = await importHome(bytes);
    for (const a of assets) if (a.model) registerItemType(itemTypeOf(a.asset, a.model, a.meta));
    return doc;
}
const file0 = positionals[0], given = file0 && new Uint8Array(readFileSync(file0));
// the house with pipes and cables goes to others as an example: in English and without our pictures
if (values.installations) setLanguage('en');
const made = !given && !values.installations, drawn = given ? (file0.endsWith('.sh3d') ? await imported(given) : unpackProject(given).doc) 
    : values.installations ? installationsHouse(true) : values.demo ? demoHome() : exportHouse({everyItem: values.all});
const doc = made ? structuredClone(drawn) : drawn;
// ten pictures of the person's own; those of a given file are not looked at
if (made) hangTen(doc);
// a hidden storey is not in the GLB
const hidden = new Set(doc.levels.filter(l => l.hidden).map(l => l.id)), shown = e => !e.hidden && !hidden.has(e.levelId ?? doc.walls[e.wallId]?.levelId);
const count = rec => Object.values(rec).filter(shown).length;
const model = new HouseBuilder().build(doc);

console.log('\nGLB');
let t = performance.now();
const {glb, stats} = await feezalGlb(doc, model, made ? {own: paintedSource} : {});
console.log('      ', stats, `${Math.round(performance.now() - t)} ms`);
if (values.out) writeFileSync(`${values.out}/feezal.glb`, glb);
const plan = readPlan(glb);
check('readPlan sees a house', plan !== null);
check('storeys', plan.storeys.length === doc.levels.length - hidden.size, plan.storeys.map(s => s.name).join(', '));
const named = Object.values(doc.zones).filter(z => z.name && shown(z)).length;
check('rooms', plan.index.rooms.length === count(doc.rooms) + named, plan.index.rooms.map(r => `${r.name || r.id} ${r.area}`).join(', '));
const pieces = plan.levels.flatMap(l => l.pieces), kinds = k => pieces.filter(p => p.kind === k);
const doors = Object.values(doc.openings).filter(o => shown(o) && o.kind !== 'opening').length;
check('doors and windows', kinds('door').length + kinds('window').length >= doors, `${kinds('door').length} + ${kinds('window').length}`);
check('lamps', kinds('light').length === new Set(model.lights.filter(l => shown(doc.items[l.ref.id]) && !itemType(doc.items[l.ref.id].type)?.device).map(l => l.ref.id)).size);
check('names are words', [...pieces, ...plan.index.rooms].every(p => !/^io\./.test(p.name)));
// what is laid in pieces is laid in ours, and not in feezal's usual ones
const floors = plan.levels.flatMap(l => l.rooms).map(r => ({r, f: roomFloor(r)})).filter(({r, f}) => r.floor?.size && ['wood', 'planks', 'tile', 'stone', 'paving'].includes(f.kind));
check('floors are laid as drawn', floors.every(({f}) => laying(f.kind, f.laid)), floors.map(({f}) => laying(f.kind, f.laid)?.key).join(', '));
const lying = Object.values(doc.zones).filter(z => z.name && shown(z)).filter(z => {
    const {mesh} = model.parts.find(p => p.key === `zone:${z.id}:surface`) ?? {}, up = mesh?.normals.findIndex((v, i) => i % 3 === 1 && v > 0.9);
    return mesh && Math.abs(mesh.positions[up] - plan.index.rooms.find(r => r.id === z.id).floorElevation) > 0.002;
});
check('areas of the garden lie where they are drawn', lying.length === 0, lying.map(z => z.name).join(', '));
const panels = Object.values(doc.items).filter(i => shown(i) && itemType(i.type)?.onRoof && restsOnRoof(doc, i));
check('what lies on a roof goes with it', panels.every(i => partOfRoof(pieces.find(p => p.id === i.id), Infinity)), String(panels.length));
check('unique ids', new Set(pieces.map(p => p.id)).size === pieces.length);

const {scene, parser} = await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '');
const view = Object.create(HouseView.prototype);
view.scene = {};
view.root = scene;
view.info = view._classify(scene, parser.associations);
view._splitRoofs();
const roles = {};
for (const m of view.info.meshes) roles[m.role] = (roles[m.role] ?? 0) + 1;
check('runtime mode', view.info.mode === 'house', JSON.stringify(roles));
const roofs = model.parts.some(p => p.role === 'roof' && !hidden.has(p.levelId));
check('the roof is a roof', !roofs || roles.roof > 0);
// feezal knows pictures from element 0.7.0 on; before that they have to be the coloured points they were, and nobody else's
const papers = view.info.meshes.filter(m => m.mesh.material.map), knows = Array.isArray(view.info.pictures?.list);
if (made) {
    const {opaque} = pieces.find(p => p.id === 'own-wall').ranges, sheets = pieces.filter(p => p.ranges.textured);
    check(`${papers.length} pictures, ${knows ? 'drawn as pictures' : 'an older feezal: drawn as coloured points'}`, papers.length === 8 && papers.every(m => m.role === 'furniture' && m.mesh.geometry.attributes.color));
    if (knows) check('each once, none a plate', view.info.pictures.list.length === 8 && papers.every(m => m.picture && !m.picture.plain));
    check('they are in their pieces', sheets.length === 4 && sheets.every(p => p.ranges.textured.every(([, first, n]) => first >= p.ranges.opaque[0] && first + n <= p.ranges.opaque[0] + p.ranges.opaque[1])), `own-wall ${opaque}`);
}
const layer = new StateLayer({info: view.info, root: scene});
// pipes, hoses, cables: everything an end names is in the file, and feezal's own index knows it
const house = scene.children.map(o => o.userData).concat(scene.userData).find(x => x.kind === 'house'), lines = house?.installation?.lines ?? [];
const drawnLines = Object.values(doc.lines).filter(l => shown(l) && l.points.length > 1);
check('lines', lines.length === drawnLines.length, `${lines.length}, ${[...new Set(lines.map(l => l.medium))].join(' ')}`);
if (lines.length) {
    const nameOf = id => pieces.find(p => p.id === id)?.name ?? '?', end = e => (!e ? 'open' : e.piece ? `${nameOf(e.piece)}${e.port ? `.${e.port}` : ''}` : `on ${e.line} at ${e.at} m`);
    for (const l of lines) console.log('      ', `${l.id} (${l.medium} ${l.kind}, ${l.length} m, ${l.color ?? 'unseen'}): ${end(l.from)} → ${end(l.to)}`);
    const known = e => e === null || (e.piece ? layer.index.piece(e.piece) && (!e.port || pieces.find(p => p.id === e.piece).tech.ports.some(p => p.id === e.port)) : lines.some(l => l.id === e.line));
    const lost = lines.filter(l => !known(l.from) || !known(l.to));
    check('their ends are in the file', lost.length === 0, lost.map(l => l.id).join(', '));
    const levels = new Set(plan.levels.map(l => l.id));
    check('their storeys too', lines.every(l => levels.has(l.level)));
    check('their ways have two points or more, and numbers', lines.every(l => l.path.length > 1 && l.path.flat().every(Number.isFinite)));
}
// what belongs to a piece and moves, turns or shines: today's layer knows what has a `motion`, and leaves the rest as it stands
const loose = [];
scene.traverse(o => o.userData.kind === 'moving' && loose.push(o.userData));
const techs = pieces.filter(p => p.tech);
if (techs.length) {
    const say = f => techs.filter(f).map(p => p.name).join(', ') || 'none';
    console.log('      ', `${techs.length} things of the building services; sprays: ${say(p => p.spray)}; tanks: ${say(p => p.tank)}; gates: ${say(p => 'gate' in p.tech || p.tech.ports.some(q => 'open' in q))}`);
    const own = loose.filter(x => techs.some(p => p.id === x.piece)), count = f => own.filter(f).length;
    console.log('      ', `their parts: ${count(x => x.motion)} with a motion, ${count(x => x.work?.spin)} that turn, ${count(x => x.part === 'led')} lights, ${count(x => x.part === 'flame')} flames`);
    check('what moves is known to the layer', own.filter(x => x.motion).every(x => layer.movers.get(x.piece)?.some(n => n.userData === x)));
}
// the leaves of hinged shutters: named by their window, and neither a contact nor an older layer moves them
const swings = loose.filter(x => x.part === 'shutter');
if (swings.length) {
    const own = pieces.filter(p => p.shutter?.kind === 'hinged');
    check(`${swings.length} leaves of hinged shutters`, swings.every(x => x.swing?.type === 'hinge' && !x.motion && own.some(p => p.id === x.piece)) && own.every(p => p.shutter.leaves.length === swings.filter(x => x.piece === p.id).length));
    check('a contact at the window leaves them alone', own.every(p => !layer.movers.has(p.id) && !p.leaves?.some(n => p.shutter.leaves.includes(n))));
}
check('every moving part has its piece', loose.every(x => layer.index.piece(x.piece)));
check('indoors and outdoors', pieces.filter(p => ['furniture', 'outdoor'].includes(p.group) && p.room && !p.zone).every(p => {
    const r = plan.index.rooms.find(x => x.id === p.room);
    return !r || p.staircase || (p.group === 'outdoor') === (r.outdoor === true);
}), plan.index.rooms.map(r => `${r.name || r.id} ${r.outdoor ? 'out' : 'in'}`).join(', '));
if (made) {
    const wall = layer.pieceMeshes('own-wall').filter(m => m.userData.originalMaterial.map), others = papers.filter(m => m.mesh.geometry.index.count > 0);
    check('a frame that is cut out takes its pictures along, and only these', wall.length === 6 && others.length === 2, `${wall.length}, ${others.length} left`);
}
const cut = pieces.filter(p => p.ranges?.opaque || p.ranges?.glass).filter(p => layer.pieceMeshes(p.id).length === 0);
check('every piece can be cut out', cut.length === 0, cut.map(p => p.name).join(', '));
// the air comes out between the piece's top and its foot, and inside its outline
for (const p of pieces.filter(x => x.airflow)) {
    const {position: q, ring, height} = p.airflow, up = q[1] - p.position[1];
    check(`${p.name}: the air comes out all round`, up - height / 2 > 0 && up + height / 2 < p.size[1] && ring[0] < p.size[0] && ring[1] < p.size[2]);
}
// what moves while a machine works has no `motion`: the layer has to pass over it, and to open the door beside it
for (const p of pieces.filter(x => x.work)) {
    const nodes = [], where = () => JSON.stringify(nodes.map(n => new Box3().setFromObject(n)));
    scene.traverse(o => o.userData.work && o.userData.piece === p.id && nodes.push(o));
    const movers = layer.movers.get(p.id) ?? [], before = where();
    for (const n of movers) layer._drive(n, 1);
    scene.updateMatrixWorld(true);
    check(`${p.name}: ${nodes.length} parts that work stand still, ${movers.length} opens`, nodes.length > 0 && where() === before && movers.every(n => n.userData.motion && !nodes.includes(n)));
}
for (const p of kinds('door').concat(kinds('window'))) {
    const leaves = layer._leafNodes(p), turning = leaves.filter(l => l.userData.type === 'hinge');
    if (!turning.length) continue;
    // open, a leaf stands on the front side of the wall
    const front = [-Math.sin(p.angle), Math.cos(p.angle)];
    const out = turning.every(l => {
        const q = l.quaternion.clone();
        l.rotateY(l.userData.turn);
        l.updateMatrixWorld(true);
        const b = new Box3().setFromObject(l), d = ((b.min.x + b.max.x) / 2 - p.position[0]) * front[0] + ((b.min.z + b.max.z) / 2 - p.position[2]) * front[1];
        l.quaternion.copy(q);
        l.updateMatrixWorld(true);
        return d > p.size[2] / 4;
    });
    check(`leaves of ${p.name} open to the front`, out);
}
console.log('\n.sh3d, through feezal\'s importer');
t = performance.now();
const file = await sh3dFile(doc, model);
console.log('      ', `${Math.round(file.length / 1024)} KB, ${Math.round(performance.now() - t)} ms`);
if (values.out) writeFileSync(`${values.out}/house.sh3d`, file);
const {importSh3d} = await import(`${element}/import/import.js`);
const {glb: glb2, report} = await importSh3d(file, {sourceName: 'house.sh3d'});
if (values.out) writeFileSync(`${values.out}/via-sh3d.glb`, glb2);
console.log('      ', JSON.stringify(report.counts), '\n       problems:', report.problems.length ? report.problems.join(' | ') : 'none');
const plan2 = readPlan(glb2), pieces2 = plan2.levels.flatMap(l => l.pieces);
check('rooms', plan2.index.rooms.length === Object.values(doc.rooms).filter(r => !r.hidden).length);
check('no generated ids', Object.values(report.idsGenerated).every(v => v === 0), JSON.stringify(report.idsGenerated));
check('all models read', report.counts.skipped === 0);
check('doors and windows are told apart', kinds('door').filter(p => doc.openings[p.id]).every(p => pieces2.find(q => q.id === p.id)?.kind === 'door')
    && kinds('window').filter(p => doc.openings[p.id]).every(p => pieces2.find(q => q.id === p.id)?.kind === 'window'));
check('the roof is a roof', !roofs || pieces2.some(p => p.roof));
// both ways have to put things at the same place
const off = pieces.filter(p => p.catalogId !== 'SourHouse3D#roof').flatMap(p => {
    const q = pieces2.find(x => x.id === p.id);
    if (!q) return doc.dormers[p.id] || doc.roofWindows[p.id] ? [] : [`${p.name} missing`];
    const d = Math.hypot(q.position[0] - p.position[0], q.position[2] - p.position[2]);
    // a piece can be smaller there: a part that is invisible does not count
    return d > Math.max(0.15, 0.3 * Math.max(...p.size), Math.hypot(p.size[0] - q.size[0], p.size[2] - q.size[2]) / 2 + 0.05) ? [`${p.name} ${d.toFixed(2)} m`] : [];
});
check('pieces stand where the GLB has them', off.length === 0, off.join(', '));
if (failed) {
    console.log(`\n${failed} failed`);
    process.exit(1);
}
