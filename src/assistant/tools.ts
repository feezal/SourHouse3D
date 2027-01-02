// What the model can do: read the house, change it, look at it, look closer at a photo; and look things up in the person's other houses.
import type {Editor} from '../app/editor.ts';
import {earthOf} from '../app/earth.ts';
import {SOILS, soilOf, TOPSOIL_LOOSE} from '../geom/earthwork.ts';
import {quantities, QUANTITY_GROUPS} from '../geom/quantities.ts';
import {groundHeight} from '../geom/terrain.ts';
import {nearestOnSegment, pointInPolygon, rad} from '../geom/vec.ts';
import {mainLevel} from '../io/plan-picture.ts';
import {levelOf} from '../model/doc.ts';
import {assetsOf, plainWalls} from '../model/commands/index.ts';
import type {HomeDoc, Id, Pt} from '../model/types.ts';
import {planSvg} from '../plan2d/export.ts';
import {GROUPS, AREAS, PLACE_WORDS, groupNamed, techCategory, type AreaId, type Place} from '../catalog/groups.ts';
import {offeredTypes} from '../catalog/installed.ts';
import {findItems, type Query} from '../catalog/search.ts';
import {describe, facts, outline, overview, said as quoted} from './describe.ts';
import {detailsText, foundText, operationsInFull} from './knowledge.ts';
import {Bench, carryOut, OPERATIONS, type Source} from './operations.ts';
import {listHouses, openOther, OtherProblem, preface, title, type About, type Library} from './others.ts';
import {base64, cropPhoto, type Photo} from './photos.ts';
import type {Content, ToolSpec} from './provider.ts';
import {Problem, type Refs} from './refs.ts';
import {bool, fault, list, num, obj, oneOf, str, type Schema} from './schema.ts';

/** What the 3D view does for the assistant (view3d/house-view.ts has it); null while it cannot. */
export type Photograph = (shot: {eye: [number, number, number]; yaw: number; pitch: number; fov: number} | {yaw: number; pitch: number}, w: number, h: number) => Promise<Blob | null>;

/** An SVG as a picture, so many pixels long: base64 of a JPEG. It comes from outside too, because drawing needs a browser and nothing else here does. */
export type Draw = (svg: string, longest: number) => Promise<string>;

export interface Workplace {
    editor: Editor;
    refs: Refs;
    /** the storey that was on the screen when the person asked; it stays the default until they ask again */
    levelId: Id;
    photos: ReadonlyMap<string, Photo>;
    photograph: Photograph;
    draw: Draw;
    /** who does it, when it is not the assistant: stands before what the step is called */
    by?: string;
    /** false: another house has been opened meanwhile */
    still: () => boolean;
    /** the person's other houses, only to read; null where there are none to be had */
    library: Library | null;
    /** the person has stopped it: nobody waits for a slow line any more */
    signal?: AbortSignal;
}
export interface Done {
    content: Content[];
    failed: boolean;
    /** what the person sees of it */
    picture?: string;
    /** what was looked at in another house, for the person to see */
    about?: About;
    /** the short names of what was made or changed */
    names?: string[];
    /** some operations were not possible */
    partly?: boolean;
    /** the document this made, if it made one */
    made?: HomeDoc;
    /** and the one it was made from */
    from?: HomeDoc;
}

/**
 * How large a picture of the house is. It is paid for by its area (a token for every 28 × 28 pixels) and stays in the conversation, so it has to be right
 * before it is sent: afterwards nothing may be changed any more. `normal` shows what stands where and in which colour, `high` the bars of a window.
 */
export const LOOKS = {normal: [756, 504], high: [1176, 784]} as const;
/** The plan as large as its lettering needs: so many pixels for a metre, within these for the longer side. */
const PLAN = {metre: 64, least: 560, most: 1008, high: 1400};
/** `w`, `h`: the paper, in metres of the house */
export function planSize(w: number, h: number, high = false): [number, number] {
    const long = Math.max(w, h), side = high ? PLAN.high : Math.min(PLAN.most, Math.max(PLAN.least, long * PLAN.metre)), k = side / long;
    return [Math.round(w * k), Math.round(h * k)];
}

