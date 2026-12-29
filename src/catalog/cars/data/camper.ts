// The small bus as a camper: a roof that lifts, an awning along the right side, dark glass behind the front seats, two seats
// in front and a bench behind. Measures: those of the bus.
import {band, joint, pane} from '../draw.ts';
import type {CarData} from '../types.ts';
import {bus} from './bus.ts';

export const camper: CarData = {
    ...bus,
    id: 'car-camper', name: {de: 'Campingbus', en: 'Camper van'}, keywords: ['campingbus', 'camper', 'wohnmobil', 'campervan', 'reisemobil', 'aufstelldach', 'markise', 'bus', 'camper van', 'motorhome'],
    regions: [
        ...bus.regions.filter(r => !(r.of === 'cabin' && r.on === 'side')),
        band([[1.3, 1.135], [1.4, 1.34], [1.84, 1.8], [2.0, 1.83], [4.62, 1.83], [4.76, 1.72], [4.78, 1.135]], 0.05),
        pane([[1.44, 1.165], [1.44, 1.32], [1.88, 1.77], [2.02, 1.8], [2.5, 1.8], [2.5, 1.165]], 0.03),
        // behind the front seats the glass is dark
        band([[2.62, 1.165], [2.62, 1.8], [3.6, 1.8], [3.6, 1.165]], 0.03, 'housing'),
        band([[3.72, 1.165], [3.72, 1.8], [4.6, 1.8], [4.7, 1.7], [4.7, 1.165]], 0.05, 'housing'),
        // the roof that lifts: a seam all around it, and the same along the sides
        {of: 'cabin', on: 'top', slot: 'gap', line: [[2.0, -0.1], [2.0, 0.6], [2.1, 0.7], [4.5, 0.7], [4.62, 0.6], [4.62, -0.1]], r: 0.06, width: 0.012},
        {...joint([[2.0, 1.875], [4.66, 1.875]], 0, 'side', 0.01), of: 'cabin'},
    ],
    seats: [{q: 2.4, y: 0.78, back: 0.6}, {q: 3.9, y: 0.8, back: 0.58, bench: true}],
    awning: {from: 2.3, to: 4.5},
    paint: '#e4dfcf',
};
