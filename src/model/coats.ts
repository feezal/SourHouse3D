// What frames, leaves, handles, railings and eaves boards wear. The document keeps a plain colour as the colour alone, in the material such a thing is
// usually made of, and everything else as a finish (`Coat` in types.ts); everybody reads and writes it through here.
import {openingSpecs} from '../geom/openings.ts';
import {finishLook, materialDef} from '../materials/index.ts';
import {PLAIN} from '../materials/offers.ts';
import type {OfferSet} from '../materials/offers.ts';
import type {Coat, Finish, Opening, OpeningType, Shutter} from './types.ts';

const read = (coat: Coat | undefined, set: OfferSet, usual: string): Finish => (typeof coat === 'object' ? coat : {material: PLAIN[set], color: coat ?? usual});

/** The finish as it is kept. What no door is made of (wallpaper, tiles) gives its colour, a wooden floor its wood. */
export function coatOf(f: Finish, set: OfferSet): Coat {
    const def = materialDef(f.material), {species} = f.params ?? {};
    if (!def.uses.includes('joinery')) {
        return def.category === 'wood' && def.params?.some(p => p.id === 'species')
            ? {material: 'wood', ...(f.color ? {color: f.color} : {}), params: {species: species ?? String(def.params.find(p => p.id === 'species')!.default)}} : finishLook(f).color;
    }
    const plain = f.material === PLAIN[set] && f.color && !f.rotation && !Object.keys(f.params ?? {}).length;
    return plain ? f.color! : structuredClone(f);
}
/** Where only a colour can be kept or shown. */
export const coatColor = (coat: Coat): string => (typeof coat === 'string' ? coat : finishLook(coat).color);

export const openingSet = (type: OpeningType): OfferSet =>
    type === 'door-garage' ? 'garage' : type === 'door-front' ? 'front' : openingSpecs[type].kind === 'window' ? 'window' : 'interior';

/** Leaves that were given nothing of their own go with the frame. */
export function openingCoats(o: Pick<Opening, 'type' | 'frameColor' | 'leafColor' | 'handleColor'>): {frame: Finish; leaf: Finish; handle: Finish} {
    const spec = openingSpecs[o.type], set = openingSet(o.type);
    return {frame: read(o.frameColor, set, spec.frameColor), leaf: read(o.leafColor ?? o.frameColor, set, spec.leafColor), handle: read(o.handleColor, 'handle', '#b9bcbf')};
}
export const dormerFrameCoat = (win: {frameColor?: Coat}): Finish => openingCoats({type: 'window', ...(win.frameColor ? {frameColor: win.frameColor} : {})}).frame;
/** that of a hatch is bare galvanized sheet */
export const roofWindowCoat = (w: {frameColor?: Coat; type?: 'hatch'}): Finish => read(w.frameColor, 'roof-window', w.type === 'hatch' ? '#9da2a5' : '#4b4f53');
export const fasciaCoat = (r: {fasciaColor?: Coat}): Finish => read(r.fasciaColor, 'fascia', '#f1efe9');
/** Without a wish the bars are steel, and the handrail is of the wood of the treads (build/stairs.ts). */
export const railingCoat = (s: {railingColor?: Coat}): Finish => (s.railingColor ? read(s.railingColor, 'railing', '') : {material: 'metal', color: '#b9bcbf'});

/** The colour of a shutter's slats or cloth. */
export const shutterColor = (s: Shutter): string => s.color ?? (s.kind === 'roller' ? '#d9dad8' : s.kind === 'awning' ? '#c9b48c' : '#a9adb1');
