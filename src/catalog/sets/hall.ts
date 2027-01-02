// Where coats go: rails on the wall, from the ceiling and on a frame of their own, hooks, a slatted panel and an open hall stand.
// Plain forms of our own. What hangs on them is a choice (kit/clothes.ts); their depth is the room they need with clothes on them.
import type {Finish} from '../../model/types.ts';
import type {ItemSize, ItemType, Params, SlotSpec, Text} from '../types.ts';
import {Model, Plan, linePath, plain, rectPath, roundPath, wood} from '../kit/index.ts';
import type {V3} from '../../geom/mesh.ts';
import {BLACK, OAK, board, choice, flag, inset, split} from '../kit/cabinet.ts';
import type {Span} from '../kit/cabinet.ts';
import {CLOTHES, FILL, HANGERS, WEAR, dressHooks, dressRail, hat, hookPlan, hookSymbol, railSymbol} from '../kit/clothes.ts';
import type {Choice, Fill, Wardrobe, Wear} from '../kit/clothes.ts';
import {hooks, shoes} from './storage.ts';

const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const METAL = slot('metal', 'Metall', 'Metal', BLACK);
const WORN: Wardrobe = {hanger: 'hanger', wire: 'metal'};
const worn = (p: Params, seed: number): Choice => ({fill: p.fill as Fill, wear: p.wear as Wear, seed});
/** the longest coat, from what it hangs on to its hem */
const DROP = 1.25;
/** what clothes on hangers take across their rail, in a piece this deep */
const across = (d: number): number => Math.min(0.46, d - 0.04);
const cm = (v: number): string => String(Math.round(v * 1000) / 10);
const fact = (id: string, de: string, en: string, value: Text) => ({id, label: {de, en}, value});
const hangs = (what: Text) => fact('hangs', 'Kleidung hängt', 'Clothes hang', {de: `bis ${String(DROP).replace('.', ',')} m unter ${what.de}`, en: `up to ${DROP} m below ${what.en}`});
const RAIL_BELOW = hangs({de: 'der Stange', en: 'the rail'});
const fromWall = (d: number) => fact('rail', 'Stange vor der Wand', 'Rail from the wall', {de: `${cm(d / 2).replace('.', ',')} cm`, en: `${cm(d / 2)} cm`});
const common = {category: 'storage', keywords: ['flur', 'diele', 'garderobe', 'jacke', 'jacken', 'mantel', 'mäntel', 'kleidung', 'coats', 'jackets']} as const;
const RAILS = ['kleiderstange', 'garderobenstange', 'kleiderbügel', 'bügel', 'ankleide', 'ankleidezimmer', 'schlafzimmer', 'hangers', 'garment rail', 'dressing room'];
/** a pipe's flange on a wall behind it or a ceiling above it */
const flange = (m: Model, at: V3, up: boolean): void => void m.slot('metal').cylinder(up ? [at[0], at[1] - 0.007, at[2]] : at, 0.038, 0.007, {seg: 14, ...(up ? {} : {tilt: -90})});

