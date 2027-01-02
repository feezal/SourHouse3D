// The drawing's inks and line weights. On screen they follow the tokens (light and dark), on paper they are fixed.
import type {LineMedium, ZoneKind} from '../model/types.ts';

export interface Palette {
    paper: string;
    ink: string;
    /** thinner things: furniture, steps */
    soft: string;
    /** the faintest: hatching, floor patterns, the storey below */
    faint: string;
    /** the cut through a wall */
    wall: string;
    floor: string;
    item: string;
    cushion: string;
    glass: string;
    roof: string;
    text: string;
    muted: string;
    planting: string;
    /** the joints of a floor */
    joint: string;
    /** outside: between slabs and planks, and the signs for grass, water, beds */
    slab: string;
    symbol: string;
    /** deactivated things */
    off: string;
    /** what goes, and earth that is dug off or filled up */
    goes: string;
    cut: string;
    fill: string;
    /** pipes and cables, by what runs in them */
    medium: Record<LineMedium, string>;
}

export const FONT = "system-ui,-apple-system,'Segoe UI',Roboto,'Noto Sans',sans-serif";

const mix = (a: string, share: number, b: string): string => `color-mix(in srgb, ${a} ${share}%, ${b})`;
// the text colour may be translucent (dark theme); ink is not, or every overlap would show
const T = 'rgb(from var(--sh-text) r g b / 1)', S = 'var(--sh-surface)', C = 'var(--sh-canvas)';

export const SCREEN: Palette = {
    paper: S, ink: mix(T, 88, S), soft: mix(T, 52, S), faint: mix(T, 20, S), wall: mix(T, 80, S), floor: S,
    item: mix(T, 2, S), cushion: mix(T, 6, S), glass: 'var(--sh-primary)', roof: mix('#b4573a', 80, T), text: T, muted: 'var(--sh-text-muted)',
    planting: mix('#4f8a4a', 40, C), joint: mix(T, 18, 'transparent'), slab: mix(T, 17, 'transparent'), symbol: mix(T, 30, 'transparent'), off: 'var(--sh-off)', goes: 'var(--sh-danger)', cut: 'var(--sh-cut)', fill: 'var(--sh-fill)',
    medium: {power: 'var(--sh-medium-power)', water: 'var(--sh-medium-water)', garden: 'var(--sh-medium-garden)', gas: 'var(--sh-medium-gas)', heat: 'var(--sh-medium-heat)', data: 'var(--sh-medium-data)', air: 'var(--sh-medium-air)'},
};
export const PAPER: Palette = {
    paper: '#ffffff', ink: '#1c1c1e', soft: '#77777a', faint: '#d2d2d4', wall: '#2c2c2e', floor: '#ffffff', item: '#fcfcfc', cushion: '#f3f3f2',
    glass: '#2f7fa8', roof: '#a04a30', text: '#1c1c1e', muted: '#6a6a6e',
    planting: '#c3d9b8', joint: '#cfcbc6', slab: '#c4c2bc', symbol: '#a3a39c', off: '#7c3aed', goes: '#c62828', cut: '#b9540f', fill: '#2466b8',
    medium: {power: '#c2570c', water: '#1d6fd1', garden: '#2e7d32', gas: '#927300', heat: '#d12c2c', data: '#8e3bd0', air: '#587590'},
};

/** The colours of the garden on a plan. A material seen from far above is grey-brown whatever it is; these are told apart. */
export const GROUND: Record<ZoneKind, {color: string; share: number}> = {
    lawn: {color: '#7fa862', share: 32}, meadow: {color: '#bdb14a', share: 36}, soil: {color: '#80583a', share: 40}, flowerbed: {color: '#b0607e', share: 28},
    gravel: {color: '#b8a578', share: 34}, water: {color: '#3a7fae', share: 36}, pool: {color: '#22a7cb', share: 42},
    // these are laid in many colours, and keep their own
    paving: {color: '', share: 32}, deck: {color: '', share: 38},
};

