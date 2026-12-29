// The material library. A material is described here without three.js; materials/textures.ts paints its maps and
// view3d turns it into a three.js material.
import type {Finish} from '../model/types.ts';
import type {ParamSpec, Text} from '../catalog/types.ts';

export type MaterialCategory =
    | 'paint' | 'plaster' | 'wallpaper' | 'wood' | 'tiles' | 'stone' | 'concrete' | 'carpet' | 'brick'
    | 'roofing' | 'metal' | 'glass' | 'fabric' | 'plastic' | 'ground' | 'plants';

/** Where a material is offered first. */
export type MaterialUse = 'wall' | 'floor' | 'ceiling' | 'roof' | 'furniture' | 'outdoor' | 'facade'
    /** doors, windows, railings, eaves boards */
    | 'joinery';

/**
 * One repeat of a material, as a picture: row 0 is the TOP of a wall or the upper end of a roof (v = metres[1]), so it goes
 * into a texture with flipY. Wood grain and the long side of planks run along u; `Finish.rotation` turns that.
 */
export interface Raster {
    width: number;
    height: number;
    /** RGBA, sRGB */
    color: Uint8ClampedArray;
    /** 0…255, white = high; the view derives the normal map */
    height8?: Uint8ClampedArray;
    /** 0…255 */
    roughness8?: Uint8ClampedArray;
    /** the real size of one repeat */
    metres: [number, number];
}

/** What a finish looks like from afar and to the light: for materials whose parameters change it (metal: chrome, brass…). */
export interface Look {
    /** the average colour: the fill of the plan, the fallback of an export */
    color: string;
    roughness: number;
    metalness: number;
    opacity: number;
    /** metres */
    relief: number;
    /** a clear coat over it, 0…1: it shines like glass whatever lies beneath (car paint) */
    coat?: number;
}

export interface MaterialDef {
    id: string;
    name: Text;
    category: MaterialCategory;
    uses: MaterialUse[];
    keywords?: string[];
    /** the colour without a tint */
    color: string;
    /** may the user pick a colour? */
    tintable: boolean;
    /** ready-made colours offered first */
    swatches?: {name?: Text; color: string}[];
    params?: ParamSpec[];
    /** ready-made sets, shown as tiles of their own ("Eiche Fischgrät") */
    presets?: {id: string; name: Text; color?: string; params?: Record<string, number | string | boolean>}[];
    roughness: number;
    metalness?: number;
    opacity?: number;
    /** depth of the relief in metres; undefined = flat */
    relief?: number;
    /** defaults that depend on other parameters (a herringbone block is shorter than a floorboard) */
    defaults?(params: Record<string, number | string | boolean>): Record<string, number | string | boolean>;
    /** where the parameters change more than the painted maps; read it through `finishLook` of index.ts */
    look?(finish: Finish): Partial<Look>;
    /** paints one repeat, tileable; undefined = plain colour. Deterministic (seeded) */
    paint?(finish: Finish, pxPerMetre: number): Raster;
}
