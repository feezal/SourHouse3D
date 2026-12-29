// Import of Sweet Home 3D homes and of furniture (.sh3f, OBJ, GLB): the actions, the dropped files, the progress and the report.
import type {Editor} from '../../app/editor.ts';
import {language, t} from '../../i18n/index.ts';
import type {HomeDoc} from '../../model/types.ts';
import {besideStair, isModelStair, modelStairs, modelsBack, stairsFromModels, type Converted} from '../../model/commands/index.ts';
import {placeItem} from '../../ui/start.ts';
import {stairsAnswered, toldText} from '../../ui/stair-models.ts';
import {LIMITS} from '../../packages/format.ts';
import {pickFile, putAsset, registerFileType, session} from '../index.ts';
import {Reader} from './client.ts';
import {ImportError} from './fault.ts';
import type {NewAsset} from './import.ts';
import {summary, type ImportPanel, type StairsMade} from './panel.ts';
import {typeId} from './item-type.ts';
import {ProjectModels} from './project-models.ts';
import './panel.ts';
import './strings.ts';

const MODELS = ['sh3f', 'obj', 'zip', 'glb'];

/** The storey to look at first: the ground floor by its name, else the one with most in it. */
function firstLevel(doc: HomeDoc): string {
    const seen = doc.levels.filter(l => !l.hidden), ground = seen.find(l => /erdgeschoss|^eg$|ground ?floor|rez.de/i.test(l.name));
    const much = (id: string) => [doc.items, doc.rooms, doc.walls].reduce((s, r) => s + Object.values(r).filter(e => e.levelId === id).length, 0);
    return (ground ?? seen.toSorted((a, b) => much(b.id) - much(a.id))[0] ?? doc.levels[0]!).id;
}

export function registerImport(editor: Editor): void {
    const models = new ProjectModels(editor);
    let panel: ImportPanel | null = null, running: Reader | null = null;
    const show = (): ImportPanel => {
        if (!panel) {
            panel = document.createElement('sh-import-panel') as ImportPanel;
            panel.editor = editor;
            document.body.append(panel);
        }
        return panel;
    };

    /** Runs one import with its card; a new one takes the place of one still running. */
    const run = async (file: File, work: (reader: Reader, bytes: Uint8Array, share: (s: number) => void) => Promise<void>): Promise<void> => {
        running?.stop();
        const reader = (running = new Reader()), p = show();
        let off = false;
        p.start(file.name, () => {
            off = true;
            reader.stop();
        });
        try {
            await work(reader, new Uint8Array(await file.arrayBuffer()), s => {
                // the models are being stored and the worker has nothing to do any more
                if (off) throw new DOMException('stopped', 'AbortError');
                p.share = s;
            });
        } catch (e) {
            if (e instanceof DOMException && e.name === 'AbortError') return;
            console.error(e);
            const why = e instanceof ImportError ? t(`import.why.${e.fault}`) : e instanceof Error ? e.message : String(e);
            editor.notify(t('import.failed', {file: file.name, why}), 'error');
        } finally {
            reader.stop();
            if (running === reader) {
                running = null;
                p.stop();
            }
        }
    };
    const store = async (list: readonly NewAsset[], share: (s: number) => void): Promise<void> => {
        for (const [i, a] of list.entries()) {
            const {id: _, ...about} = a.asset;
            await putAsset(a.bytes, about);
            share(0.85 + (0.15 * (i + 1)) / list.length);
        }
    };

    const home = (file: File) => run(file, async (reader, bytes, share) => {
        const {doc, assets, report} = await reader.ask<'home'>({
            what: 'home', bytes, options: {fileName: file.name, names: {home: t('io.home'), ground: t('level.ground'), upper: t('import.level'), room: t('import.room')}},
        }, p => share(p.phase === 'read' ? 0.05 : p.phase === 'walls' ? 0.1 : 0.1 + (0.75 * p.done) / (p.total || 1)), true);
        await store(assets, share);
        models.add(assets);
        if (!(await session()!.openNew(doc))) return;
        editor.store.setLevel(firstLevel(doc));
        editor.lookAt({to: 'fit'});
        const stairs = convert();
        const said = t('import.done', {name: doc.name, what: summary(report)}), n = stairs?.done.length ?? 0;
        editor.notify(n ? `${said}. ${t(n === 1 ? 'import.stairs.one' : 'import.stairs.many', {n})}` : said, 'success', {label: t('import.more'), run: () => show().show(report, stairs)});
    });
    /** Stairs are furniture there. What is recognised with confidence becomes a stair of ours: a step of its own, so that undo has them as they came. */
    const convert = (): StairsMade | null => {
        const {store} = editor, sure = modelStairs(store.doc), all = Object.values(store.doc.items).filter(i => isModelStair(i) && !besideStair(store.doc, i)).length, {id} = store.doc;
        if (!all) return null;
        // the report says it, and the way back is there: nobody has to be asked once more
        stairsAnswered(id);
        let done: Converted[] = [];
        if (sure.length) store.update(t('stair.convertAll'), d => void (done = stairsFromModels(d, sure.map(m => ({item: m.item})))));
        return {
            done: done.map(c => ({name: c.from.name ?? '', told: c.told.map(toldText)})), left: all - done.length,
            back: () => {
                // another house may be open by now
                if (store.doc.id === id && done.some(c => store.doc.stairs[c.to.id])) store.update(t('import.stairs.back'), d => modelsBack(d, done));
            },
        };
    };
    const furniture = (file: File) => run(file, async (reader, bytes, share) => {
        let assets: NewAsset[], missing = 0;
        if (/\.sh3f$/i.test(file.name)) ({assets, missing} = await reader.ask<'library'>({what: 'library', bytes, language: language()}, p => share((0.85 * p.done) / (p.total || 1)), true));
        else assets = [await reader.ask<'model'>({what: 'model', bytes, name: file.name}, undefined, true)];
        if (assets.length === 0) throw new ImportError('model');
        await store(assets, share);
        models.add(assets);
        editor.store.update(t('file.import.model').replace(/ …$/, ''), d => {
            for (const {asset} of assets) d.assets[asset.id] = asset;
        });
        // one piece is wanted now; many are for later
        if (assets.length === 1) placeItem(editor, typeId(assets[0]!.asset.id));
        const heavy = assets.find(a => (a.model?.triangles ?? 0) > LIMITS.triangles.glb);
        if (heavy) return editor.notify(`${t('import.models.one', {name: heavy.asset.name})}. ${t('models.heavy', {n: Math.round(heavy.model!.triangles).toLocaleString(language())})}`, 'error');
        const text = assets.length === 1 ? t('import.models.one', {name: assets[0]!.asset.name}) : t('import.models.many', {n: assets.length});
        editor.notify(missing ? `${text}. ${t('import.models.missing', {n: missing})}` : text, 'success');
    });

    registerFileType({ext: ['sh3d'], open: async (_, files) => {
        if (files[0]) await home(files[0]);
    }});
    registerFileType({ext: MODELS, open: async (_, files) => {
        for (const f of files) await furniture(f);
    }});
    editor.registerAction(
        {id: 'file.import.sh3d', label: 'file.import.sh3d', icon: 'folder', group: 'file', run: async () => {
            const f = await pickFile('.sh3d');
            if (f) await home(f);
        }},
        {id: 'file.import.model', label: 'file.import.model', icon: 'item', group: 'file', run: async () => {
            const f = await pickFile(MODELS.map(x => `.${x}`).join(','));
            if (f) await furniture(f);
        }},
    );
}
