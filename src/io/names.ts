// Two houses may have the same name: two devices each had a "Home" before they met. The name belongs to the person and is never changed
// for them; what tells the houses apart is worked out here and shown beside it, wherever a house is named.
import type {Id} from '../model/types.ts';

export interface Named {
    id: Id;
    name: string;
    /** what sort of device it was begun on, '' = nobody knows */
    from: string;
    /** whose it is, '' = nobody knows */
    owner: string;
    created: number;
}
export const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The houses that share their name with another one, by name. */
export function namesakes<T extends {name: string}>(houses: readonly T[]): T[][] {
    const by = new Map<string, T[]>();
    for (const h of houses) {
        const key = h.name.trim().toLowerCase();
        by.set(key, [...(by.get(key) ?? []), h]);
    }
    return [...by.values()].filter(g => g.length > 1);
}

/** What to show beside the name of each house that is not the only one of its name: the first of these that tells all of them apart. */
export function tellApart(houses: readonly Named[], when: (time: number) => string): Map<Id, string> {
    const tags = new Map<Id, string>();
    for (const group of namesakes(houses)) {
        const old = group.toSorted((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1));
        const ways: ((h: Named) => string)[] = [
            h => h.from, h => h.owner, h => (h.from && h.owner ? `${h.owner}, ${h.from}` : ''),
            h => [h.from, when(h.created)].filter(Boolean).join(', '), h => `${when(h.created)}, ${old.indexOf(h) + 1}`,
        ];
        const way = ways.find(w => {
            const all = group.map(w);
            return all.every(Boolean) && new Set(all).size === all.length;
        })!;
        for (const h of group) tags.set(h.id, way(h));
    }
    return tags;
}
