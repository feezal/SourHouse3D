// Puts the parts together before the shell is shown: reconcilers, tools, actions, the stored project.
import {stayInWater} from '../catalog/at-water.ts';
import {followRoofs, standInRoofs} from '../catalog/on-roofs.ts';
import {onBikes} from '../catalog/sets/two-wheelers.ts';
import {onCars} from '../catalog/sets/vehicles.ts';
import {carryCorrections, changesPlaces, dropUnseenPictures, followGround, followPools, followSlopes, followTerraces, followThings, followWalls, holdKnees, settleShapes} from '../model/commands/index.ts';
import {reconcileRooms} from '../geom/rooms.ts';
import {registerTools} from '../tools/index.ts';
import {registerModelActions} from '../model/actions.ts';
import {registerFileActions, restore} from '../io/index.ts';
import {startSets} from '../io/addon-sets.ts';
import {carryModels} from '../catalog/installed.ts';
import {registerModels} from '../io/models/index.ts';
import {registerImport} from '../io/sh3d-import/index.ts';
import type {HomeDoc} from '../model/types.ts';
import type {Editor} from './editor.ts';

/** What goes along with a change has nothing to go along with when only today's garden and the plan change places. */
const along = (fn: (draft: HomeDoc, before: HomeDoc) => void) => (draft: HomeDoc, before: HomeDoc): void => { if (!changesPlaces(draft, before)) fn(draft, before); };

export async function boot(editor: Editor): Promise<void> {
    editor.store.addReconciler(reconcileRooms);
    // before all that looks at where an area ends
    editor.store.addReconciler(settleShapes);
    editor.store.addReconciler(holdKnees);
    editor.store.addReconciler(along(followTerraces));
    editor.store.addReconciler(followRoofs);
    editor.store.addReconciler(standInRoofs);
    editor.store.addReconciler(along(followSlopes));
    editor.store.addReconciler(along(followGround));
    editor.store.addReconciler(along(followPools));
    editor.store.addReconciler(along(stayInWater));
    // after all that moves a thing
    editor.store.addReconciler(along(followThings));
    // and then the rest of the line, which has to meet its ends
    editor.store.addReconciler(along(followWalls));
    editor.store.addReconciler(carryCorrections);
    editor.store.addReconciler(dropUnseenPictures);
    editor.store.addReconciler(carryModels);
    registerModelActions(editor);
    registerTools(editor);
    registerFileActions(editor);
    registerImport(editor);
    // cars stand as blocks until their shapes have been fetched
    onCars(() => editor.rebuild());
    onBikes(() => editor.rebuild());
    await Promise.all([startSets(editor), registerModels(editor)]);
    await restore(editor);
    editor.setTool('select');
}
