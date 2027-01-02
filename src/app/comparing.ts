// What the plan shows of today's garden next to the planned one, if it is asked to.
import {compareStates, type Compared} from '../geom/compare.ts';
import type {EarthResult} from '../geom/earthwork.ts';
import {asIsOf} from '../model/commands/as-is.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import type {Editor} from './editor.ts';

export function comparing(editor: Editor): {today: HomeDoc; states: ReadonlyMap<Id, Compared>; earth: EarthResult | null} | null {
    const {doc} = editor.store, today = editor.settings.compare && !doc.asIs?.shows ? asIsOf(doc) : null, states = today && compareStates(doc);
    return today && states ? {today, states, earth: editor.earth} : null;
}