const POINT: Schema = list(num(), '[x, y] in plan metres', 2, 2);
const SIDES = ['bottom', 'bottom-left', 'left', 'top-left', 'top', 'top-right', 'right', 'bottom-right'];
const share = (what: string): Schema => num(what, 0, 1);

export const TOOLS: ToolSpec[] = [
    {
        name: 'read_house', description: 'The house as it is now, in words and numbers, with the short names of everything in it: the storey on the screen and an outline of the others, or one storey in full with `level`. Only to look up what you have not been told: what the person changes is told to you, and what you change is in the results. With `house` another house of the person, which can only be read: first its outline, then the storeys you need with `level`.',
        input: obj({level: str('only this storey, in full; "all": every storey in full, which is long'), house: str('another house of the person: its name, or its short name (H1) from list_houses. Leave it out for the open house')}),
    },
    {
        name: 'list_houses', description: 'The names of all houses of the person, with when, by whom and on what device each was changed. Only when they refer to another house and its name is not clear, or ask what houses there are.',
        input: obj({}),
    },
    {
        name: 'change_house', description: 'Carries out a list of operations, one after the other, as one step the person can undo. What is not possible is left out and reported; the others are done. The result names what was made and says what stands in the way of something: read it instead of looking. The operations and their fields are in your instructions.',
        input: obj({
            summary: str('two to six words in the language of the person: what this step does. They see it at once'),
            operations: {type: 'array', minItems: 1, maxItems: 300, items: {type: 'object', properties: {op: oneOf(Object.keys(OPERATIONS))}, required: ['op'], additionalProperties: true}},
        }, ['summary', 'operations']),
    },
    {
        name: 'details', description: 'What the list in your instructions leaves out: of a type its slots for finishes, its params with their values and its ready-made sizes; of a material its own colour, params and presets; of a group all its types in full; of an operation used seldom (op:line) its fields. Ask for everything a task needs in one call, and only before you set single slots, params or a material\'s params you do not know.',
        input: obj({ids: list(str('the id of a type, of a material, of a group like "bath", or op:<operation>'), 'several at once', 1, 40)}, ['ids']),
    },
    {
        name: 'find_items', description: 'Looks for things to place, by the search the person has in the catalogue: among everything built in and the models only they have. For "something for the wall, at most 60 wide", for a word that is in no id, or for their own models. Every condition is optional; all given ones must hold. The answer names each hit with its size and group, and the ready-made size that fits what was asked.',
        input: obj({
            text: str('words in English or German, also measures as people say them: "bed 180", "shelf up to 60"'), group: str('a group of the list in your instructions, like "refuse"'), area: oneOf(AREAS.map(a => a.id)),
            place: oneOf(Object.keys(PLACE_WORDS), 'the room or spot it goes to; what fits anywhere (lamps, switches, pictures, plants) counts everywhere'), mount: oneOf(['floor', 'wall', 'ceiling']), outdoor: bool('true: only what belongs outside; false: only what belongs inside'),
            max_width: num('metres', 0.01, 30), max_depth: num('metres', 0.01, 30), max_height: num('metres', 0.01, 20),
        }),
    },
    {
        name: 'look', description: 'A picture of the house as it is now. It costs time and money: ask for it when the numbers cannot tell you, and then for all the views you need at once, in the same turn as the change_house they show. "plan": the drawing of one storey. "house": the whole house from outside, from one side of the plan, a little from above. "eye": what a person sees from a point, in a room or outside; use it to compare with a photo. Of another house only the plan.',
        input: obj({
            view: oneOf(['plan', 'house', 'eye']), house: str('view plan: another house of the person, as in read_house'), level: str('plan and eye: the storey; default: the one on the screen'), side: oneOf(SIDES, 'house: the side of the plan one looks from; default bottom-left'),
            at: {...POINT, description: 'eye: where one stands, [x, y]'}, towards: {...POINT, description: 'eye: what one looks at, [x, y]'}, eye_height: num('eye: default 1.6', 0.1, 30),
            detail: oneOf(['normal', 'high'], 'high: larger, only when something small decides, like the bars of a window or the pattern of a floor; otherwise leave it out'),
            tilt: num('eye: degrees up (+) or down (−); default −6', -80, 60), angle: num('eye: how wide the view is in degrees; a phone photo has about 65, its wide lens 100', 20, 110),
        }, ['view']),
    },
    {
        name: 'quantities', description: 'What there is to order for the garden, counted from the drawing: areas, base courses, edgings, walls, water, plants, pipes; where today\'s garden is recorded also earth to dig off, fill up, carry away (firm and loose m³) and what goes. Any amount you name comes from here, never from a sum of your own.',
        input: obj({groups: list(oneOf(QUANTITY_GROUPS.map(g => g.id)), 'default: all', 1), only: list(str(), 'short names: only these things', 1)}),
    },
    {
        name: 'zoom_photo', description: 'A part of a photo of the person, enlarged from the original. Give the part as shares of the picture, from its upper left corner.',
        input: obj({photo: str('photo1, photo2, …'), x: share('left edge'), y: share('upper edge'), w: num('width', 0.02, 1), h: num('height', 0.02, 1)}, ['photo', 'x', 'y', 'w', 'h']),
    },
];

