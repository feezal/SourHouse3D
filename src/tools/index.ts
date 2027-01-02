// All tools and their actions.
import type {Editor} from '../app/editor.ts';
import './hud.ts';
import './strings.ts';
import {HouseTool} from './house.ts';
import {ItemTool} from './item.ts';
import {LineTool} from './line.ts';
import {MeasureTool, SplitTool} from './mark.ts';
import {DormerTool, RoofWindowTool} from './onroof.ts';
import {OpeningTool} from './opening.ts';
import {PasteTool} from './paste.ts';
import {BarrierTool, RoofTool, RoomTools, ZoneTool} from './outline.ts';
import {PaintTool} from './paint.ts';
import {RampTool} from './ramp.ts';
import {SelectTool} from './select.ts';
import {StairTool} from './stair.ts';
import {TerraceTool} from './terrace.ts';
import {UnderlayTool} from './underlay.ts';
import {WalkInTool} from './walkin.ts';
import {WallTool} from './wall.ts';

/** letters: V as in every drawing program, the rest by the German or English word where one is free */
const SHORTCUTS: Record<string, string> = {
    select: 'V', house: 'H', wall: 'W', room: 'Q', opening: 'D', item: 'I', stair: 'T', roof: 'O', dormer: 'G', roofwindow: 'Shift+G',
    zone: 'Z', barrier: 'B', paint: 'P', measure: 'M', split: 'S', line: 'L', terrace: 'Shift+O',
};

export function registerTools(editor: Editor): void {
    for (const tool of [
        new SelectTool(), new HouseTool(), new WallTool(), new RoomTools(), new OpeningTool(), new ItemTool(), new StairTool(), new RoofTool(),
        new DormerTool(), new RoofWindowTool(), new ZoneTool(), new RampTool(), new BarrierTool(), new PaintTool(), new MeasureTool(), new SplitTool(), new UnderlayTool(), new WalkInTool(),
        new PasteTool(), new LineTool(), new TerraceTool(),
    ]) editor.registerTool(tool);
    // the picture's tool has an action for each thing it does (io/plan-files.ts), the walk has its own (ui/actions.ts), pasting is one of the model's
    editor.registerAction(...[...editor.tools.keys()].filter(id => id !== 'underlay' && id !== 'walkin' && id !== 'paste').map(id => ({
        id: `tool.${id}`, label: `tool.${id}`, icon: id, shortcut: SHORTCUTS[id]!, group: 'tool' as const,
        checked: () => editor.tool?.id === id,
        // the kind that was used last time
        run: () => editor.setTool(id, editor.tools.get(id)?.options),
    })));
}
