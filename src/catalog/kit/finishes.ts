// Finishes the furniture starts with, by the ids of the material library.
import type {Finish} from '../../model/types.ts';

type Weave = 'plain' | 'coarse' | 'twill' | 'velvet' | 'corduroy' | 'knit' | 'boucle' | 'smooth';
export const fabric = (color: string, weave: Weave = 'plain'): Finish => ({material: 'fabric', color, params: {weave}});
export const leather = (color: string): Finish => ({material: 'leather', color});
/** grain along the u axis of the faces; `upright` turns it (doors, side panels). `leg` and bars have it lengthwise anyway */
export const wood = (species = 'oak', upright = false): Finish => ({material: 'wood', params: {species}, ...(upright ? {rotation: 90} : {})});
export const lacquer = (color = '#f2f1ed', gloss: 'matt' | 'satin' | 'high' = 'satin'): Finish => ({material: 'lacquer', color, params: {gloss}});
export const plastic = (color = '#f1f0ea', gloss: 'matt' | 'satin' | 'high' = 'satin'): Finish => ({material: 'plastic', color, params: {gloss}});
export const metal = (kind = 'steel'): Finish => ({material: 'metal', params: {kind}});
export const painted = (color = '#29292a'): Finish => ({material: 'metal-painted', color});
export const plain = (material: string, color?: string): Finish => ({material, ...(color ? {color} : {})});
