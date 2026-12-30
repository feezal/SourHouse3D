// A button that wants to be held: for what a phone picked up from the table must not set off by itself.

/** so long it is held before it does what it says (ms) */
export const HOLD = 800;
/** a finger that wanders further has slipped (px) */
const SLIP = 12;

export interface Hold { down(e: PointerEvent): void; click(e: MouseEvent): void; cancel(): void }

/**
 * `tell` hears when the holding begins and ends. `done` comes after `HOLD`; `short` when it was let go before. A second finger or one that slips
 * ends it without a word. The keyboard and screen readers press it at once: their click has no pointer behind it.
 */
export function holding(o: {tell(on: boolean): void; done(): void; short(): void}): Hold {
    let end: (() => void) | null = null, touched = 0;
    const cancel = () => end?.();
    return {
        cancel,
        down(e) {
            touched = Date.now();
            cancel();
            if (!e.isPrimary || e.button !== 0) return;
            const {pointerId, clientX, clientY} = e, timer = setTimeout(() => { cancel(); o.done(); }, HOLD);
            const move = (m: PointerEvent) => { if (m.pointerId === pointerId && Math.hypot(m.clientX - clientX, m.clientY - clientY) > SLIP) cancel(); };
            const other = (m: PointerEvent) => { if (m.pointerId !== pointerId) cancel(); };
            const up = (m: PointerEvent) => {
                if (m.pointerId !== pointerId) return;
                cancel();
                o.short();
            };
            const all = [['pointermove', move], ['pointerdown', other], ['pointerup', up], ['pointercancel', cancel], ['blur', cancel]] as [string, EventListener][];
            for (const [name, f] of all) window.addEventListener(name, f, true);
            end = () => {
                end = null;
                clearTimeout(timer);
                for (const [name, f] of all) window.removeEventListener(name, f, true);
                o.tell(false);
            };
            o.tell(true);
        },
        click(e) {
            if (e.detail === 0 && Date.now() - touched > 1000) o.done();
        },
    };
}
