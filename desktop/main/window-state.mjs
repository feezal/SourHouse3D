// Where the window was. One that would open outside of every screen, because a monitor is gone, comes back in the middle.
/** so much of it has to be on a screen that one can take hold of it */
const VISIBLE = 60;
const whole = x => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x) : null);

/** @param areas the work areas of the screens */
export function placed(kept, areas, least = {width: 720, height: 480}) {
    const k = kept && typeof kept === 'object' ? kept : {}, [x, y, w, h] = ['x', 'y', 'width', 'height'].map(n => whole(k[n]));
    const first = areas[0] ?? {x: 0, y: 0, width: 1440, height: 900};
    const width = w === null ? Math.min(1440, first.width) : Math.max(least.width, w), height = h === null ? Math.min(940, first.height) : Math.max(least.height, h);
    const seen = x !== null && y !== null && areas.some(a => x + width > a.x + VISIBLE && x < a.x + a.width - VISIBLE && y >= a.y - 1 && y < a.y + a.height - VISIBLE);
    return {bounds: {width, height, ...(seen ? {x, y} : {})}, maximized: k.maximized === true, full: k.full === true};
}