const PIPE = 0.014;
const wallRail: ItemType = {
    ...common, id: 'clothes-rail-wall', name: {de: 'Kleiderstange für die Wand', en: 'Wall clothes rail'}, keywords: [...common.keywords, ...RAILS, 'wandstange', 'rohr', 'industrie', 'pipe'],
    // no narrower than it is deep, or nobody could tell which way it hangs on its wall
    mount: 'wall', snapBack: true, elevation: 1.7, size: {w: 1, d: 0.55, h: 0.2}, min: {w: 0.6, d: 0.46, h: 0.12}, max: {w: 2.4, d: 0.7, h: 0.4},
    params: [FILL, WEAR, flag('shelf', 'Ablage', 'Shelf')], slots: [METAL, slot('top', 'Ablage', 'Shelf', OAK), HANGERS, ...CLOTHES],
    facts: s => [fromWall(s.d), RAIL_BELOW],
    build({w, d, h}, p) {
        // out of the wall, down, and along it: one pipe. The rail is in the middle of the depth, so clothes have room behind it and before it
        const m = new Model(), x = w / 2 - 0.04, top = h - (p.shelf ? 0.022 : 0) - 0.038, wall = -d / 2;
        m.slot('metal').tube(roundPath([[-x, top, wall], [-x, top, 0], [-x, PIPE, 0], [x, PIPE, 0], [x, top, 0], [x, top, wall]], 0.03, 4), PIPE, {sides: 10});
        for (const q of [-x, x]) flange(m, [q, top, wall], false);
        if (w > 1.6) {
            m.slot('metal').tube(roundPath([[0, top, wall], [0, top, 0], [0, PIPE * 2, 0]], 0.03, 4), PIPE, {sides: 10});
            flange(m, [0, top, wall], false);
        }
        if (p.shelf) board(m.slot('top'), [-w / 2, w / 2], [h - 0.022, h], [wall, Math.min(d / 2, 0.06)], 0.003);
        dressRail(m, WORN, [-x + 0.03, x - 0.03], PIPE, 0, {...worn(p, 11), width: across(d), drop: DROP, r: PIPE});
        return m.parts();
    },
    symbol: ({w, d}, p) => {
        const x = w / 2 - 0.04, s = new Plan().body(rectPath(0, 0, w, d)).line(linePath([-x, -d / 2], [-x, 0], [x, 0], [x, -d / 2]));
        if (p.shelf) s.dash(linePath([-w / 2, Math.min(d / 2, 0.06)], [w / 2, Math.min(d / 2, 0.06)]));
        return [...s.paths, ...railSymbol([-x + 0.03, x - 0.03], 0, {...worn(p, 11), width: across(d)})];
    },
};

const ceilingRail: ItemType = {
    ...common, id: 'clothes-rail-ceiling', name: {de: 'Kleiderstange von der Decke', en: 'Ceiling clothes rail'}, keywords: [...common.keywords, ...RAILS, 'deckenstange', 'hängend', 'seil', 'rohr', 'industrie', 'pipe', 'rope'],
    mount: 'ceiling', hangs: true, size: {w: 1, d: 0.55, h: 0.6}, min: {w: 0.4, d: 0.46, h: 0.15}, max: {w: 2.4, d: 0.7, h: 1.6},
    params: [choice('hang', 'Aufhängung', 'Hung on', {pipe: ['Rohr', 'Pipe'], rope: ['Seil', 'Rope']}), FILL, WEAR],
    slots: [METAL, slot('top', 'Stange am Seil', 'Rail on the rope', wood('beech')), slot('rope', 'Seil', 'Rope', plain('fabric', '#cdbd9f')), HANGERS, ...CLOTHES],
    facts: () => [RAIL_BELOW],
    build({w, d, h}, p) {
        const m = new Model(), rope = p.hang === 'rope', r = rope ? 0.016 : PIPE, x = w / 2 - (rope ? 0.09 : 0.04);
        if (rope) {
            m.slot('top').cylinder([-w / 2, r, 0], r, w, {roll: 90, seg: 12, edge: 0.003});
            for (const q of [-x, x]) {
                const loop = Array.from({length: 8}, (_, i): V3 => [q, r + Math.cos(i * Math.PI / 4) * (r + 0.004), Math.sin(i * Math.PI / 4) * (r + 0.004)]);
                m.slot('rope').tube([[q, 2 * r, 0], [q, h - 0.01, 0]], 0.005, {sides: 6}).tube(loop, 0.005, {sides: 5, closed: true});
                m.slot('metal').cylinder([q, h - 0.012, 0], 0.022, 0.012, {seg: 12});
            }
        } else {
            m.slot('metal').tube(roundPath([[-x, h, 0], [-x, r, 0], [x, r, 0], [x, h, 0]], 0.035, 4), r, {sides: 10});
            for (const q of [-x, x]) flange(m, [q, h, 0], true);
            if (w > 1.6) {
                m.slot('metal').tube([[0, h, 0], [0, 2 * r, 0]], r, {sides: 10});
                flange(m, [0, h, 0], true);
            }
        }
        dressRail(m, WORN, [-x + 0.03, x - 0.03], r, 0, {...worn(p, 12), width: across(d), drop: DROP, r});
        return m.parts();
    },
    symbol: ({w, d}, p) => {
        const x = w / 2 - (p.hang === 'rope' ? 0.09 : 0.04), s = new Plan().body(rectPath(0, 0, w, d)).line(linePath(p.hang === 'rope' ? [-w / 2, 0] : [-x, 0], p.hang === 'rope' ? [w / 2, 0] : [x, 0]));
        for (const q of [-x, x]) s.line(rectPath(q, 0, 0.05, 0.05, 0.025));
        return [...s.paths, ...railSymbol([-x + 0.03, x - 0.03], 0, {...worn(p, 12), width: across(d)})];
    },
};

