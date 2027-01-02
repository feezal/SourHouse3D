// Puts the parts together before the shell is shown: reconcilers, tools, actions, the stored project.
import {stayInWater} from '../catalog/at-water.ts';
import {followRoofs, standInRoofs} from '../catalog/on-roofs.ts';
import {onBikes} from '../catalog/sets/two-wheelers.ts';
import {onCars} from '../catalog/sets/vehicles.ts';
import {dropUnseenPictures, followSlopes, followTerraces, followThings, followWalls, holdKnees} from '../model/commands/index.ts';
import {reconcileRooms} from '../geom/rooms.ts';
import {registerTools} from '../tools/index.ts';
import {registerModelActions} from '../model/actions.ts';
import {registerFileActions, restore} from '../io/index.ts';
import {startSets} from '../io/addon-sets.ts';
import {carryModels} from '../catalog/installed.ts';
import {registerModels} from '../io/models/index.ts';
import {registerImport} from '../io/sh3d-import/index.ts';
import type {Editor} from './editor.ts';

export async function boot(editor: Editor): Promise<void> {
    editor.store.addReconciler(reconcileRooms);
    editor.store.addReconciler(holdKnees);
    editor.store.addReconciler(followTerraces);
    editor.store.addReconciler(followRoofs);
    editor.store.addReconciler(standInRoofs);
    editor.store.addReconciler(followSlopes);
    editor.store.addReconciler(stayInWater);
    // after all that moves a thing
    editor.store.addReconciler(followThings);
    // and then the rest of the line, which has to meet its ends
    editor.store.addReconciler(followWalls);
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
