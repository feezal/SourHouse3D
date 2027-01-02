// Branches beside a way that runs already. The shortest ways from what gives to what takes leave out every second branch that comes together
// with another one again: two radiators on one return, two hoses side by side, a ring. Here a graph gets, one after the other, every piece that
// begins on it and ends on it at another place; what ends nowhere, or only where it began, stands still. Pure, knows nothing of pipes.

/** One step: over a stretch of a line (`key` says which, the same both ways), or into and out of a thing. */
export interface Move<S> { to: string; key: string; length: number; /** a pump drives it from here on */ pumps?: boolean; step?: S }
export interface Place { /** metres since the giver */ length: number; /** driven by a pump already when it gets here, whatever way it came */ pumped: boolean }

export class Running<S> {
    readonly places = new Map<string, Place>();
    readonly #next = new Map<string, Set<string>>();
    readonly #used = new Set<string>();

    add(from: string, to: string, key: string, at: Place): void {
        const known = this.places.get(to);
        if (!known) this.places.set(to, {...at});
        else {
            known.length = Math.min(known.length, at.length);
            known.pumped &&= at.pumped;
        }
        if (!this.#next.has(from)) this.#next.set(from, new Set());
        this.#next.get(from)!.add(to);
        this.#used.add(key);
    }
    /** Does something run from here to there? */
    leads(from: string, to: string): boolean {
        const seen = new Set([from]), open = [from];
        for (let v = open.pop(); v !== undefined; v = open.pop()) {
            if (v === to) return true;
            for (const n of this.#next.get(v) ?? []) if (!seen.has(n)) { seen.add(n); open.push(n); }
        }
        return false;
    }

    /** The shortest piece that leaves the running ones here and comes back to them somewhere else, further on or where nobody was before. */
    #piece(from: string, moves: (v: string) => readonly Move<S>[]): {move: Move<S>; from: string; at: Place}[] | null {
        interface Reached { v: string; length: number; pumped: boolean; by?: Move<S>; before?: Reached }
        const start = this.places.get(from)!, open: Reached[] = [{v: from, ...start}], best = new Set<string>();
        const met = (r: Reached | undefined, v: string): boolean => { for (; r; r = r.before) if (r.v === v) return true; return false; };
        while (open.length) {
            const r = open.pop()!, key = `${r.v}${r.pumped ? '+' : ''}`;
            if (best.has(key)) continue;
            best.add(key);
            for (const m of moves(r.v)) {
                if (this.#used.has(m.key) || m.to === from || met(r, m.to)) continue;
                const on: Reached = {v: m.to, length: r.length + m.length, pumped: r.pumped || !!m.pumps, by: m, before: r}, there = this.places.get(m.to);
                if (!there) {
                    // the nearest one last
                    let a = 0, b = open.length;
                    while (a < b) { const mid = (a + b) >> 1; if (open[mid]!.length > on.length) a = mid + 1; else b = mid; }
                    open.splice(a, 0, on);
                    continue;
                }
                // a pump beside it does not drive what goes past it, and nothing runs in a circle
                if ((there.pumped && !on.pumped) || this.leads(m.to, from)) continue;
                const out: {move: Move<S>; from: string; at: Place}[] = [];
                for (let q: Reached = on; q.before; q = q.before) out.unshift({move: q.by!, from: q.before.v, at: {length: q.length, pumped: q.pumped}});
                return out;
            }
        }
        return null;
    }
    /** All that runs beside what runs already; the nearest to the giver first, so that in a ring it is led away from there. */
    complete(from: (v: string) => readonly Move<S>[]): Move<S>[] {
        const out: Move<S>[] = [], known = new Map<string, readonly Move<S>[]>();
        const moves = (v: string): readonly Move<S>[] => {
            const k = known.get(v)?.filter(m => !this.#used.has(m.key)) ?? from(v);
            known.set(v, k);
            return k;
        };
        for (let again = true; again;) {
            again = false;
            for (const [v] of [...this.places].sort((a, b) => a[1].length - b[1].length)) {
                for (let p = this.#piece(v, moves); p; p = this.#piece(v, moves)) {
                    for (const {move, from, at} of p) {
                        this.add(from, move.to, move.key, at);
                        out.push(move);
                    }
                    again = true;
                }
            }
        }
        return out;
    }
}
