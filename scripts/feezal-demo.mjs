#!/usr/bin/env node
// Writes the demo house of feezal's 3D house element: node scripts/feezal-demo.mjs <folder>
// demo-house.glb goes to feezal, demo-house.sourhouse is the same house to be opened here. The same input gives the same bytes.
import {mkdirSync, writeFileSync} from 'node:fs';
import {demoFiles} from '../dev/feezal-demo-files.ts';

const [out = '.'] = process.argv.slice(2), {glb, project, stats} = await demoFiles();
mkdirSync(out, {recursive: true});
writeFileSync(`${out}/demo-house.glb`, glb);
writeFileSync(`${out}/demo-house.sourhouse`, project);
console.log({...stats, sourhouse: project.length});
