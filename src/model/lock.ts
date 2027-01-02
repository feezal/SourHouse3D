// The lock has three steps. `building`: while somebody furnishes, the pointer and the keys pass over what is built. `all`: one only looks; nothing in
// the house can be taken, and what would change it says so. Only a matter of the hand (`Settings.lock`, asked by `Editor.held` and `Editor.lock`):
// the document knows nothing of it, and undo and the assistant change everything as ever, panels too as long as only the building is locked.
// Free is what one puts into the house (furniture, lamps, pictures, plants) and what is only drawn about it (dimensions, plan pictures).
// Everything that is drawn as a part of it is built, also outside: terraces, beds, fences, and the lines in walls, floors and ground.
import {itemType} from '../catalog/index.ts';
import {isRailingModel} from './commands/railing-model.ts';
import {isModelStair} from './commands/stair-model.ts';
import type {EntityRef, HomeDoc, Item, RefKind} from './types.ts';

export type Lock = 'off' | 'building' | 'all';
export const LOCKS: readonly Lock[] = ['off', 'building', 'all'];
/** Round and round, as the switch goes. */
export const nextLock = (now: Lock): Lock => LOCKS[(LOCKS.indexOf(now) + 1) % LOCKS.length]!;

const BUILT: ReadonlySet<RefKind> = new Set(['wall', 'opening', 'room', 'roof', 'dormer', 'dormerWindow', 'roofWindow', 'stair', 'zone', 'barrier', 'line', 'spot', 'landline']);

/** Imported houses bring stairs, railings and roofs along as pieces of furniture. */
const isBuiltItem = (i: Item | undefined): boolean => !!i && (itemType(i.type)?.roof === true || isModelStair(i) || isRailingModel(i));
export const isBuilt = (doc: HomeDoc, r: Pick<EntityRef, 'kind' | 'id'>): boolean => (r.kind === 'item' ? isBuiltItem(doc.items[r.id]) : BUILT.has(r.kind));
