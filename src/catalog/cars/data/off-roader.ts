// An upright off-roader: a box on high wheels with a flat bonnet, flat glass, wide square wings and the spare wheel on its
// tail door. Measures: the middle of its class, lines of our own.
import {beam, inlay, intake, joint, lamp, pane, panel, red, slats} from '../draw.ts';
import type {CarData} from '../types.ts';

export const offRoader: CarData = {
    id: 'car-off-roader', name: {de: 'Geländewagen', en: 'Off-roader'}, keywords: ['geländewagen', 'offroader', 'allrad', 'kastenform', '4x4', 'off-road', 'suv'],
    length: 4.84, width: 1.93, mirrors: 2.15, height: 1.95,
    axles: [{q: 0.8, track: 1.62, tyre: {r: 0.388, w: 0.265, rim: 0.229}}, {q: 3.76, track: 1.62, tyre: {r: 0.388, w: 0.265, rim: 0.229}}],
    arch: {gap: 0.06, lip: 0.095, flare: 0.03, square: true},
    body: {
        under: 0.3,
        deck: [[0, 1.17], [0.06, 1.205], [0.3, 1.228], [1.3, 1.25], [1.6, 1.26], [4.84, 1.26]],
        crown: [[0, 0.03], [1.2, 0.03], [2.5, 0.02], [4.84, 0.02]],
        plan: [[0, 0.935], [0.4, 0.958], [0.8, 0.965], [2, 0.963], [3.76, 0.965], [4.46, 0.958], [4.84, 0.94]],
        flank: [[0.3, 0.04], [0.4, 0.012], [0.6, 0.004], [0.9, 0], [1.1, 0.004], [1.2, 0.012], [1.26, 0.03]],
        nose: [[0.3, 0.1], [0.4, 0.03], [0.5, 0.004], [0.7, 0], [1, 0], [1.12, 0.01], [1.2, 0.04]],
        tail: [[0.3, 0.1], [0.4, 0.03], [0.5, 0.004], [0.6, 0], [0.68, 0.2], [0.9, 0.225], [1.26, 0.235]],
        bow: {nose: [0.06, 4], tail: [0.05, 4]},
        round: {shoulder: 0.035, corner: 0.09, sill: 0.04, edge: 0.04},
    },
    cabin: {
        screen: [[1.2, 1.42], [1.3018, 1.47], [1.5632, 1.58], [1.8245, 1.69], [1.95, 1.75]],
        back: [[1.2, 4.6], [1.4064, 4.595], [1.72, 4.58], [1.95, 4.56]],
        bow: [0.06, 0.03],
        roof: [[1.5, 1.8873], [1.75, 1.9343], [2.2, 1.95], [4.36, 1.95], [4.61, 1.9291]],
        crown: 0.03,
        side: [[1.2, 0.9], [1.2705, 0.915], [1.4064, 0.9], [1.6155, 0.875], [1.8245, 0.85], [1.95, 0.83]],
        taper: [[1.4, 0.03], [1.8, 0.005], [2.5, 0], [4.16, 0], [4.61, 0.01]],
        round: {side: 0.05, screen: 0.05},
        panes: {screen: {low: 1.3018, high: 1.8455, side: 0.08, rim: 0.04}, back: {low: 1.3855, high: 1.8036, side: 0.2, rim: 0.03}},
    },
    regions: [
        // upright windows between pillars in the body's colour
        pane([[1.66, 1.3123], [1.86, 1.8245], [2.66, 1.8245], [2.66, 1.3123]], 0.03),
        pane([[2.8, 1.3123], [2.8, 1.8245], [3.7, 1.8245], [3.7, 1.3123]], 0.03),
        pane([[3.84, 1.3332], [3.84, 1.8245], [4.46, 1.8245], [4.46, 1.3332]], 0.04),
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
        red([[0.6, 0.78], [0.84, 0.78], [0.84, 1], [0.6, 1]], 0.02),
        inlay('amber', [[0.64, 0.92], [0.8, 0.92], [0.8, 0.97], [0.64, 0.97]]),
        inlay('lights', [[0.64, 0.8], [0.8, 0.8], [0.8, 0.84], [0.64, 0.84]]),
        panel('trim', [[-0.1, 0.3], [1.5, 0.3], [1.5, 0.66], [-0.1, 0.66]], 0.02, 'tail'),
        panel('trim', [[1.3, 0.28], [3.26, 0.28], [3.26, 0.42], [1.3, 0.42]], 0),
        // joints
        joint([[-0.1, 1.15], [0.6, 1.15], [0.9, 1.16], [1.3, 1.18]], 0.02, 'nose', 0.007),
        joint([[1.56, 1.3018], [1.5, 1], [1.5, 0.46], [2.66, 0.46], [2.73, 0.7], [2.73, 1.3018]], 0.05, 'side', 0.007),
        joint([[2.66, 0.46], [3.3, 0.46], [3.34, 0.7], [3.6, 0.96], [3.76, 1], [3.76, 1.3018]], 0.07, 'side', 0.007),
        joint([[0.78, 0.7], [0.78, 1.24]], 0, 'rear', 0.007),
    ],
    mirror: {q: 1.74, y: 1.3645, size: [0.2, 0.2, 0.12]},
    doors: [{from: 1.5, to: 2.72, handle: [2.55, 1.12]}, {from: 2.74, to: 3.76, handle: [3.58, 1.12]}],
    seats: [{q: 2.72, y: 0.86, back: 0.6}, {q: 3.8, y: 0.88, back: 0.56, bench: true}],
    dash: {q: 1.9, y: 1.2},
    rim: {design: 'star', dark: true},
    bright: 'black',
    plates: {front: 0.74, rear: 0.36},
    badge: {front: 0.96},
    filler: {side: 'right', q: 4.36, y: 1.05},
    port: {side: 'left', q: 4.36, y: 1.05},
    electric: false,
    spare: 1,
    paint: '#5d644b',
};