/** Where the legs of an A-frame are at height y: they cross `under` below the top. */
const aLeg = (d: number, h: number, y: number): number => (d / 2 - 0.016) * (1 - y / (h - 0.1));
const standRail = ({w, h}: ItemSize, p: Params): {x: number; y: number; r: number} => (p.frame === 'a' ? {x: w / 2 - 0.1, y: h - 0.068, r: 0.015} : {x: w / 2 - 0.02, y: h - 0.05, r: 0.014});
const standingRail: ItemType = {
    ...common, id: 'clothes-rail-standing', name: {de: 'Kleiderstange, freistehend', en: 'Standing clothes rail'}, keywords: [...common.keywords, ...RAILS, 'kleiderständer', 'garderobenständer', 'holz', 'a-gestell', 'freistehend', 'clothes rack', 'a-frame'],
    mount: 'floor', snapBack: true, size: {w: 1.1, d: 0.55, h: 1.6}, min: {w: 0.6, d: 0.46, h: 1.2}, max: {w: 2, d: 0.7, h: 2},
    params: [choice('frame', 'Gestell', 'Frame', {a: ['A-Gestell', 'A-frame'], straight: ['Gerade, auf Kufen', 'Straight, on skids']}), FILL, WEAR, flag('shelf', 'Ablage unten', 'Shelf below', true)],
    slots: [slot('frame', 'Gestell', 'Frame', wood('beech')), slot('top', 'Ablage', 'Shelf', wood('beech')), slot('metal', 'Bügelhaken', 'Hanger hooks', BLACK), HANGERS, ...CLOTHES],
    build(size, p) {
        const {w, d, h} = size, m = new Model(), f = m.slot('frame'), {x, y, r} = standRail(size, p), low = 0.2;
        if (p.frame === 'a') {
            // two legs at either end, crossing under the rail that lies in their fork
            for (const a of [-1, 1]) for (const b of [-1, 1]) f.leg([a * (x + b * 0.016), h, aLeg(d, h, h) * b], [a * (x + b * 0.016), 0, aLeg(d, h, 0) * b], 0.015, 0.015, {seg: 10});
            f.cylinder([-w / 2, y - r, 0], r, w, {roll: 90, seg: 12, edge: 0.003});
            const z = aLeg(d, h, low);
            if (p.shelf) board(m.slot('top'), [-x - 0.05, x + 0.05], [low, low + 0.018], [-z - 0.01, z + 0.01], 0.003);
            else for (const a of [-1, 1]) f.tube([[a * x, low, -z], [a * x, low, z]], 0.011, {sides: 8});
            if (!p.shelf) f.tube([[-x, low, 0], [x, low, 0]], 0.011, {sides: 8});
        } else {
            for (const a of [-1, 1]) {
                f.box([a * x, 0, 0], [0.04, 0.03, d], {r: 0.004}).box([a * x, 0.03, 0], [0.034, h - 0.03, 0.034], {r: 0.004});
            }
            f.cylinder([-x, y - r, 0], r, 2 * x, {roll: 90, seg: 12});
            if (p.shelf) board(m.slot('top'), [-x, x], [low - 0.06, low - 0.042], [-d * 0.36, d * 0.36], 0.003);
            else f.cylinder([-x, low - 0.06, 0], 0.012, 2 * x, {roll: 90, seg: 8});
        }
        dressRail(m, WORN, [-x + 0.05, x - 0.05], y, 0, {...worn(p, 13), width: across(d), drop: y - low - 0.05, r});
        return m.parts();
    },
    symbol: (size, p) => {
        const {w, d} = size, {x} = standRail(size, p), s = new Plan().body(rectPath(0, 0, w, d, 0.02)).line(linePath([p.frame === 'a' ? -w / 2 : -x, 0], [p.frame === 'a' ? w / 2 : x, 0]));
        for (const a of [-1, 1]) s.line(linePath([a * x, -d / 2 + 0.01], [a * x, d / 2 - 0.01]));
        return [...s.paths, ...railSymbol([-x + 0.05, x - 0.05], 0, {...worn(p, 13), width: across(d)})];
    },
};

