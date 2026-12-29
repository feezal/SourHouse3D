import {expect, test} from 'vitest';
import {STAGE, WIDTHS, fitWidths, within, type Side} from '../src/ui/widths.ts';

const fit = (o: Partial<Record<Side, number | undefined>>, room: number) => Object.fromEntries(fitWidths(new Map(Object.entries(o) as [Side, number | undefined][]), room));

test('with room each panel has its own width, the usual one until it is given another', () => {
    expect(fit({side: undefined, chat: 500, inspector: undefined}, 1800)).toEqual({side: 288, chat: 500, inspector: 288});
    expect(fit({side: 10, chat: 5000}, 3000)).toEqual({side: WIDTHS.side.min, chat: WIDTHS.chat.max});
    // a preference that was damaged
    expect(fit({side: NaN}, 1800)).toEqual({side: 288});
});
test('a smaller window takes from what is wide, and the drawing keeps its place', () => {
    const w = fit({side: 600, chat: 700, inspector: 256}, 1500);
    expect(w['inspector']).toBe(256);
    expect(w['side']).toBeLessThan(600);
    expect(w['side']! + w['chat']! + w['inspector']!).toBeLessThanOrEqual(1500 - STAGE);
    for (const room of [660, 800, 1000, 1200]) {
        const {side, chat} = fit({side: 600, chat: 700}, room);
        if (room >= STAGE + 400) expect(room - side! - chat!).toBeGreaterThanOrEqual(STAGE);
        expect(Math.min(side!, chat!)).toBeGreaterThanOrEqual(200);
    }
});
test('nobody gets a panel too small to use', () => expect(within('chat', 100)).toBe(WIDTHS.chat.min));
