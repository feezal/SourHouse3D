// Which painter paints which material. Materials that are not here are a plain colour.
import type {Params} from './params.ts';
import type {Raster} from './types.ts';
import * as ground from './paint/ground.ts';
import * as paper from './paint/paper.ts';
import * as plaster from './paint/plaster.ts';
import * as roofs from './paint/roofs.ts';
import * as stone from './paint/stone.ts';
import * as textiles from './paint/textiles.ts';
import * as timber from './paint/timber.ts';

/** `color`: the finish's colour, or that of its material and parameters when it has none */
export type Painter = (p: Params, color: string, pxPerMetre: number) => Raster;

export const painters: Record<string, Painter> = {
    parquet: timber.parquet, laminate: timber.printed, vinyl: timber.printed, decking: timber.decking, wood: timber.solidWood,
    cork: timber.cork, osb: timber.osb, linoleum: timber.linoleum, 'wood-panelling': timber.panelling, 'wood-cladding': timber.panelling,

    'tiles-porcelain': stone.tilesOf('porcelain', 0.45), 'tiles-ceramic': stone.ceramic, 'tiles-mosaic': stone.ceramic, 'tiles-hexagon': stone.tilesOf('porcelain', 0.5),
    'tiles-marble': stone.tilesOf('marble', 0.18), 'tiles-slate': stone.tilesOf('slate', 0.72, {round: 0.004, crooked: 0.002, grain: 0.6, uneven: 0.12}),
    'tiles-travertine': stone.tilesOf('travertine', 0.55, {grain: 0.4}), 'tiles-terrazzo': stone.terrazzo, 'tiles-concrete': stone.tilesOf('concrete', 0.6), 'tiles-wood': stone.woodTiles,
    'tiles-cement': stone.cement, terracotta: stone.tilesOf('clay', 0.8, {round: 0.007, crooked: 0.002, grain: 0.3, uneven: 0.15, dome: 0.1}),
    marble: stone.slabStone('marble', 0.14), granite: stone.slabStone('granite', 0.2), concrete: stone.slabStone('concrete', 0.68), 'concrete-exposed': stone.exposedConcrete,

    brick: stone.bricks('clay'), clinker: stone.bricks('clinker'), 'stone-wall': stone.stoneWall, 'facade-panels': stone.facadePanels,
    'paving-slabs': stone.slabs, flagstones: stone.flagstones, cobbles: stone.cobbles, 'paving-clinker': stone.clinkerPaving, 'paving-concrete': stone.pavers,

    plaster: plaster.plaster, 'clay-plaster': plaster.clay, 'wallpaper-woodchip': plaster.woodchip, 'wallpaper-stripes': plaster.stripes, 'wallpaper-pattern': plaster.motifPaper,

    'roof-tiles': roofs.tiles, 'roof-slate': roofs.slate, 'roof-shingles': roofs.shingles, 'roof-metal': roofs.seam, 'roof-trapezoid': roofs.trapezoid, 'roof-green': roofs.green,
    'roof-gravel': roofs.gravel, 'roof-bitumen': roofs.bitumen, 'roof-membrane': roofs.membrane, 'roof-thatch': roofs.thatch,

    grass: ground.grass, meadow: ground.meadow, soil: ground.soil, 'flower-bed': ground.flowerBed, 'bark-mulch': ground.mulch, gravel: ground.gravel, sand: ground.sand,
    water: ground.water, asphalt: ground.asphalt, foliage: ground.foliage, bark: ground.bark,

    fabric: textiles.fabric, leather: textiles.leather, carpet: textiles.carpet, rug: textiles.rug, wicker: textiles.wicker, 'paper-crinkled': paper.crinkled,
};
