// A GLB without a description → a package with one piece. What it does not say itself (names, lamps, what moves: glb.ts) gets the usual values.
import {FORMAT, LIMITS, UNKNOWN, type ModelDef, type PackageDef} from './format.ts';
import {GlbError, readPlainGlb} from './glb.ts';
import {readPackage} from './read.ts';

export const isGlb = (b: Uint8Array): boolean => b[0] === 0x67 && b[1] === 0x6c && b[2] === 0x54 && b[3] === 0x46;
const slug = (s: string): string => s.toLowerCase().replaceAll('ß', 'ss').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '') || 'model';

/** Throws `GlbError`. */
export function packLone(glb: Uint8Array, title: string, category: ModelDef['category'] = 'decor'): {pack: PackageDef; files: Map<string, Uint8Array>} {
    const read = readPlainGlb(glb), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const {positions: p} of read.raw.parts) for (let k = 0; k < p.length; k++) {
        min[k % 3] = Math.min(min[k % 3]!, p[k]!);
        max[k % 3] = Math.max(max[k % 3]!, p[k]!);
    }
    const size = [0, 1, 2].map(k => Math.max(LIMITS.smallest, Math.round((max[k]! - min[k]!) * 10_000) / 10)) as [number, number, number];
    const unit = 'one unit in the file is one metre: scale the model itself before it is exported; the unit a 3D program shows lengths in does not change the file';
    if (Math.max(...size) > LIMITS.largest) throw new GlbError(`it is ${Math.round(Math.max(...size) / 1000)} m large`, unit, 'large');
    if (Math.max(...size) < 5) throw new GlbError(`it is only ${Math.max(...size)} mm large`, unit, 'small');
    const name = title.trim().slice(0, 80) || 'Model', id = slug(name);
    const model: ModelDef = {
        id, name, category, size: {width: size[0], depth: size[2], height: size[1]}, resize: ['width', 'depth', 'height'], glb: 'model.glb',
    };
    // written the way a package is read, so that the piece is the same bytes whichever way it comes in
    const {pack} = readPackage({format: FORMAT, id, author: read.copyright ?? UNKNOWN, license: UNKNOWN, models: [model]});
    return {pack: pack!, files: new Map([['model.glb', glb]])};
}
