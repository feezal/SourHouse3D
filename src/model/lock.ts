// The locked building: while somebody furnishes, the pointer and the keys pass over what is built. Only a matter of the hand (`Settings.locked`,
// asked by `Editor.held`): the document knows nothing of it, and panels, undo and the assistant change everything as ever.
// Free is what one puts into the house (furniture, lamps, pictures, plants) and what is only drawn about it (dimensions, plan pictures).
// Everything that is drawn as a part of it is built, also outside: terraces, beds, fences.
import {itemType} from '../catalog/index.ts';
import {isRailingModel} from './commands/railing-model.ts';
import {isModelStair} from './commands/stair-model.ts';
import type {EntityRef, HomeDoc, Item, RefKind} from './types.ts';

const BUILT: ReadonlySet<RefKind> = new Set(['wall', 'opening', 'room', 'roof', 'dormer', 'dormerWindow', 'roofWindow', 'stair', 'zone', 'barrier']);

/** Imported houses bring stairs, railings and roofs along as pieces of furniture. */
const isBuiltItem = (i: Item | undefined): boolean => !!i && (itemType(i.type)?.roof === true || isModelStair(i) || isRailingModel(i));
export const isBuilt = (doc: HomeDoc, r: Pick<EntityRef, 'kind' | 'id'>): boolean => (r.kind === 'item' ? isBuiltItem(doc.items[r.id]) : BUILT.has(r.kind));
