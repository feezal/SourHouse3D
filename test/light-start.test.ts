import {expect, it} from 'vitest';
import {lightStart} from '../src/ui/light-start.ts';

it('begins with little only after a page that ended soon after its start without a goodbye', () => {
    const all = new Map<string, string>();
    const store = {getItem: (k: string) => all.get(k) ?? null, setItem: (k: string, v: string) => void all.set(k, v), removeItem: (k: string) => void all.delete(k)};
    expect(lightStart(store, 1_000_000)).toBe(false);
    expect(lightStart(store, 1_020_000)).toBe(true);
    // and again, as long as it goes on like that
    expect(lightStart(store, 1_030_000)).toBe(true);
    expect(lightStart(store, 1_400_000)).toBe(false);
    all.clear();
    expect(lightStart(store, 1_410_000)).toBe(false);
    expect(lightStart({...store, setItem: () => { throw new Error('full'); }}, 1_411_000)).toBe(false);
});
