// How the last page in this tab ended. A phone that is short of memory throws a page away and loads it anew by itself; if that happens again and again,
// it gives up on it. So after a page that ended soon after its start and without a goodbye, the next one begins with as little as possible.
const KEY = 'sh.start';
/** a page that was thrown away later than this was not thrown away by its start */
const SOON = 120_000;

export function lightStart(store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, now = Date.now()): boolean {
    try {
        const at = Number(store.getItem(KEY) ?? 'NaN');
        store.setItem(KEY, String(now));
        return now - at >= 0 && now - at < SOON;
    } catch {
        return false;
    }
}
function begun(): boolean {
    if (typeof window === 'undefined' || typeof sessionStorage === 'undefined') return false;
    const light = lightStart(sessionStorage);
    // left, reloaded, or kept for the way back: that is a goodbye
    addEventListener('pagehide', () => {
        try {
            sessionStorage.removeItem(KEY);
        } catch { /* then there was none before either */ }
    });
    addEventListener('pageshow', e => { if (e.persisted) lightStart(sessionStorage); });
    return light;
}
/** The page before this one ended soon after its start, and nobody had left it. That is all that is known. */
export const LIGHT = begun();
