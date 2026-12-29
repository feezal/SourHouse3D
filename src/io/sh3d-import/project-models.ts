// Keeps the catalogue in step with the open project: its imported models are types there as long as it is open.
import type {Editor} from '../../app/editor.ts';
import {itemType, registerItemType, unregisterItemType} from '../../catalog/index.ts';
import {isInstalled, onWanted} from '../../catalog/installed.ts';
import {typeOf} from '../../packages/type.ts';
import type {Asset, Id} from '../../model/types.ts';
import {getAsset, onAssets} from '../assets.ts';
import {Reader} from './client.ts';
import type {NewAsset} from './import.ts';
import {itemTypeOf, typeId} from './item-type.ts';

export class ProjectModels {
    readonly #editor: Editor;
    #assets: Record<Id, Asset> | null = null;
    /** registered: with its model, or as an empty place while that is read */
    readonly #known = new Map<Id, 'ready' | 'reading' | 'missing'>();
    #changed = false;

    constructor(editor: Editor) {
        this.#editor = editor;
        editor.store.subscribe(e => {
            if (e === 'doc') this.#sync();
        });
        onAssets(id => {
            if (this.#known.get(id) !== 'missing') return;
            this.#known.delete(id);
            this.#assets = null;
            this.#sync();
        });
        onWanted(a => {
            if (!this.#known.has(a.id) || this.#known.get(a.id) === 'missing') void this.#read([a]);
        });
        this.#sync();
    }

    /** Models that were just read: they need not be read again when the document names them. */
    add(list: readonly NewAsset[]): void {
        for (const a of list) {
            if (!a.model) continue;
            registerItemType(a.pack ? typeOf({asset: a.asset, pack: a.pack, model: a.pack.models[0]!}, a.model) : itemTypeOf(a.asset, a.model, a.meta ?? {}));
            this.#known.set(a.asset.id, 'ready');
        }
    }

    #sync(): void {
        const {assets} = this.#editor.store.doc;
        if (assets === this.#assets) return;
        this.#assets = assets;
        // undo may bring a model back: what is registered stays until another project is opened
        const used = Object.values(assets).filter(a => a.kind === 'model');
        // an installed one is there already, if only as an empty place
        const fresh = used.filter(a => !this.#known.has(a.id) && (itemType(typeId(a.id))?.pending ?? true));
        if (this.#project !== this.#editor.store.doc.id) {
            this.#project = this.#editor.store.doc.id;
            for (const id of this.#known.keys()) if (!assets[id] && !isInstalled(id)) {
                unregisterItemType(typeId(id));
                this.#known.delete(id);
            }
        }
        if (fresh.length > 0) void this.#read(fresh);
    }
    #project: Id = '';

    async #read(list: Asset[]): Promise<void> {
        for (const a of list) {
            this.#known.set(a.id, 'reading');
            if (!itemType(typeId(a.id))) registerItemType(itemTypeOf(a, null, {}));
        }
        this.#redraw();
        const queue = [...list], readers = Array.from({length: Math.min(4, list.length, Math.max(1, (navigator.hardwareConcurrency || 4) >> 1))}, () => new Reader());
        await Promise.all(readers.map(async reader => {
            for (let a = queue.shift(); a; a = queue.shift()) {
                const {id, format} = a;
                try {
                    const bytes = await getAsset(id);
                    if (!bytes) throw new Error('its bytes are not here');
                    const {data, meta, pack} = await reader.ask<'asset'>({what: 'asset', bytes, asset: id, format});
                    // another project may have been opened meanwhile
                    if (this.#known.get(id) !== 'reading') continue;
                    registerItemType(pack ? typeOf({asset: a, pack, model: pack.models[0]!}, data) : itemTypeOf(a, data, meta));
                    this.#known.set(id, 'ready');
                    this.#redraw();
                } catch (e) {
                    console.error(`model ${id}`, e);
                    if (this.#known.has(id)) this.#known.set(id, 'missing');
                }
            }
            reader.stop();
        }));
    }
    /** Many models arrive one after the other; the house is built again a few times, not a hundred. */
    #redraw(): void {
        if (this.#changed) return;
        this.#changed = true;
        setTimeout(() => {
            this.#changed = false;
            this.#editor.rebuild();
        }, 120);
    }
}
