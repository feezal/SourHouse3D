import type {Page} from '@playwright/test';

/**
 * The 3D view has done what it was told: at least `least` ms are over, and its camera stood still for a while and for several pictures. A flight begins with
 * the next picture and goes on for some more; a busy machine makes few of them in a second, so a time alone ends in the middle of it.
 */
export const stands = (page: Page, least = 250): Promise<void> => page.locator('sh-view3d').evaluate(async (v: HTMLElementTagNameMap['sh-view3d'], least) => {
    const from = performance.now(), look = (): string => JSON.stringify([v.rig.position.toArray(), v.rig.yaw, v.rig.pitch, v.clientWidth, v.clientHeight]);
    for (let last = '', since = from, still = 0; still < 8 || performance.now() - since < 200 || performance.now() - from < least;) {
        if (performance.now() - from > 25_000) throw new Error('the camera never stands still');
        await new Promise(requestAnimationFrame);
        const now = look();
        if (now === last) still++;
        else [last, since, still] = [now, performance.now(), 0];
    }
}, least);
