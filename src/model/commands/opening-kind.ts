// A door becomes a window and back: the place and the width stay, what the other kind does not have goes.
import {openingDefaults, openingSpecs, sashRangeOf} from '../../geom/openings.ts';
import type {HomeDoc, Id, Opening, OpeningType, Slide} from '../types.ts';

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
    if (!to.boards || to.bare) delete o.boards;
    else if (!was.boards || was.bare) o.boards = true;
    if (!to.shutter) delete o.shutter;
    if (type !== 'window-blocks') delete o.blocks;
    if (type !== 'door-sliding') delete o.slide;
    if (to.kind !== 'window' || type === 'window-blocks') delete o.panes;
    if (to.kind !== 'window') delete o.shaft;
}

/** Another build of a sliding door. What the new one does not have goes, and the number of leaves keeps within what it can have. */
export function setSlide(o: Opening, more: Slide): void {
    const {telescope, ...slide} = {...o.slide, ...more};
    // what is there from the start is not written down
    if (slide.run === 'rail') delete slide.run;
    if (slide.leaf === 'plain') delete slide.leaf;
    if (slide.leaf !== 'loft') delete o.panes;
    const behind = telescope && (slide.run === 'covered' || slide.run === 'pocket');
    if (behind || Object.keys(slide).length) o.slide = {...slide, ...(behind ? {telescope} : {})};
    else delete o.slide;
    const [lo, hi] = sashRangeOf(o);
    if (o.sashes !== undefined || lo > 1) o.sashes = Math.min(hi, Math.max(lo, Math.round(o.sashes ?? 1)));
}
