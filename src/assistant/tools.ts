// The four things the model can do: read the house, change it, look at it, look closer at a photo.
import type {Editor} from '../app/editor.ts';
import {nearestOnSegment, pointInPolygon, rad} from '../geom/vec.ts';
import {plainWalls} from '../model/commands/index.ts';
import {levelOf} from '../model/doc.ts';
import type {HomeDoc, Id, Pt} from '../model/types.ts';
import {planSvg} from '../plan2d/export.ts';
import {describe} from './describe.ts';
import {Bench, carryOut, OPERATIONS} from './operations.ts';
import {base64, cropPhoto, pictureOfSvg, type Photo} from './photos.ts';
import type {Content, ToolSpec} from './provider.ts';
import {Problem, type Refs} from './refs.ts';
import {fault, list, num, obj, oneOf, str, type Schema} from './schema.ts';

/** What the 3D view does for the assistant (view3d/house-view.ts has it); null while it cannot. */
export type Photograph = (shot: {eye: [number, number, number]; yaw: number; pitch: number; fov: number} | {yaw: number; pitch: number}, w: number, h: number) => Promise<Blob | null>;

export interface Workplace {
    editor: Editor;
    refs: Refs;
    /** the storey that was on the screen when the person asked; it stays the default until they ask again */
    levelId: Id;
    photos: ReadonlyMap<string, Photo>;
    photograph: Photograph;
    /** false: another house has been opened meanwhile */
    still: () => boolean;
}
export interface Done {
    content: Content[];
    failed: boolean;
    /** what the person sees of it */
    picture?: string;
    /** some operations were not possible */
    partly?: boolean;
    /** the document this made, if it made one */
    made?: HomeDoc;
}

const POINT: Schema = list(num(), '[x, y] in plan metres', 2, 2);
const SIDES = ['bottom', 'bottom-left', 'left', 'top-left', 'top', 'top-right', 'right', 'bottom-right'];
const share = (what: string): Schema => num(what, 0, 1);

export const TOOLS: ToolSpec[] = [
    {
        name: 'read_house', description: 'The house as it is now, in words and numbers, with the short names of everything in it. Everything, or one storey. Needed when the person has changed something since, or to look something up.',
        input: obj({level: str('only this storey')}),
    },
    {
        name: 'change_house', description: 'Carries out a list of operations, one after the other, as one step the person can undo. What is not possible is left out and reported; the others are done. The operations and their fields are in your instructions.',
        input: obj({
            summary: str('two to six words in the language of the person: what this step does. They see it at once'),
            operations: {type: 'array', minItems: 1, maxItems: 300, items: {type: 'object', properties: {op: oneOf(Object.keys(OPERATIONS))}, required: ['op'], additionalProperties: true}},
        }, ['summary', 'operations']),
    },
    {
        name: 'look', description: 'A picture of the house as it is now. "plan": the drawing of one storey. "house": the whole house from outside, from one side of the plan, a little from above. "eye": what a person sees from a point, in a room or outside; use it to compare with a photo.',
        input: obj({
            view: oneOf(['plan', 'house', 'eye']), level: str('plan and eye: the storey; default: the one on the screen'), side: oneOf(SIDES, 'house: the side of the plan one looks from; default bottom-left'),
            at: {...POINT, description: 'eye: where one stands, [x, y]'}, towards: {...POINT, description: 'eye: what one looks at, [x, y]'}, eye_height: num('eye: default 1.6', 0.1, 30),
            tilt: num('eye: degrees up (+) or down (−); default −6', -80, 60), angle: num('eye: how wide the view is in degrees; a phone photo has about 65, its wide lens 100', 20, 110),
        }, ['view']),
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
            case 'read_house': return {content: said(readHouse(at, a['level'] as string | undefined)), failed: false};
            case 'change_house': return await change(at, a['summary'] as string, a['operations'] as unknown[]);
            case 'look': return await look(at, a);
            default: {
                const p = at.photos.get(a['photo'] as string);
                if (!p) throw new Problem(`there is no ${String(a['photo'])}; there are ${[...at.photos.keys()].join(', ') || 'no photos'}`);
                const [x, y, w, h] = ['x', 'y', 'w', 'h'].map(k => a[k] as number) as [number, number, number, number], data = await cropPhoto(p, x, y, w, h);
                return {content: [{kind: 'picture', data}], failed: false, picture: `data:image/jpeg;base64,${data}`};
            }
        }
    } catch (e) {
        if (!(e instanceof Problem)) throw e;
        return {content: said(e.message), failed: true};
    }
}