/** The hooks of the two forms: where each is, and whether it is the larger of the pegs. */
const hookRow = ({w}: ItemSize, p: Params): number[] => split(inset([-w / 2, w / 2], p.form === 'strip' ? 0.03 : 0), Math.max(1, Math.round(w / (p.form === 'strip' ? 0.11 : 0.2)))).map(q => (q[0] + q[1]) / 2);
const STRIP = 0.018;
const coatHooks: ItemType = {
    ...common, id: 'coat-hooks', name: {de: 'Garderobenhaken', en: 'Coat hooks'}, keywords: [...common.keywords, 'haken', 'kleiderhaken', 'wandhaken', 'garderobenleiste', 'hakenleiste', 'klapphaken', 'knopf', 'hooks', 'pegs', 'hook rail'],
    mount: 'wall', snapBack: true, elevation: 1.65, size: {w: 0.8, d: 0.2, h: 0.08}, min: {w: 0.08}, max: {w: 2.4}, resize: {d: false, h: false},
    params: [choice('form', 'Form', 'Form', {pegs: ['Runde Haken', 'Round pegs'], strip: ['Leiste mit Klapphaken', 'Strip with folding hooks']}), FILL, WEAR],
    slots: [slot('top', 'Holz', 'Wood', OAK), METAL, HANGERS, ...CLOTHES],
    facts: (s, p) => [
        fact('hook', 'Haken', 'Hooks', {de: `${hookRow(s, p).length}, ${p.form === 'strip' ? '4,5' : '6'} cm vor der Wand`, en: `${hookRow(s, p).length}, ${p.form === 'strip' ? '4.5' : '6'} cm from the wall`}),
        fact('depth', 'Tiefe', 'Depth', {de: 'mit Jacken', en: 'with coats on them'}), hangs({de: 'den Haken', en: 'the hooks'}),
    ],
    build(size, p) {
        const {d, h, w} = size, m = new Model(), wall = -d / 2, xs = hookRow(size, p), seed = 14, at: V3[] = [];
        if (p.form === 'strip') {
            board(m.slot('top'), [-w / 2, w / 2], [0, h], [wall, wall + STRIP], 0.003);
            // a hook that is not needed lies flat in the strip; every third one is out anyway
            const used = new Set(hookPlan(xs, worn(p, seed)).map(k => k.i));
            xs.forEach((x, i) => {
                const face = wall + STRIP, out = used.has(i) || i % 3 === 1;
                if (out) m.slot('metal').bar([[x, h - 0.018, face - 0.002], [x, 0.022, face + 0.004], [x, 0.046, face + 0.028]], 0.016, 0.005);
                else m.slot('metal').box([x, 0.014, face + 0.0012], [0.016, h - 0.028, 0.0024], {r: 0});
                at.push([x, 0.03, face + 0.012]);
            });
            dressHooks(m, WORN, at, {...worn(p, seed), back: 0.012, depth: d - STRIP, drop: DROP});
        } else {
            xs.forEach((x, i) => {
                const r = (i % 2 ? 0.75 : 1) * Math.min(h, 0.1) / 2;
                m.slot('top').lathe([x, h / 2, wall], [[0.011, 0], [0.011, 0.034], [r * 0.9, 0.044], [r, 0.05], [r, 0.056], [r * 0.82, 0.06], [0, 0.06]], {seg: 16, tilt: -90, crease: 40});
                at.push([x, h / 2 + 0.011, wall + 0.022]);
            });
            dressHooks(m, WORN, at, {...worn(p, seed), back: 0.022, depth: d, drop: DROP, r: 0.011});
        }
        return m.parts();
    },
    symbol: (size, p) => {
        const {w, d} = size, strip = p.form === 'strip', s = new Plan().body(strip ? rectPath(0, -d / 2 + STRIP / 2, w, STRIP) : rectPath(0, -d / 2 + 0.003, w, 0.006)), xs = hookRow(size, p);
        s.paths.push(...hookSymbol(xs, -d / 2 + (strip ? STRIP : 0), {...worn(p, 14), depth: d - (strip ? STRIP : 0)}));
        for (const x of xs) s.line(linePath([x, -d / 2], [x, -d / 2 + (strip ? 0.045 : 0.06)]));
        return s.paths;
    },
};

