// The files made of the demo house (feezal-demo.ts), for the script and its test.
import {HouseBuilder} from '../src/build/house.ts';
import {setLanguage} from '../src/i18n/index.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import type {GlbStats} from '../src/io/glb.ts';
import {packProject} from '../src/io/project-file.ts';
import {BUDGET, COARSE, feezalDemoHouse, GARDEN} from './feezal-demo.ts';

export async function demoFiles(): Promise<{glb: Uint8Array; project: Uint8Array; stats: GlbStats}> {
    // what has no name of its own is called by a word of the program
    setLanguage('en');
    const doc = feezalDemoHouse(), {glb, stats} = await feezalGlb(doc, new HouseBuilder().build(doc), {budget: BUDGET, coarse: COARSE, garden: GARDEN});
    return {glb, stats, project: packProject(doc, new Map(), undefined, new Date(2026, 0, 1))};
}
