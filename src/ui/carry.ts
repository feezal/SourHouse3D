// Something is taken with the mouse or a finger and carried: a panel, the storey bar. A press alone moves nothing.
/** how far the pointer goes before a press becomes carrying */
const THRESHOLD = 6;

export interface Carrying {
    /** far enough from where it was taken: from here on it is carried */
    start(e: PointerEvent): void;
    move(e: PointerEvent): void;
    /** the hand has let go, or it was given up (Esc, another window): `carried` is false for a mere press */
    end(placed: boolean, carried: boolean): void;
}
/** Listens from a press on until the hand lets go. Returns what gives it up. */
export function carry(down: PointerEvent, on: Carrying): () => void {
    let carried = false;
    let over = false;
    const stop = (placed: boolean): void => {
        if (over) return;
        over = true;
        window.removeEventListener('pointermove', move, true);
        window.removeEventListener('pointerup', up, true);
        window.removeEventListener('pointercancel', up, true);
        window.removeEventListener('keydown', key, true);
        window.removeEventListener('blur', away);
        const was = carried;
        carried = false;
        on.end(placed && was, was);
    };
    const move = (e: PointerEvent): void => {
        if (e.pointerId !== down.pointerId) return;
        if (!carried) {
            if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < THRESHOLD) return;
            carried = true;
            getSelection()?.removeAllRanges();
            on.start(e);
        }
        on.move(e);
    };
    const up = (e: PointerEvent): void => {
        if (e.pointerId === down.pointerId) stop(e.type === 'pointerup');
    };
    const key = (e: KeyboardEvent): void => {
        if (e.key !== 'Escape' || !carried) return;
        e.preventDefault();
        e.stopPropagation();
        stop(false);
    };
    const away = (): void => stop(false);
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', away);
    return away;
}
