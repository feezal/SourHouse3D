// The other houses as the assistant may see them: the same ones as the list of houses shows, and only to read (assistant/others.ts).
import {fmtWhen} from '../i18n/index.ts';
import type {Card, Library} from '../assistant/others.ts';
import {tellApart} from './names.ts';
import type {Session} from './session.ts';
import type {Sync} from './sync.ts';
import {HomeError} from './validate.ts';

export const library = (session: Session, sync: Sync): Library => ({
    async list() {
        const {houses, state} = await sync.survey(), tags = tellApart(houses, fmtWhen);
        return {state, cards: houses.map(({id, name, saved, created, by, kind, from, owner, here}): Card => ({id, name, saved, created, by, kind, from, owner, here, tag: tags.get(id) ?? '', open: id === session.projectId}))};
    },
    async read(id) {
        try {
            return await sync.peek(id) ?? 'gone';
        } catch (e) {
            if (!(e instanceof HomeError)) throw e;
            return e.fault === 'newer' ? 'newer' : 'broken';
        }
    },
    bring: ids => sync.bring(ids),
});