const PANEL = 0.028;
const panelHooks = ({w}: ItemSize): number => Math.max(2, Math.round(w / 0.19));
const coatPanel: ItemType = {
    ...common, id: 'coat-panel', name: {de: 'Garderobenpaneel', en: 'Coat panel'}, keywords: [...common.keywords, 'wandpaneel', 'wandgarderobe', 'lamellen', 'lamellenwand', 'akustikpaneel', 'haken', 'hutablage', 'slats', 'slat wall', 'hooks'],
    mount: 'wall', snapBack: true, elevation: 0.3, size: {w: 0.8, d: 0.28, h: 1.5}, min: {w: 0.3, d: 0.2, h: 0.6}, max: {w: 2.4, d: 0.4, h: 2.1},
    params: [FILL, WEAR, flag('shelf', 'Hutablage', 'Hat shelf', true)],
    slots: [slot('top', 'Lamellen und Ablage', 'Slats and shelf', OAK), slot('body', 'Rückwand', 'Backing', {material: 'fabric', color: '#33353a', params: {weave: 'smooth'}}), METAL, HANGERS, ...CLOTHES],
    build(size, p) {
        const {w, d, h} = size, m = new Model(), wall = -d / 2, face = wall + PANEL, x: Span = [-w / 2, w / 2], top = p.shelf ? h - 0.022 : h;
        board(m.slot('body'), x, [0, top], [wall, wall + 0.009]);
        for (const q of split(inset(x, 0.006), Math.max(3, Math.round((w - 0.012 + 0.013) / 0.04)), 0.013)) board(m.slot('top'), q, [0, top], [wall + 0.009, face]);
        if (p.shelf) {
            board(m.slot('top'), x, [top, h], [wall, d / 2], 0.003);
            for (const q of [-1, 1]) m.slot('metal').bar([[q * (w / 2 - 0.06), top - 0.1, face], [q * (w / 2 - 0.06), top - 0.004, face + 0.004], [q * (w / 2 - 0.06), top - 0.004, d / 2 - 0.03]], 0.02, 0.004);
            const n = p.fill === 'full' ? 2 : p.fill === 'few' ? 1 : 0;
            for (let i = 0; i < n && w > 0.5 + i * 0.3; i++) hat(m, WORN, [(i ? -1 : 1) * (w / 2 - 0.2), h, 0.01], 40 + i);
        }
        // the coats stay in front of the panel: they end where it ends
        dressHooks(m, WORN, hooks(m, inset(x, 0.04), top - 0.24, face, panelHooks(size)), {...worn(p, 15), back: 0.04, depth: Math.min(0.19, d - PANEL), drop: Math.min(DROP, top - 0.2)});
        return m.parts();
    },
    symbol: (size, p) => {
        const {w, d} = size, s = new Plan().body(p.shelf ? rectPath(0, 0, w, d) : rectPath(0, -d / 2 + PANEL / 2, w, PANEL)), xs = split(inset([-w / 2, w / 2], 0.04), panelHooks(size)).map(q => (q[0] + q[1]) / 2);
        s.paths.push(...hookSymbol(xs, -d / 2 + PANEL, {...worn(p, 15), depth: Math.min(0.19, d - PANEL)}));
        s.line(linePath([-w / 2, -d / 2 + PANEL], [w / 2, -d / 2 + PANEL]));
        for (const x of xs) s.line(linePath([x, -d / 2 + PANEL], [x, -d / 2 + PANEL + 0.055]));
        return s.paths;
    },
};

