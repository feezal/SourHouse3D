// What frames, leaves, handles, railings and eaves boards are usually made of here, by name: the first tiles of the picker there, and what a
// finish is called again when somebody has taken one of them.
import type {Coat, Finish, Shutter} from '../model/types.ts';
import type {Text} from '../catalog/types.ts';
import {swatch, t} from './params.ts';

export interface Offer { id: string; name: Text; finish: Finish }
export type OfferSet = 'garage' | 'front' | 'interior' | 'window' | 'roof-window' | 'handle' | 'fascia' | 'railing' | 'shutter';

const wood = (species: string, color?: string): Finish => ({material: 'wood', ...(color ? {color} : {}), params: {species}});
/** a colour is one of the material such a thing is made of when nothing else is said */
const known: Record<string, [Text, Coat]> = {
    white: [t('Weiß', 'White'), '#f4f4f2'], 'light-grey': [t('Hellgrau', 'Light grey'), '#c5c7c4'], anthracite: [t('Anthrazit', 'Anthracite'), '#3f4448'],
    brown: [t('Braun', 'Brown'), '#4a3526'], black: [t('Schwarz', 'Black'), '#232324'], green: [t('Moosgrün', 'Moss green'), '#0f4336'], red: [t('Rubinrot', 'Ruby red'), '#861a22'],
    'wood-light': [t('Holz hell', 'Light wood'), wood('oak-white')], 'wood-dark': [t('Holz dunkel', 'Dark wood'), wood('oak-smoked', '#573a28')],
    'golden-oak': [t('Golden Oak', 'Golden oak'), wood('oak', '#a8692f')], oak: [t('Eiche', 'Oak'), wood('oak')], walnut: [t('Nussbaum', 'Walnut'), wood('walnut')],
    beech: [t('Buche', 'Beech'), wood('beech')], pine: [t('Kiefer', 'Pine'), wood('pine')], larch: [t('Lärche', 'Larch'), wood('larch')],
    mahogany: [t('Mahagoni', 'Mahogany'), wood('cherry', '#7d3f28')],
    steel: [t('Edelstahl', 'Stainless steel'), {material: 'metal', color: '#b9bcbf'}], aluminium: [t('Aluminium', 'Aluminium'), {material: 'metal', params: {kind: 'aluminium'}}],
    brass: [t('Messing', 'Brass'), {material: 'metal', params: {kind: 'brass'}}], bronze: [t('Bronze', 'Bronze'), {material: 'metal', params: {kind: 'bronze'}}],
    'black-metal': [t('Schwarz matt', 'Matt black'), {material: 'metal', params: {kind: 'black'}}], iron: [t('Schmiedeeisen', 'Wrought iron'), {material: 'metal', params: {kind: 'iron'}}],
    zinc: [t('Zink', 'Zinc'), {material: 'metal', params: {kind: 'galvanised'}}], 'grey-brown': [t('Graubraun', 'Grey brown'), '#4b4f53'],
    'wine-red': [t('Weinrot', 'Wine red'), '#7a1f2b'], 'fir-green': [t('Tannengrün', 'Fir green'), '#234a36'], 'dove-blue': [t('Taubenblau', 'Dove blue'), '#56708a'], grey: [t('Grau', 'Grey'), '#8b908f'],
};
/** the material a plain colour means in each place */
export const PLAIN: Record<OfferSet, string> = {
    garage: 'lacquer', front: 'lacquer', interior: 'lacquer', window: 'lacquer', 'roof-window': 'metal-painted', handle: 'metal', fascia: 'lacquer', railing: 'metal-painted', shutter: 'lacquer',
};
const sets: Record<OfferSet, string[]> = {
    garage: ['white', 'light-grey', 'anthracite', 'brown', 'wood-light', 'golden-oak', 'walnut', 'wood-dark'],
    front: ['white', 'anthracite', 'green', 'red', 'oak', 'golden-oak', 'mahogany', 'wood-dark'],
    interior: ['white', 'light-grey', 'anthracite', 'wood-light', 'beech', 'oak', 'walnut', 'wood-dark'],
    window: ['white', 'light-grey', 'anthracite', 'brown', 'pine', 'golden-oak', 'mahogany', 'wood-dark'],
    'roof-window': ['white', 'grey-brown', 'anthracite', 'pine'],
    handle: ['steel', 'aluminium', 'brass', 'black-metal', 'bronze'],
    fascia: ['white', 'light-grey', 'anthracite', 'brown', 'pine', 'larch', 'wood-dark', 'zinc'],
    railing: ['steel', 'anthracite', 'black', 'white', 'iron', 'beech', 'oak', 'walnut'],
    shutter: ['wine-red', 'fir-green', 'dove-blue', 'grey', 'white', 'brown', 'larch', 'pine', 'golden-oak', 'wood-dark'],
};
const made = new Map<OfferSet, Offer[]>();
export function offersFor(set: OfferSet): Offer[] {
    let list = made.get(set);
    if (!list) made.set(set, list = sets[set].map(id => {
        const [name, coat] = known[id]!;
        return {id, name, finish: typeof coat === 'string' ? {material: PLAIN[set], color: coat} : coat};
    }));
    return list;
}
/** A colour that comes from an offer and not from somebody's own choice. */
const offered = new Set(Object.values(known).flatMap(([, c]) => (typeof c === 'string' ? [c] : c.color ? [c.color] : [])));
export const isOffered = (color: string): boolean => offered.has(color.toLowerCase());

const slats = [swatch('Weiß', 'White', '#f1f0ea'), swatch('Hellgrau', 'Light grey', '#d9dad8'), swatch('Aluminium', 'Aluminium', '#a9adb1'), swatch('Beige', 'Beige', '#d8c9a8'),
    swatch('Holzton', 'Wood tone', '#a8794a'), swatch('Braun', 'Brown', '#4a3526'), swatch('Anthrazit', 'Anthracite', '#3f4448')];
const cloth = [swatch('Natur', 'Natural', '#c9b48c'), swatch('Weiß', 'White', '#efece4'), swatch('Grau', 'Grey', '#8d8f8f'), swatch('Anthrazit', 'Anthracite', '#46494c'), swatch('Rot', 'Red', '#9c3a30'),
    swatch('Blau', 'Blue', '#3b5878'), swatch('Grün', 'Green', '#52694a')];
/** Slats and cloth come in colours only; hinged ones have the offers of 'shutter'. */
export const shutterColors = (kind: Exclude<Shutter['kind'], 'hinged'>): {name: Text; color: string}[] => (kind === 'awning' ? cloth : slats);
