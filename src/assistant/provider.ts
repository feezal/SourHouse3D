// The way to a model, whoever offers it. The conversation knows nothing of any vendor: what a vendor needs to keep between two
// requests (signatures, thinking) stays inside the session.
import type {Schema} from './schema.ts';

export interface ToolSpec { name: string; description: string; input: Schema }
export type Content =
    | {kind: 'text'; text: string}
    | {kind: 'picture'; data: string}
    | {kind: 'pdf'; data: string; name: string};
export interface Call { id: string; name: string; input: unknown }
export interface Result { id: string; content: Content[]; failed: boolean }
/** in millions of tokens it would be small numbers: tokens as they are */
export interface Usage {
    in: number;
    out: number;
    read: number;
    write: number;
    /** so many of `write` were written for the long time, which costs more */
    long?: number;
    /** what it cost, in dollars, by the price list of that day; missing in what was kept before this was counted */
    usd?: number;
}

export interface Turn {
    calls: Call[];
    /** `cut`: it ran out of room in the middle; `full`: the conversation has become too long; `refused`: the model will not do it */
    stop: 'done' | 'tools' | 'cut' | 'full' | 'refused';
    usage: Usage;
}
/** What is heard while it is going on. */
export interface Hearing {
    text(delta: string): void;
    /** what it is about, between two tools */
    note(text: string): void;
    /** a tool is being asked for; `so far` grows with every piece */
    call(id: string, name: string, soFar: unknown): void;
    /** the line broke: what was heard in this turn is said again */
    again(): void;
}

/**
 * Where the way was blocked: `nonet`: this device has no network; `server`: the person's own server does not answer; `line`: a line that broke, and nobody
 * knows where; `offline`: the vendor cannot be reached. `busy` is the vendor's own trouble.
 */
export type Trouble = 'key' | 'credit' | 'rate' | 'busy' | 'offline' | 'nonet' | 'server' | 'line' | 'login' | 'large' | 'model' | 'other';
export class ProviderError extends Error {
    readonly why: Trouble;
    constructor(why: Trouble, message: string) {
        super(message);
        this.why = why;
    }
}

export interface Session {
    say(content: Content[]): void;
    answer(results: Result[]): void;
    /** One turn of the model on everything said so far. Throws ProviderError, or an AbortError. */
    turn(hear: Hearing, signal: AbortSignal): Promise<Turn>;
    /** how much has been said, and back to that point: for what the model would not answer */
    mark(): number;
    back(to: number): void;
    /** What it takes to go on after a reload, as plain data. `said` only grows at its end, and its entries never change. */
    dump(): Dump;
    /** How many turns the model has taken since the person spoke last. */
    rounds(): number;
    /** what so many tokens cost with the model of this session, in dollars */
    price(usage: Usage): number;
    /** A new beginning with the same model: with these words and tools, and nothing said yet. */
    anew(o: Opening): Session;
}
export interface Opening { system: string; tools: ToolSpec[] }
/** So long after the beginning of a request what was said before is still at hand on the other side (ms). After that all of it is paid for again. */
export const HOLDS = 3_600_000;
export interface Dump { head: unknown; said: readonly unknown[] }
export interface Provider {
    /** With a dump it goes on where that one was: with the same words, tools and model, whatever they are now. */
    open(o: Opening, dump?: Dump): Session;
}