const openStand: ItemType = {
    ...common, id: 'hall-stand-open', name: {de: 'Offene Garderobe', en: 'Open hall stand'}, keywords: [...common.keywords, ...RAILS, 'garderobenständer', 'schuhregal', 'schuhe', 'hutablage', 'metall', 'industrie', 'shoes', 'hall'],
    mount: 'floor', snapBack: true, size: {w: 0.9, d: 0.5, h: 1.85}, min: {w: 0.5, d: 0.46, h: 1.5}, max: {w: 1.8, d: 0.65, h: 2.2}, surface: 1,
    params: [FILL, WEAR, flag('shoes', 'Mit Schuhen', 'With shoes', true)],
    slots: [
        slot('metal', 'Gestell', 'Frame', BLACK), slot('top', 'Böden', 'Shelves', OAK), slot('sole', 'Sohlen', 'Soles', {material: 'rubber', color: '#e8e4dc'}),
        slot('shoe1', 'Schuhe 1', 'Shoes 1', {material: 'leather', color: '#6b4630'}), slot('shoe2', 'Schuhe 2', 'Shoes 2', {material: 'fabric', color: '#d5d9da'}), HANGERS, ...CLOTHES,
    ],
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('metal'), q = 0.02, x = w / 2 - q / 2, z = d / 2 - q / 2, rail = h - 0.022 - 0.075, levels = [0.14, 0.4];
        // two ladders of square tube, the shelves between them
        for (const a of [-1, 1]) {
            for (const b of [-1, 1]) s.box([a * x, 0, b * z], [q, h - 0.022, q], {r: 0.002, seg: 1});
            for (const y of [...levels.map(l => l - q), h - 0.022 - q]) s.box([a * x, y, 0], [q, q, d - 2 * q], {r: 0});
        }
        board(m.slot('top'), [-w / 2, w / 2], [h - 0.022, h], [-d / 2, d / 2], 0.003);
        s.tube([[-x, rail, 0], [x, rail, 0]], 0.0125, {sides: 10});
        const pairs = Math.max(1, Math.floor((w - 0.1) / 0.27));
        let shod = 0;
        levels.forEach((y, i) => {
            board(m.slot('top'), [-x + q / 2, x - q / 2], [y, y + 0.018], [-d / 2 + 0.004, d / 2 - 0.004], 0.002);
            // a few pairs say what the shelves are for; more would cost more than the stand
            if (p.shoes) for (let k = 0; k < pairs; k++) if ((i + k) % 3 !== 2 && shod++ < 3) shoes(m, -w / 2 + 0.05 + (k + 0.5) * (w - 0.1) / pairs, y + 0.018, d / 2 - 0.19, (i + k) % 2 ? 'shoe2' : 'shoe1', 0.95);
        });
        if (p.fill !== 'none') hat(m, WORN, [w > 0.7 ? w / 2 - 0.22 : 0, h, -0.03], 41);
        dressRail(m, WORN, [-x + 0.05, x - 0.05], rail, 0, {...worn(p, 16), width: across(d), drop: rail - levels[1]! - 0.018 - (p.shoes ? 0.12 : 0.03)});
        return m.parts();
    },
    symbol: ({w, d}, p) => [
        ...new Plan().body(rectPath(0, 0, w, d)).line(linePath([-w / 2 + 0.02, 0], [w / 2 - 0.02, 0])).paths,
        ...railSymbol([-w / 2 + 0.06, w / 2 - 0.06], 0, {...worn(p, 16), width: across(d)}),
    ],
};

export const hall: ItemType[] = [wallRail, ceilingRail, standingRail, coatHooks, coatPanel, openStand];