/** one operation that does not exist is no reason to turn all of them away: each is checked when its turn comes */
const LOOSE: Schema = obj({summary: str(), operations: {type: 'array', minItems: 1, maxItems: 300}}, ['summary', 'operations']);

const said = (text: string): Content[] => [{kind: 'text', text}];

export async function useTool(name: string, input: unknown, at: Workplace): Promise<Done> {
    const spec = TOOLS.find(x => x.name === name), wrong = spec ? fault(input, name === 'change_house' ? LOOSE : spec.input) : `there is no tool "${name}"`;
    if (wrong) return {content: said(wrong), failed: true};
    const a = input as Record<string, unknown>;
    try {
        switch (name) {
            case 'read_house': return await read(at, a);
            case 'list_houses':
                if (!at.library) throw new Problem('other houses cannot be read here');
                return {content: said(await soon(at, listHouses(at.library, at.refs))), failed: false, about: {what: 'list'}};
            case 'change_house': return await change(at, a['summary'] as string, a['operations'] as unknown[]);
            case 'look': return await look(at, a);
            case 'details': return {content: said(detailsText(a['ids'] as string[], offeredTypes(at.editor.store.doc))), failed: false};
            case 'find_items': return {content: said(find(at, a)), failed: false};
            case 'quantities': return {content: said(await soon(at, counted(at, a))), failed: false};
            default: {
                const p = at.photos.get(a['photo'] as string);
                if (!p) throw new Problem(`there is no ${String(a['photo'])}; there are ${[...at.photos.keys()].join(', ') || 'no photos'}`);
                const [x, y, w, h] = ['x', 'y', 'w', 'h'].map(k => a[k] as number) as [number, number, number, number], data = await cropPhoto(p, x, y, w, h);
                return {content: [{kind: 'picture', data}], failed: false, picture: `data:image/jpeg;base64,${data}`};
            }
        }
    } catch (e) {
        if (!(e instanceof Problem)) throw e;
        if (e instanceof OtherProblem) return {content: said(e.message), failed: e.bad, about: e.about};
        return {content: said(e.message), failed: true};
    }
}

