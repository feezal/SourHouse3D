// The short names of all houses (names.ts), in a database of this application of their own: a house and its file know nothing of them.
import type {DBSchema} from 'idb';
import {connection} from '../io/connection.ts';
import type {Page, Store} from './names.ts';

interface Names extends DBSchema { names: {key: string; value: Page} }

export function kept(): Store {
    const db = connection<Names>('sourhouse-mcp', 1, d => void d.createObjectStore('names', {keyPath: 'id'}));
    return {
        all: () => db.sure(d => d.getAll('names')),
        put: async page => void await db.sure(d => d.put('names', page)),
    };
}
