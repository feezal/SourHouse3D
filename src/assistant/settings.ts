// Key, model and thoroughness. They belong to this browser: not to the house, not to any file, not to an export.
// The key is empty here where a server keeps it (io/server.ts).
export const MODELS = [
    {id: 'claude-opus-5-6', name: 'Claude Opus 5.6', price: {in: 4, out: 20, read: 0.2, write: 5}},
    {id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6', price: {in: 2, out: 10, read: 0.1, write: 2.5}},
    {id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', price: {in: 0.1, out: 0.5, read: 0.01, write: 0.125}},
] as const;
export type ModelId = (typeof MODELS)[number]['id'];
export const EFFORTS = ['low', 'medium', 'high'] as const;
export type Effort = (typeof EFFORTS)[number];

export interface AssistantSettings { key: string; model: ModelId; effort: Effort; /** the person does not want the key on the server */ here: boolean }

const ENTRY = 'sh.assistant';
const DEFAULTS: AssistantSettings = {key: '', model: 'claude-opus-5-6', effort: 'medium', here: false};

export function readSettings(): AssistantSettings {
    try {
        const s = JSON.parse(localStorage.getItem(ENTRY) ?? '{}') as Partial<AssistantSettings>;
        return {
            key: typeof s.key === 'string' ? s.key : '',
            model: MODELS.find(m => m.id === s.model)?.id ?? DEFAULTS.model,
            effort: EFFORTS.find(e => e === s.effort) ?? DEFAULTS.effort,
            here: s.here === true,
        };
    } catch {
        return {...DEFAULTS};
    }
}
export function writeSettings(patch: Partial<AssistantSettings>): AssistantSettings {
    const s = {...readSettings(), ...patch};
    try {
        localStorage.setItem(ENTRY, JSON.stringify(s));
    } catch { /* private mode: it holds until the page is closed, and then it is asked for again */ }
    return s;
}