/** The same rows the person sees in the panel, in English and unrounded enough to go on with. */
async function counted(at: Workplace, a: Record<string, unknown>): Promise<string> {
    const {doc} = at.editor.store, earth = await earthOf(doc), names = a['only'] as string[] | undefined, groups = a['groups'] as string[] | undefined;
    const only = names && new Set(names.map(n => at.refs.find(doc, n).id)), list = quantities(doc, {...(only ? {only} : {}), earth}), rows = list.rows.filter(r => !groups || groups.includes(r.group));
    if (!rows.length) return 'nothing of that is in the garden';
    const many = (v: number, unit: string): string => `${unit === 'pcs' ? Math.round(v) : Math.round(v * 100) / 100} ${unit}`;
    const line = (r: (typeof rows)[number]): string => `${r.state ? `${r.state}: ` : ''}${r.what.en}${r.what.de === r.what.en ? '' : ` (${r.what.de})`}${r.size ? `, ${r.size.en}` : ''}: ${many(r.amount, r.unit)}${r.also ? ` = ${many(r.also.amount, r.also.unit)}` : ''}${r.was === undefined ? '' : `, today ${many(r.was, r.unit)}`}${r.order === undefined ? '' : `, with waste ${many(r.order, r.unit)}`}${r.note ? ` [${r.note.en}]` : ''}`;
    const s = soilOf(doc), ground = earth ? [`earth: m³ is firm soil as it lies, "m³ loose" dug up (× ${SOILS[s.kind].loose}, topsoil × ${TOPSOIL_LOOSE}); topsoil ${s.topsoil} m is assumed unless the person said so; ± comes from how well the heights are known, estimated ones are no measurements: say so`, ...(earth.measure.length ? [`one measured height of today's ground would help most at (the person types it under Mengen, Hier messen): ${earth.measure.map(p => `[${p.x.toFixed(1)}, ${p.y.toFixed(1)}], for ${Math.round(p.area)} m²`).join('; ')}`] : [])] : [];
    return [...ground, ...QUANTITY_GROUPS.flatMap(g => { const own = rows.filter(r => r.group === g.id); return own.length ? [`${g.id}:`, ...own.map(line)] : []; }),
        `assumed, not measured: ${list.assumed.map(x => `${x.name.en} ${x.value} ${x.unit}`).join('; ') || 'nothing'}`].join('\n');
}

/** The catalogue's own search, with the conditions as the model gives them. */
function find(at: Workplace, a: Record<string, unknown>): string {
    const group = a['group'] as string | undefined;
    if (group !== undefined && !groupNamed(group)) throw new Problem(`there is no group "${group}"; the groups are ${GROUPS.map(g => g.id).join(', ')}`);
    const q: Query = {};
    if (typeof a['text'] === 'string') q.text = a['text'];
    if (group !== undefined) q.group = group;
    if (a['area'] !== undefined) q.area = a['area'] as AreaId;
    if (a['place'] !== undefined) q.place = a['place'] as Place;
    if (a['mount'] !== undefined) q.mount = a['mount'] as NonNullable<Query['mount']>;
    if (a['outdoor'] !== undefined) q.outdoor = a['outdoor'] as boolean;
    if (a['max_width'] !== undefined) q.maxWidth = a['max_width'] as number;
    if (a['max_depth'] !== undefined) q.maxDepth = a['max_depth'] as number;
    if (a['max_height'] !== undefined) q.maxHeight = a['max_height'] as number;
    if (!Object.keys(q).length) throw new Problem('give at least one of text, group, area, place, mount, outdoor or a size');
    const hits = findItems(offeredTypes(at.editor.store.doc), q, 'en');
    // nothing found is an answer too, and it says where to look instead of leaving the model to make something up
    return hits.length ? foundText(hits) : `nothing fits that. Try another word or fewer conditions, or look through a group with details: ${GROUPS.map(g => g.id).join(', ')}. For a plain shape take block or cylinder.`;
}

/** What has to come over a line first; stopping does not wait for it. */
async function soon<T>(at: Workplace, work: Promise<T>): Promise<T> {
    const {signal} = at;
    if (!signal) return work;
    let stop: () => void = () => undefined;
    try {
        return await Promise.race([work, new Promise<never>((_, no) => {
            stop = () => no(new Problem('not done: the person has stopped you'));
            if (signal.aborted) stop();
            signal.addEventListener('abort', stop);
        })]);
    } finally {
        signal.removeEventListener('abort', stop);
    }
}
const another = (a: Record<string, unknown>): string | null => (typeof a['house'] === 'string' && a['house'].trim() ? a['house'] : null);

