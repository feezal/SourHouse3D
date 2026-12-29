// Pictures and colours of Sweet Home 3D's surfaces → finishes of our material library, by the words in their names.
import type {Finish} from '../../model/types.ts';
import type {XmlTexture} from './home-xml.ts';

export type Surface = 'wall' | 'floor';
/** The first word that fits decides. [words, on a floor, on a wall] */
const WORDS: [RegExp, string, string][] = [
    [/terracotta|terrakotta/, 'terracotta', 'terracotta'],
    [/mosaic|mosaik/, 'tiles-mosaic', 'tiles-mosaic'],
    [/hexagon|tomette/, 'tiles-hexagon', 'tiles-hexagon'],
    [/roof|dach|slate|schiefer|ardoise/, 'tiles-slate', 'tiles-slate'],
    [/marble|marmor|marbre/, 'tiles-marble', 'marble'],
    [/granit/, 'granite', 'granite'],
    [/parquet|parkett|wood|holz|bois|oak|eiche|beech|buche|cherry|kirsch|pine|kiefer|plank|diele|laminat|bamboo/, 'parquet', 'wood-panelling'],
    [/tile|fliese|carrelage|kachel/, 'tiles-porcelain', 'tiles-ceramic'],
    [/grass|gras|rasen|lawn|pelouse|herbe/, 'grass', 'foliage'],
    [/hedge|hecke|ivy|efeu|leaves|foliage/, 'grass', 'foliage'],
    [/gravel|kies|schotter|pebble|gravier/, 'gravel', 'gravel'],
    [/sand/, 'sand', 'plaster'],
    [/water|wasser|eau\b|pool/, 'water', 'paint'],
    [/pavement|paving|pflaster|cobble|pave\b/, 'cobbles', 'cobbles'],
    [/flagstone|natursteinplatte|polygonal/, 'flagstones', 'flagstones'],
    [/brick|klinker|ziegel|brique/, 'paving-clinker', 'brick'],
    [/stone|stein|pierre|rock|wall/, 'flagstones', 'stone-wall'],
    [/concrete|beton|screed|estrich|zement|cement/, 'concrete', 'concrete'],
    [/carpet|teppich|moquette|rug|velvet/, 'carpet', 'fabric'],
    [/earth|soil|erde|ground/, 'soil', 'plaster'],
    [/asphalt|tar\b/, 'asphalt', 'plaster'],
    [/plaster|putz|crepi|tadelakt|stucco|roughcast/, 'plaster', 'plaster'],
    [/paper|tapete|papier/, 'carpet', 'paint'],
];
const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** `average`: the picture's mean colour; it keeps the look of the room even where the pattern is another. `known`: is there such a material? */
export function surfaceFinish(on: Surface, texture: XmlTexture | undefined, color: string | undefined, average: string | undefined, known: (id: string) => boolean): Finish | undefined {
    if (texture) {
        const name = fold(`${texture.name} ${texture.catalogId.replace(/^.*#/, '')}`);
        const hit = WORDS.find(([w]) => w.test(name)), id = hit?.[on === 'floor' ? 1 : 2];
        const material = id && known(id) ? id : 'paint';
        const degrees = Math.round(((texture.angle * 180) / Math.PI) * 10) / 10;
        return {material, ...(average ? {color: average} : color ? {color} : {}), ...(degrees && material !== 'paint' ? {rotation: degrees} : {})};
    }
    return color ? {material: 'paint', color} : undefined;
}

/** Width and height of a PNG or JPEG from its first bytes. */
export function pictureSize(b: Uint8Array): {format: 'png' | 'jpg'; width: number; height: number} | null {
    const u16 = (i: number) => (b[i]! << 8) | b[i + 1]!;
    if (b[0] === 0x89 && b[1] === 0x50) return {format: 'png', width: u16(16) * 65536 + u16(18), height: u16(20) * 65536 + u16(22)};
    if (b[0] !== 0xff || b[1] !== 0xd8) return null;
    for (let i = 2; i + 9 < b.length;) {
        if (b[i] !== 0xff) return null;
        const m = b[i + 1]!;
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return {format: 'jpg', width: u16(i + 7), height: u16(i + 5)};
        i += m === 0xff ? 1 : 2 + u16(i + 2);
    }
    return null;
}
