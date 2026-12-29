// A door becomes a window and back: the place and the width stay, what the other kind does not have goes.
import {openingDefaults, openingSpecs} from '../../geom/openings.ts';
import type {HomeDoc, Id, OpeningType} from '../types.ts';

export function setOpeningType(d: HomeDoc, id: Id, type: OpeningType): void {
    const o = d.openings[id];
    if (!o || o.type === type) return;
    const was = openingSpecs[o.type], to = openingSpecs[type], usual = openingDefaults(type);
    // one walks through it: down to the floor and as high as a door. A window that was a door gets its sill
    if (to.sill === 0 ? o.sill > 0 || o.height < 1.8 : was.sill === 0) {
        o.sill = usual.sill;
        o.height = type === 'window-round' ? o.width : usual.height;
    }
    o.type = type;
    o.kind = to.kind;
    if (o.sashes !== undefined || to.sashes !== was.sashes) o.sashes = Math.min(to.sashRange[1], Math.max(to.sashRange[0], o.sashes ?? to.sashes));
    if (!to.sashes) {
        delete o.sashes;
        delete o.open;
    }
    if (!to.boards) delete o.boards;
    else if (!was.boards) o.boards = true;
    if (!to.shutter) delete o.shutter;
    if (to.kind !== 'window') {
        delete o.panes;
        delete o.shaft;
    }
}