export const readHouse = (at: Workplace, level?: string): string => {
    const doc = at.editor.store.doc;
    return describe(doc, at.refs, at.editor.store.levelId, level === undefined ? undefined : at.refs.level(doc, level));
};

async function change(at: Workplace, summary: string, operations: unknown[]): Promise<Done> {
    const {editor} = at, {store} = editor;
    // the person is pulling at something: their hand goes first
    for (let i = 0; i < 200 && store.busy; i++) await new Promise(go => setTimeout(go, 100));
    if (!at.still()) throw new Problem('not done: the person has opened another house');
    if (store.busy) throw new Problem('the person is working on the house at this moment; try again');
    const before = store.doc, empty = !Object.keys(before.walls).length && !Object.keys(before.items).length;
    const start = levelOf(before, at.levelId) ? at.levelId : store.levelId;
    const bench = new Bench(before, start, at.refs, (d, r) => store.derive(d, r)), r = carryOut(bench, operations);
    if (bench.doc === before) return {content: said(r.lines.join('\n')), failed: r.done === 0, partly: r.failed > 0};
    // the house tool of an empty lawn has nothing to wait for any more
    if (empty && editor.tool?.id === 'house') editor.setTool('select');
    store.adopt(summary.trim().slice(0, 80) || 'Assistant', bench.doc);
    const [only] = bench.touched;
    if (bench.touched.size === 1 && only !== store.levelId && levelOf(store.doc, only!)) store.setLevel(only!);
    if (empty) editor.lookAt({to: 'fit'});
    return {content: said(r.lines.join('\n')), failed: false, partly: r.failed > 0, made: store.doc};
}

const inWall = (doc: HomeDoc, levelId: Id, p: Pt): boolean => plainWalls(doc, levelId).some(w => nearestOnSegment(p, w.a, w.b).d < w.thickness / 2 + 0.05);

async function look(at: Workplace, a: Record<string, unknown>): Promise<Done> {
    const {store} = at.editor, {doc} = store, fallback = levelOf(doc, at.levelId) ? at.levelId : store.levelId;
    const levelId = a['level'] === undefined ? fallback : at.refs.level(doc, a['level'] as string), level = levelOf(doc, levelId)!;
    const show = (data: string, text?: string): Done => ({content: [{kind: 'picture', data}, ...(text ? said(text) : [])], failed: false, picture: `data:image/jpeg;base64,${data}`});
    if (a['view'] === 'plan') return show(await pictureOfSvg(planSvg(doc, levelId, {dimensions: false, margin: 4, garden: false, roof: false})), `Plan of ${at.refs.name('level', levelId)}.`);
    let blob: Blob | null, note = '';
    if (a['view'] === 'house') {
        // from the bottom one looks up the plan; the angle grows clockwise
        const i = SIDES.indexOf((a['side'] as string | undefined) ?? 'bottom-left');
        blob = await at.photograph({yaw: i * Math.PI / 4, pitch: rad(-18)}, 1200, 800);
    } else {
        if (!a['at'] || !a['towards']) throw new Problem('view "eye" needs at and towards');
        const [p, q] = [a['at'], a['towards']].map(v => ({x: (v as number[])[0]!, y: (v as number[])[1]!})) as [Pt, Pt];
        if (Math.hypot(q.x - p.x, q.y - p.y) < 0.05) throw new Problem('at and towards are the same point');
        const inside = Object.values(doc.rooms).some(r => r.levelId === levelId && pointInPolygon(p, r.polygon));
        const y = (inside ? level.elevation : doc.site.groundElevation) + ((a['eye_height'] as number | undefined) ?? 1.6), wide = rad((a['angle'] as number | undefined) ?? 70);
        if (inWall(doc, levelId, p)) note = 'You stand in a wall there; choose another point.';
        blob = await at.photograph({eye: [p.x, y, p.y], yaw: Math.atan2(q.x - p.x, p.y - q.y), pitch: rad((a['tilt'] as number | undefined) ?? -6), fov: 2 * Math.atan(Math.tan(wide / 2) / 1.5) * 180 / Math.PI}, 1200, 800);
    }
    if (!blob) throw new Problem('the 3D view is in use by the person just now; look at the plan instead');
    return show(await base64(blob), note);
}