/** A share of a colour on the paper or on the ground around the house. */
export const washScreen = (color: string, share: number, on: 'paper' | 'ground'): string => mix(color, share, on === 'paper' ? S : C);
/** The same worked out: a file must not depend on `color-mix`. */
export const washPaper = (color: string, share: number): string => `#${[1, 3, 5].map(i => Math.round(255 + ((parseInt(color.slice(i, i + 2), 16) - 255) * share) / 100).toString(16).padStart(2, '0')).join('')}`;

/**
 * The style sheet. `unit` is one line-weight step in user units: 1 with strokes that do not scale (screen), or the
 * plan metres that such a step covers on paper (export).
 */
export function planCss(c: Palette, unit: number, screen: boolean): string {
    const r = (v: number): number => Math.round(v * unit * 1e5) / 1e5;
    const w = (v: number): string => `stroke-width:${r(v)}${screen ? 'px' : ''}`;
    const dash = (...v: number[]): string => `stroke-dasharray:${v.map(r).join(' ')}`;
    return `
.p path,.p circle,.p rect,.p line{fill:none;stroke-linejoin:round;stroke-linecap:round;${screen ? 'vector-effect:non-scaling-stroke;' : ''}${w(1)}}
.p .floor{fill:${c.floor}}
.p .void{fill:${c.paper}}
.p .wall-line{stroke:${c.ink};${w(2.4)};stroke-linejoin:miter;stroke-linecap:square}
.p .wall-fill{fill:${c.wall};stroke:${c.wall};${w(1)};stroke-linejoin:miter;stroke-miterlimit:1.5}
.p .wall-over{stroke:${c.ink};${w(1.2)};${dash(6, 4)}}
.p .wall-low{fill:${c.paper};stroke:${c.paper};${w(0.6)}}
.p .below{fill:${c.faint};stroke:none;opacity:.55}
.p .below-line{stroke:${c.faint};${w(1.2)}}
.p .cut{stroke:${c.ink};${w(1.5)}}
.p .thin{stroke:${c.ink};${w(1)}}
.p .swing{stroke:${c.soft};${w(0.9)}}
.p .leaf{fill:${c.paper};stroke:${c.ink};${w(1.1)}}
.p .glass{stroke:${c.glass};${w(1.3)}}
.p .pane{fill:${c.paper};${w(1)}}
.p .frame{fill:${c.paper};stroke:${c.ink};${w(1)}}
.p .overhead{stroke:${c.soft};${w(1)};${dash(5, 4)}}
.p .item .body{fill:${c.item};stroke:${c.soft};${w(1.1)}}
.p .item .soft{fill:${c.cushion};stroke:${c.soft};${w(0.8)}}
.p .item .line{stroke:${c.soft};${w(0.8)}}
.p .item .dash{stroke:${c.soft};${w(0.9)};${dash(4, 3)}}
.p .item .wet{stroke:${c.medium.garden};${w(1.2)};${dash(5, 4)}}
.p .item .wet.on{fill:${c.medium.water};fill-opacity:.16;stroke:${c.medium.water};stroke-opacity:.55;${w(1.2)};stroke-dasharray:none}
.p .cable{fill:none;stroke:${c.soft};${w(1.6)};stroke-linejoin:round;stroke-linecap:round}
.p .item.over .body,.p .item.over .soft{fill:none;${dash(4, 3)}}
.p .stair .outline{fill:${c.paper};stroke:${c.ink};${w(1.1)}}
.p .stair .step{stroke:${c.soft};${w(0.9)}}
.p .stair .above{stroke:${c.faint};${dash(4, 3)}}
.p .stair .walk,.p .stair .arrow{stroke:${c.ink};${w(0.9)}}
.p .stair .cut{stroke:${c.ink};${w(1.3)}}
.p .stair .hatch{fill:none;stroke:${c.ink};${w(1.1)};${dash(7, 4)}}
.p .stair .reach{fill:none;stroke:${c.soft};${w(0.9)};${dash(3, 3)}}
.p .stair .start{fill:${c.paper};stroke:${c.ink};${w(0.9)}}
.p .zone{stroke:${c.soft};${w(0.8)}}
.p .zone-hit{fill:transparent;stroke:none}
.p .zone-border{stroke:${c.soft};stroke-opacity:.35;vector-effect:none;stroke-linejoin:miter}
.p .laying{stroke:none}
.p .barrier{stroke:${c.ink};${w(1.4)}}
.p .garden-wall{fill:${c.soft};fill-opacity:.35;stroke:${c.ink};${w(1.2)}}
.p .hedge-core{stroke:${c.planting};stroke-width:.42;vector-effect:none}
.p .hedge{fill:${c.planting};stroke:${c.soft};${w(0.8)}}
.p .line{stroke:${c.soft};${w(1.5)}}
.p .line-rim{stroke:${c.paper};stroke-opacity:.8;${w(4)}}
.p .off .line-rim{stroke:none}
.p .line-body{stroke:${c.soft};vector-effect:none}
.p .line.drip{${w(2.6)};${dash(0.01, 5)}}
.p .line-body.drip{stroke-opacity:.3}
.p .line.radio{${dash(6, 4)}}
.p .line-up{fill:${c.paper};stroke:${c.soft};${w(1.5)}}
${Object.entries(c.medium).map(([id, color]) => `.p .m-${id}{stroke:${color}}`).join('\n')}
.p .flow-edge{fill:none;${w(2)}}
.p .sends{fill:none;${w(1.3)};${dash(6, 5)}}
.p .roof-edge{stroke:${c.roof};${w(1.6)};${dash(9, 3, 2, 3)}}
.p .roof-line{stroke:${c.roof};${w(1.1)}}
.p .roof-ridge{stroke:${c.roof};${w(1.8)}}
.p .roof-valley{stroke:${c.roof};${w(1.1)};${dash(6, 3)}}
.p .height-line{stroke:${c.soft};${w(1)};${dash(8, 3, 1.5, 3)}}
.p .earth{stroke:none;shape-rendering:crispEdges}
.p .earth.cut{fill:${c.cut}}.p .earth.fill{fill:${c.fill}}
.p .earth.e1{fill-opacity:.2}.p .earth.e2{fill-opacity:.38}.p .earth.e3{fill-opacity:.56}.p .earth.e4{fill-opacity:.75}
.p .earth.hatch{fill-opacity:.55}
.p .cut-ink,.p .fill-ink{fill:${c.ink};stroke:none}
.p .goes,.p .was{stroke:${c.goes};${w(2)};${dash(7, 5)}}
.p .was{${w(1.2)}}
.p .is-new{stroke:${c.ink};${w(2.4)}}
.p .contour{stroke:${c.soft};stroke-opacity:.75;${w(1)}}
.p .contour.main{${w(1.6)}}
.p .bank{stroke:${c.soft};stroke-opacity:.8;${w(0.9)}}
.p .fall{stroke:${c.soft};${w(1.3)}}
.p .landline{stroke:${c.soft};${w(1.6)};${dash(10, 3)}}
.p .landspot{stroke:${c.soft};${w(1.6)}}
.p .landspot.off,.p .landline.off{stroke:${c.off};stroke-opacity:.5}
.p .underlay{stroke:${c.soft};${dash(3, 3)}}
.p .off path,.p .off .item path{stroke:${c.off};stroke-opacity:.5}
.p .off .item .body,.p .off .item .soft{fill:${c.off};fill-opacity:.05}
.p .bed-plant{stroke:${c.soft};${w(0.5)}}
.p .off .hedge{fill:${c.off};fill-opacity:.08}
.p .off .hedge-core{stroke-opacity:.08}
.p .off .off-edge{stroke-opacity:1;${w(1.7)};${dash(6, 4)}}
.p .off .off-area{fill:${c.off};fill-opacity:.08}
.p .off .off-cross{stroke-opacity:.75;${w(1)}}
.p .pale{opacity:.42}
.t text{font-family:${FONT};fill:${c.text};text-anchor:middle;paint-order:stroke;stroke:${c.paper};stroke-linejoin:round}
.t .name{font-weight:600}
.t .slope{fill:${c.roof};font-weight:600}
.t .sub,.t .note{fill:${c.muted}}
.t .dim-line{stroke:${c.soft};fill:none}
.t .witness{stroke:${c.text};stroke-opacity:.45;fill:none}
.t .dim-tick{stroke:${c.ink};fill:none}
.t .dim-text{fill:${c.text};font-variant-numeric:tabular-nums}`;
}
