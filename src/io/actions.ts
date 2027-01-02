// What the file menu can do.
import {hasOwnPictures} from '../catalog/hang.ts';
import {loadShapes} from '../catalog/index.ts';
import {hiddenLines} from '../catalog/tech.ts';
import type {Action, Editor} from '../app/editor.ts';
import {t} from '../i18n/index.ts';
import {download, fileName, whyNot, type Files} from './files.ts';
import {ownSource, plainSource} from './pictures.ts';
import {pngOf} from './plan-picture.ts';
import type {Session} from './session.ts';
import type {Sync} from './sync.ts';
import {planSvg} from '../plan2d/export.ts';
import {hasMaterial, materialCsv} from './material.ts';
import {hasQuantities, quantitiesCsv} from './quantities.ts';
import {earthOf} from '../app/earth.ts';
import {compareStates} from '../geom/compare.ts';
import {groundLevel} from '../geom/outside.ts';
import {asIsOf, planOf} from '../model/commands/as-is.ts';

export function fileActions(editor: Editor, session: Session, files: Files, sync: Sync): Action[] {
    const {store} = editor;
    const drawn = (): boolean => {
        const d = store.doc;
        return [d.walls, d.items, d.roofs, d.stairs, d.zones, d.barriers, d.lines, d.rooms].some(r => Object.keys(r).length > 0);
    };
    const act = (id: string, icon: string, run: Action['run'], more: Partial<Action> = {}): Action => ({id, label: id, icon, group: 'file', run, ...more});
    /** An export: made after the "running" note is on the screen, saved as a download. `slow`: one in 3D. */
    const save = (id: string, icon: string, extension: string | (() => string), type: string, make: () => Promise<BlobPart>, slow = false): Action =>
        act(id, icon, async () => {
            const name = fileName(store.doc, typeof extension === 'string' ? extension : extension());
            try {
                if (slow) {
                    editor.notify(t('io.exporting'));
                    await new Promise(go => setTimeout(go, 60));
                }
                download(name, new Blob([await make()], {type}));
                // whoever started it from the search has not seen the switch
                editor.notify(t(slow && editor.settings.exportPictures && hasOwnPictures(store.doc) ? 'io.exported.pictures' : 'io.exported', {name}), 'success');
            } catch (e) {
                console.error(e);
                editor.notify(t('io.export.failed', {why: whyNot(e)}), 'error');
            }
        }, {enabled: drawn});
    const plan = () => planSvg(store.doc, store.levelId, {floors: editor.settings.showFloors, furniture: editor.settings.showFurniture, plantNames: editor.settings.showPlantNames, hiddenTech: editor.settings.hiddenTech, hiddenLines: hiddenLines(editor.settings), dimensions: editor.settings.showDimensions, garden: editor.settings.exportGarden, terrain: editor.terrainShown});

    const own = () => ({own: editor.settings.exportPictures ? ownSource : plainSource});
    // a car that nobody has looked at yet is a block until its shape is fetched
    const shapes = async (): Promise<void> => {
        if (await loadShapes(Object.values(store.doc.items).map(i => i.type))) editor.rebuild();
    };
    const whole = async () => {
        await shapes();
        return editor.model;
    };

    return [
        act('file.new', 'plus', async () => void (await session.create())),
        act('file.projects', 'house', async () => {
            await import('./projects-dialog.ts');
            if (document.querySelector('sh-projects')) return;
            document.body.append(Object.assign(document.createElement('sh-projects'), {editor, session, sync}));
        }, {shortcut: 'Ctrl+Shift+O'}),
        act('file.demo', 'house', async () => void (await session.demo())),
        act('file.open', 'folder', () => files.pick(), {shortcut: 'Ctrl+O'}),
        act('file.duplicate', 'copy', async () => void (await session.duplicate()), {enabled: drawn}),
        // where a finger points there is a share sheet; elsewhere saving is the usual way
        ...(typeof matchMedia === 'function' && matchMedia('(max-width: 720px) and (pointer: coarse)').matches ? [act('file.share', 'share', () => files.share(), {enabled: drawn})] : []),
        act('file.save', 'download', () => files.save(), {shortcut: 'Ctrl+S'}),
        act('file.saveAs', 'download', () => files.save(true), {shortcut: 'Ctrl+Shift+S'}),
        // the exporters are only loaded when somebody exports
        save('file.export.feezal', 'house', '-feezal.glb', 'model/gltf-binary', async () => (await (await import('./feezal.ts')).feezalGlb(store.doc, await whole(), own())).glb, true),
        save('file.export.glb', 'cube', '.glb', 'model/gltf-binary', async () =>
            (await (await import('./model-glb.ts')).modelGlb(store.doc, await whole(), (await import('./browser-image.ts')).jpegImage, own().own)).glb, true),
        save('file.export.sh3d', 'file', '.sh3d', 'application/zip', async () =>
            (await import('./sh3d-export.ts')).sh3dFile(store.doc, await whole(), (await import('./browser-image.ts')).jpegImage, own().own), true),
        save('file.export.svg', 'plan', '.svg', 'image/svg+xml', async () => (await shapes(), plan())),
        // 1 : 100 at 300 dpi
        save('file.export.png', 'plan', '.png', 'image/png', async () => (await shapes(), pngOf(plan(), undefined, 300 / 25.4))),
        {...save('file.export.quantities', 'list', () => ` ${t('quantities.file')}.csv`, 'text/csv;charset=utf-8', async () => quantitiesCsv(store.doc, await earthOf(store.doc))), words: 'file.export.quantities.words', enabled: () => hasQuantities(store.doc)},
        act('file.print.quantities', 'list', async () => {
            const {quantitiesPage, printPage} = await import('./print.ts'), {doc} = store, ground = groundLevel(doc), earth = await earthOf(doc), plan = planOf(doc), today = asIsOf(doc), states = compareStates(doc);
            // it is made to fit the page, so it has no scale to be read from: no title block
            await printPage(quantitiesPage(doc, ground ? planSvg(plan, ground.id, {furniture: true, plantNames: true, floors: true, margin: 6, garden: true, ...(today && states ? {compare: {today, states, earth}} : {})}) : '', new Date(), earth));
        }, {words: 'file.print.quantities.words', enabled: () => hasQuantities(store.doc)}),
        {...save('file.export.material', 'pipes', () => ` ${t('material.file')}.csv`, 'text/csv;charset=utf-8', async () => materialCsv(store.doc)), words: 'file.export.material.words', enabled: () => hasMaterial(store.doc)},
    ];
}