async function read(at: Workplace, a: Record<string, unknown>): Promise<Done> {
    const house = another(a), level = a['level'] as string | undefined, all = level?.toLowerCase() === 'all';
    const got = house === null ? null : await soon(at, openOther(at.library, at.refs, house));
    if (!got || !('doc' in got)) return {content: said(`${got ? 'That is the open house itself.\n' : ''}${readHouse(at, level)}`), failed: false};
    const {doc, other, card} = got, only = level === undefined || all ? undefined : other.refs.level(doc, level);
    const text = only || all ? describe(doc, other.refs, undefined, only) : `${outline(doc, other.refs)}\nThis is the outline. Read a storey in full with level.`;
    return {content: said(`${preface(got)}\n${text}`), failed: false, about: {what: 'read', name: title(card), ...(only ? {storey: levelOf(doc, only)!.name} : {})}};
}
/** The houses a list of operations copies from, read before the first one is carried out: what cannot be had is said by the operation that wants it. */
async function sources(at: Workplace, operations: readonly unknown[]): Promise<Map<string, Source | Problem>> {
    const out = new Map<string, Source | Problem>();
    for (const raw of operations) {
        const a = raw as {op?: unknown; house?: unknown} | null;
        if (a?.op !== 'copy_from' || typeof a.house !== 'string' || out.has(a.house)) continue;
        try {
            const got = await soon(at, openOther(at.library, at.refs, a.house));
            if (!('doc' in got)) throw new Problem('that is the open house itself; copy_from takes from another one');
            const models = assetsOf(got.doc, Object.keys(got.doc.items)).map(m => m.id);
            // without a line they are missing, and the walls come all the same
            const missing = models.length ? await soon(at, at.library!.bring(models).catch(() => models)) : [];
            out.set(a.house, {other: got.other, doc: got.doc, missing});
        } catch (e) {
            if (!(e instanceof Problem)) throw e;
            out.set(a.house, e);
        }
    }
    return out;
}

const readHouse = (at: Workplace, level?: string): string => {
    const {doc, levelId} = at.editor.store;
    if (level === undefined) return overview(doc, at.refs, levelId);
    return describe(doc, at.refs, levelId, level.toLowerCase() === 'all' ? undefined : at.refs.level(doc, level));
};
/** The short names of what is different now, for those who read later what was done. */
function touched(before: HomeDoc, after: HomeDoc, refs: Refs): string[] {
    const was = facts(before, refs);
    return [...facts(after, refs)].filter(([name, f]) => f.storey && was.get(name)?.line !== f.line).map(([name]) => name).slice(0, 12);
}

async function change(at: Workplace, summary: string, operations: unknown[]): Promise<Done> {
    const {editor} = at, {store} = editor, others = await sources(at, operations);
    // the person is pulling at something: their hand goes first
    for (let i = 0; i < 200 && store.busy; i++) await new Promise(go => setTimeout(go, 100));
    if (!at.still()) throw new Problem('not done: the person has opened another house');
    if (store.busy) throw new Problem('the person is working on the house at this moment; try again');
    const before = store.doc, empty = !Object.keys(before.walls).length && !Object.keys(before.items).length;
    const start = levelOf(before, at.levelId) ? at.levelId : store.levelId;
    const bench = new Bench(before, start, at.refs, (d, r) => store.derive(d, r), house => {
        const s = others.get(house);
        if (s && !(s instanceof Problem)) return s;
        throw s ?? new Problem(`there is no house ${quoted(house)}`);
    }), r = carryOut(bench, operations);
    const from = [...others.values()].find(s => !(s instanceof Problem)) as Source | undefined, asked = [...others.values()].find(s => s instanceof OtherProblem) as OtherProblem | undefined;
    const about: {about?: About} = from ? {about: {what: 'copied', name: from.other.name}} : asked ? {about: asked.about} : {};
    const told = said([...r.lines, ...(bench.misread.size ? [`\nHow these are written:\n${operationsInFull([...bench.misread])}`] : [])].join('\n'));
    if (bench.doc === before) return {content: told, failed: r.done === 0, partly: r.failed + r.cut > 0, ...(from ? {} : about)};
    // the house tool of an empty lawn has nothing to wait for any more
    if (empty && editor.tool?.id === 'house') editor.setTool('select');
    store.adopt([at.by, summary.trim()].filter(Boolean).join(': ').slice(0, 80) || 'Assistant', bench.doc);
    const [only] = bench.touched;
    if (bench.touched.size === 1 && only !== store.levelId && levelOf(store.doc, only!)) store.setLevel(only!);
    // pipes and cables are hidden until somebody wants to see them: who has asked for one does
    const now = store.doc, built = Object.values(now.items).filter(i => !before.items[i.id] && techCategory(i.type));
    editor.welcome(built, Object.values(now.lines).filter(l => bench.laid.has(l.id) || !before.lines[l.id]));
    if (empty) editor.lookAt({to: 'fit'});
    return {content: told, failed: false, partly: r.failed + r.cut > 0, made: store.doc, from: before, names: touched(before, store.doc, at.refs), ...about};
}

