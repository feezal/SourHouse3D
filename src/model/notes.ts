// Short notes that stay with the house: measures somebody gave, decisions, what a photo showed, what is still open. The person writes them, and the assistant.
import type {HomeDoc, Id, Note} from './types.ts';

/** so many, so long (characters): they go along with every conversation */
export const NOTES = {most: 40, longest: 240};

export const tidy = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, NOTES.longest);
/** Writes a new note (without `id`), another text into one, or takes one away (an empty text). Gives back its id; null: there is no room, or no such note. */
export function setNote(d: HomeDoc, text: string, id?: Id): Id | null {
    const all = d.notes ?? [], said = tidy(text), at = id === undefined ? -1 : all.findIndex(n => n.id === id);
    if (id !== undefined ? at < 0 : !said || all.length >= NOTES.most) return null;
    const name = id ?? `n${1 + Math.max(0, ...all.map(n => Number(n.id.slice(1)) || 0))}`;
    if (id === undefined) d.notes = [...all, {id: name, text: said}];
    else if (said) all[at]!.text = said;
    else d.notes = all.filter(n => n.id !== id);
    // a house without notes looks like one from before there were any
    if (!d.notes?.length) delete d.notes;
    return name;
}
/** What of a file can be notes. */
export function readNotes(raw: unknown): Note[] {
    const seen = new Set<string>();
    return (Array.isArray(raw) ? raw : []).flatMap((n: unknown): Note[] => {
        const {id, text} = (n ?? {}) as Partial<Note>;
        if (typeof id !== 'string' || typeof text !== 'string' || !/^n\d{1,6}$/.test(id) || seen.has(id) || !tidy(text)) return [];
        seen.add(id);
        return [{id, text: tidy(text)}];
    }).slice(0, NOTES.most);
}
