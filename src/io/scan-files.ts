// Heights out of a scan: the file is read here and stays here; what goes into the house is a picture of it from above and, when they are taken, its heights.
import type {Editor} from '../app/editor.ts';
import {closeScan, findGround, openScan, readPoints, scanOf} from '../app/scan.ts';
import {groundLevel} from '../geom/terrain.ts';
import {t} from '../i18n/index.ts';
import {addUnderlay, removeUnderlay, takeScan} from '../model/commands/index.ts';
import {lookAtGarden} from '../ui/garden-states.ts';
import {putAsset} from './assets.ts';
import {pickFile, whyNot} from './files.ts';
import {SCAN_FILES} from './scan.ts';

const HALF_GIGA = 512e6;

export async function layScan(editor: Editor, file: File): Promise<void> {
    if (editor.lock === 'all') return editor.refuse();
    const {store} = editor;
    if (file.size > HALF_GIGA) return editor.notify(t('scan.why.large'), 'error');
    editor.notify(t('scan.reading'));
    const {read, fault} = await readPoints(file.name, await file.arrayBuffer());
    if (!read) return editor.notify(t('io.open.failed', {file: file.name, why: t(`scan.why.${fault ?? 'failed'}`)}), 'error');
    const level = groundLevel(store.doc) ?? store.doc.levels.find(l => l.id === store.levelId), name = file.name.replace(/\.[^.]+$/, '');
    if (!level) return;
    const asset = await putAsset(read.picture, {name: `${name}.png`, kind: 'image', format: 'png'});
    // a scan shows what is there: with two states it belongs to today's
    if (store.doc.asIs) { lookAtGarden(editor, 'today'); editor.set({correct: true}); }
    let id = '';
    store.update(t('scan.step'), d => {
        // read again: it goes where it was put the last time
        const before = Object.values(d.underlays).find(u => u.levelId === level.id && u.name === name && Math.abs(u.width - read.w) < 0.01 && Math.abs(u.height - read.h) < 0.01), place = before && {x: before.x, y: before.y, rotation: before.rotation};
        if (before) removeUnderlay(d, before.id);
        id = addUnderlay(d, level.id, asset, {w: read.width, h: read.height, metres: read.w}, name).id;
        Object.assign(d.underlays[id]!, {width: read.w, height: read.h, rotation: 0}, place);
    });
    openScan(read, name, id);
    store.setLevel(level.id);
    store.select([{kind: 'underlay', id}]);
    if (editor.settings.layout === '3d') editor.set({layout: '2d'});
    editor.lookAt({to: 'selection'});
    editor.setTool('scan');
}

/** The heights that were found become heights of the ground, in one step. */
export function takeHeights(editor: Editor, keep: boolean): void {
    const {store} = editor, scan = scanOf(store.doc);
    if (!scan?.ground?.spots.length || scan.busy) return;
    const {ground, underlay} = scan;
    store.update(t('scan.take.step'), d => {
        takeScan(d, ground.spots);
        if (keep) d.underlays[underlay]!.hidden = true; else removeUnderlay(d, underlay);
    });
    closeScan();
    editor.setTool('select');
    editor.notify(t('scan.taken', {n: ground.spots.length}), 'success');
}
export function dropScan(editor: Editor): void {
    const scan = scanOf(editor.store.doc);
    closeScan();
    if (scan) editor.store.update(t('scan.drop'), d => removeUnderlay(d, scan.underlay));
    editor.setTool('select');
}

export function registerScanFiles(editor: Editor): void {
    editor.registerAction({
        id: 'scan.open', label: 'scan.open', words: 'scan.words', icon: 'land-scan', group: 'file', changes: true,
        run: async () => {
            const file = await pickFile(SCAN_FILES.map(x => `.${x}`).join(','));
            if (!file) return;
            try {
                await layScan(editor, file);
            } catch (e) {
                console.error(e);
                editor.notify(t('io.open.failed', {file: file.name, why: whyNot(e)}), 'error');
            }
        },
    });
    // laid another way by the panel, a measure or undo: the ground is looked for again
    editor.store.subscribe(e => { if (e === 'doc' && scanOf(editor.store.doc)) findGround(editor); });
}
