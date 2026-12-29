// A room: four walls around a clear rectangle. Next to a room that is there it shares the wall.
import {DEFAULTS, onLevel} from '../model/doc.ts';
import type {Recipe} from '../model/store.ts';
import {t} from '../i18n/index.ts';
import {addRectangle} from './commands.ts';
import {RectTool, planRect, type Rect} from './rect.ts';

export class RoomTool extends RectTool {
    readonly id = 'room';
    readonly builds = true;
    protected readonly step = 'tool.room.step';
    protected recipe(r: Rect): Recipe {
        const levelId = this.levelId;
        const thickness = onLevel(this.editor.store.doc.walls, levelId).length ? DEFAULTS.wallThickness : DEFAULTS.outerWallThickness;
        return d => void addRectangle(d, levelId, planRect(r), {thickness, line: 'inside'});
    }
    protected override note(): string {
        return t('hud.clear');
    }
}