const inWall = (doc: HomeDoc, levelId: Id, p: Pt): boolean => plainWalls(doc, levelId).some(w => nearestOnSegment(p, w.a, w.b).d < w.thickness / 2 + 0.05);

/** the sheet is drawn at 1:100, so its millimetres are tenths of a metre */
function planOf(draw: Draw, doc: HomeDoc, levelId: Id, high: boolean): Promise<string> {
    const svg = planSvg(doc, levelId, {dimensions: false, margin: 4, garden: false, roof: false}), [w, h] = ['width', 'height'].map(k => Number(new RegExp(`${k}="([\\d.]+)mm"`).exec(svg)![1]) / 10) as [number, number];
    return draw(svg, Math.max(...planSize(w, h, high)));
}

async function look(at: Workplace, a: Record<string, unknown>): Promise<Done> {
    const house = another(a), got = house === null ? null : await soon(at, openOther(at.library, at.refs, house)), high = a['detail'] === 'high', [wide, tall] = LOOKS[high ? 'high' : 'normal'];
    if (got && 'doc' in got) {
        // in 3D there is one house at a time: a second scene beside it is more than a phone has room for
        if (a['view'] !== 'plan') throw new Problem('of another house there is only view "plan"; its form is in read_house: storeys, roof, pitch');
        const {doc, other, card} = got, id = a['level'] === undefined ? mainLevel(doc) : other.refs.level(doc, a['level'] as string), data = await planOf(at.draw, doc, id, high);
        return {
            content: [{kind: 'picture', data}, ...said(`${preface(got)}\nPlan of ${other.refs.name('level', id)}.`)], failed: false, picture: `data:image/jpeg;base64,${data}`,
            about: {what: 'plan', name: title(card), storey: levelOf(doc, id)!.name},
        };
    }
    const {store} = at.editor, {doc} = store, fallback = levelOf(doc, at.levelId) ? at.levelId : store.levelId;
    const levelId = a['level'] === undefined ? fallback : at.refs.level(doc, a['level'] as string), level = levelOf(doc, levelId)!;
    const show = (data: string, text?: string): Done => ({content: [{kind: 'picture', data}, ...(text ? said(text) : [])], failed: false, picture: `data:image/jpeg;base64,${data}`});
    if (a['view'] === 'plan') return show(await planOf(at.draw, doc, levelId, high), `Plan of ${at.refs.name('level', levelId)}.`);
    let blob: Blob | null, note = '';
    if (a['view'] === 'house') {
        // from the bottom one looks up the plan; the angle grows clockwise
        const i = SIDES.indexOf((a['side'] as string | undefined) ?? 'bottom-left');
        blob = await at.photograph({yaw: i * Math.PI / 4, pitch: rad(-18)}, wide, tall);
    } else {
        if (!a['at'] || !a['towards']) throw new Problem('view "eye" needs at and towards');
        const [p, q] = [a['at'], a['towards']].map(v => ({x: (v as number[])[0]!, y: (v as number[])[1]!})) as [Pt, Pt];
        if (Math.hypot(q.x - p.x, q.y - p.y) < 0.05) throw new Problem('at and towards are the same point');
        const inside = Object.values(doc.rooms).some(r => r.levelId === levelId && pointInPolygon(p, r.polygon));
        const y = (inside ? level.elevation : groundHeight(doc, p)) + ((a['eye_height'] as number | undefined) ?? 1.6), open = rad((a['angle'] as number | undefined) ?? 70);
        if (inWall(doc, levelId, p)) note = 'You stand in a wall there; choose another point.';
        blob = await at.photograph({eye: [p.x, y, p.y], yaw: Math.atan2(q.x - p.x, p.y - q.y), pitch: rad((a['tilt'] as number | undefined) ?? -6), fov: 2 * Math.atan(Math.tan(open / 2) / 1.5) * 180 / Math.PI}, wide, tall);
    }
    if (!blob) throw new Problem('the 3D view is in use by the person just now, or could not be painted; look at the plan instead');
    return show(await base64(blob), note);
}
