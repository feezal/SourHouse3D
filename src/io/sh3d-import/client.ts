// The workers that read foreign files.
import {ImportError} from './fault.ts';
import type {Answer, Job, Results} from './worker.ts';

type Ask = Job extends infer J ? (J extends Job ? Omit<J, 'id'> : never) : never;
export type Progress = (p: {phase: 'read' | 'walls' | 'models'; done: number; total: number}) => void;
interface Waiting { resolve(r: unknown): void; reject(e: Error): void; progress?: Progress | undefined }

export class Reader {
    readonly #worker = new Worker(new URL('./worker.ts', import.meta.url), {type: 'module'});
    readonly #waiting = new Map<number, Waiting>();
    #next = 1;

    constructor() {
        this.#worker.onmessage = ({data}: MessageEvent<Answer>) => {
            const w = this.#waiting.get(data.id);
            if (!w) return;
            if ('progress' in data) return w.progress?.(data.progress);
            this.#waiting.delete(data.id);
            if ('result' in data) w.resolve(data.result);
            else w.reject(data.fault ? new ImportError(data.fault, data.error) : new Error(data.error));
        };
        this.#worker.onerror = e => {
            for (const w of this.#waiting.values()) w.reject(new Error(e.message || 'worker'));
            this.#waiting.clear();
        };
    }
    /** `give`: the bytes are not needed here any more. */
    ask<K extends Job['what']>(job: Extract<Ask, {what: K}>, progress?: Progress, give = false): Promise<Results[K]> {
        const id = this.#next++;
        return new Promise((resolve, reject) => {
            this.#waiting.set(id, {resolve: resolve as (r: unknown) => void, reject, progress});
            this.#worker.postMessage({...job, id}, give ? [(job as {bytes: Uint8Array}).bytes.buffer as ArrayBuffer] : []);
        });
    }
    stop(): void {
        this.#worker.terminate();
        for (const w of this.#waiting.values()) w.reject(new DOMException('stopped', 'AbortError'));
        this.#waiting.clear();
    }
}
