// An upright off-roader: a box on high wheels with a flat bonnet, flat glass, wide square wings and the spare wheel on its
// tail door. Measures: the middle of its class, lines of our own.
import {beam, inlay, intake, joint, lamp, pane, panel, red, slats} from '../draw.ts';
import type {CarData} from '../types.ts';

export const offRoader: CarData = {
    id: 'car-off-roader', name: {de: 'Geländewagen', en: 'Off-roader'}, keywords: ['geländewagen', 'offroader', 'allrad', 'kastenform', '4x4', 'off-road', 'suv'],
    length: 4.68, width: 1.93, mirrors: 2.15, height: 1.92,
    axles: [{q: 0.8, track: 1.62, tyre: {r: 0.388, w: 0.265, rim: 0.229}}, {q: 3.66, track: 1.62, tyre: {r: 0.388, w: 0.265, rim: 0.229}}],
    arch: {gap: 0.06, lip: 0.095, flare: 0.03},
    body: {
        under: 0.3,
        deck: [[0, 1.17], [0.06, 1.205], [0.3, 1.228], [1.3, 1.25], [1.6, 1.26], [4.68, 1.26]],
        crown: [[0, 0.03], [1.2, 0.03], [2.5, 0.02], [4.68, 0.02]],
        plan: [[0, 0.935], [0.4, 0.958], [0.8, 0.965], [2, 0.963], [3.66, 0.965], [4.3, 0.958], [4.68, 0.94]],
        flank: [[0.3, 0.04], [0.4, 0.012], [0.6, 0.004], [0.9, 0], [1.1, 0.004], [1.2, 0.012], [1.26, 0.03]],
        nose: [[0.3, 0.1], [0.4, 0.03], [0.5, 0.004], [0.7, 0], [1.0, 0], [1.12, 0.01], [1.2, 0.04]],
        tail: [[0.3, 0.1], [0.4, 0.03], [0.5, 0.004], [0.6, 0], [0.68, 0.2], [0.9, 0.225], [1.26, 0.235]],
        bow: {nose: [0.06, 4], tail: [0.05, 4]},
        round: {shoulder: 0.035, corner: 0.09, sill: 0.04, edge: 0.04},
    },
    cabin: {
        screen: [[1.2, 1.42], [1.3, 1.47], [1.55, 1.58], [1.8, 1.69], [1.92, 1.75]],
        back: [[1.2, 4.44], [1.4, 4.435], [1.7, 4.42], [1.92, 4.4]],
        bow: [0.06, 0.03],
        roof: [[1.5, 1.86], [1.75, 1.905], [2.2, 1.92], [4.2, 1.92], [4.45, 1.9]],
        crown: 0.03,
        side: [[1.2, 0.9], [1.27, 0.915], [1.4, 0.9], [1.6, 0.875], [1.8, 0.85], [1.92, 0.83]],
        taper: [[1.4, 0.03], [1.8, 0.005], [2.5, 0], [4.0, 0], [4.45, 0.01]],
        round: {side: 0.05, screen: 0.05},
        panes: {screen: {low: 1.3, high: 1.82, side: 0.08, rim: 0.04}, back: {low: 1.38, high: 1.78, side: 0.2, rim: 0.03}},
    },
    regions: [
        // upright windows between pillars in the body's colour
        pane([[1.66, 1.31], [1.86, 1.8], [2.62, 1.8], [2.62, 1.31]], 0.03),
        pane([[2.74, 1.31], [2.74, 1.8], [3.6, 1.8], [3.6, 1.31]], 0.03),
        pane([[3.74, 1.33], [3.74, 1.8], [4.3, 1.8], [4.3, 1.33]], 0.04),
        // front: a level grille between square lamps, a dark bumper standing out
        intake([[-0.1, 0.86], [0.5, 0.86], [0.5, 1.1], [-0.1, 1.1]], 0.02),
        ...slats([0.92, 0.98, 1.04], 0.5),
        lamp([[0.56, 0.9], [0.86, 0.9], [0.86, 1.08], [0.56, 1.08]], 0.03),
        beam([[0.61, 0.935], [0.81, 0.935], [0.81, 1.045], [0.61, 1.045]], 0.03),
        inlay('amber', [[0.56, 0.8], [0.86, 0.8], [0.86, 0.85], [0.56, 0.85]], 0.008, 'nose'),
        panel('trim', [[-0.1, 0.3], [1.45, 0.3], [1.45, 0.72], [-0.1, 0.72]], 0.02, 'nose'),
        panel('rims', [[-0.1, 0.3], [0.5, 0.3], [0.54, 0.4], [-0.1, 0.4]], 0.012, 'nose'),
        inlay('lights', [[0.74, 0.56], [0.9, 0.56], [0.9, 0.62], [0.74, 0.62]], 0.012, 'nose'),
        // tail: small upright lamps, a dark bumper
        red([[0.6, 0.78], [0.84, 0.78], [0.84, 1.0], [0.6, 1.0]], 0.02),
        inlay('amber', [[0.64, 0.92], [0.8, 0.92], [0.8, 0.97], [0.64, 0.97]]),
        inlay('lights', [[0.64, 0.8], [0.8, 0.8], [0.8, 0.84], [0.64, 0.84]]),
        panel('trim', [[-0.1, 0.3], [1.5, 0.3], [1.5, 0.66], [-0.1, 0.66]], 0.02, 'tail'),
        panel('trim', [[1.3, 0.28], [3.16, 0.28], [3.16, 0.42], [1.3, 0.42]], 0),
        // joints
        joint([[-0.1, 1.15], [0.6, 1.15], [0.9, 1.16], [1.3, 1.18]], 0.02, 'nose', 0.007),
        joint([[1.56, 1.3], [1.5, 1.0], [1.5, 0.46], [2.62, 0.46], [2.68, 0.7], [2.68, 1.3]], 0.05, 'side', 0.007),
        joint([[2.62, 0.46], [3.2, 0.46], [3.24, 0.7], [3.5, 0.96], [3.66, 1.0], [3.66, 1.3]], 0.07, 'side', 0.007),
        joint([[0.78, 0.7], [0.78, 1.24]], 0, 'rear', 0.007),
    ],
    mirror: {q: 1.74, y: 1.36, size: [0.2, 0.2, 0.12]},
    doors: [{from: 1.5, to: 2.67, handle: [2.5, 1.12]}, {from: 2.68, to: 3.66, handle: [3.48, 1.12]}],
    seats: [{q: 2.7, y: 0.86, back: 0.6}, {q: 3.7, y: 0.88, back: 0.56, bench: true}],
    dash: {q: 1.9, y: 1.2},
    rim: {design: 'star', dark: true},
    bright: 'black',
    plates: {front: 0.74, rear: 0.36},
    filler: {side: 'right', q: 4.2, y: 1.05},
    electric: false,
    spare: 1.0,
    paint: '#5d644b',
};
