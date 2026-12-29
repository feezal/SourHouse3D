// Our own icons: drawn on a 24 grid with a 1.5 line, like a pencil plan. Parts marked `class="a"` are what the tool
// makes or changes; where `--sh-icon-accent` is set (the tool rail) they take the accent colour.
import {LitElement, css, html} from 'lit';
import {unsafeSVG} from 'lit/directives/unsafe-svg.js';

const a = (d: string) => `<path class="a" d="${d}"/>`;
const p = (d: string) => `<path d="${d}"/>`;

export const ICONS: Record<string, string> = {
    // --- the assistant
    assistant: p('M10.5 4.5l1.9 5.1 5.1 1.9-5.1 1.9-1.9 5.1-1.9-5.1-5.1-1.9 5.1-1.9z') + a('M18.5 3v4M16.5 5h4M18.5 16.5v4M16.5 18.5h4'),
    camera: p('M3.5 7.5h4l1.6-2.5h5.8l1.6 2.5h4v11.5h-17z') + '<circle class="a" cx="12" cy="13" r="3.4"/>',
    photo: p('M3.5 5.5h17v13h-17z') + p('M3.5 16l4.5-4.5 4 4 3-3 5.5 5') + '<circle cx="15.5" cy="9" r="1.3"/>',
    send: p('M12 19.5v-15M5.5 11L12 4.5l6.5 6.5'), stop: '<path class="f" d="M6 6h12v12H6z"/>',
    gear: p('M4 7.5h8.5M17.5 7.5H20M4 16.5h2.5M11.5 16.5H20') + '<circle cx="15" cy="7.5" r="2.5"/><circle cx="9" cy="16.5" r="2.5"/>',
    // --- tools
    select: p('M6 3.5v15.2l4.1-3.9 2.7 6 2.3-1-2.7-6H18z'),
    house: p('M3.5 20.5v-9l4.5-5 4.5 5v9z') + p('M12.5 11.5l7.5-2.2v8.4l-7.5 2.8') + a('M8 6.5l7.5-2.3 4.5 5.1') + a('M3.5 11.5l4.5-5 4.5 5'),
    wall: p('M4 20.5V4h16.5v4.5H8.5v12z') + p('M4 13h4.5M12 4v4.5') + '<circle class="a f" cx="20.5" cy="6.2" r="1.6"/>',
    room: p('M3.5 3.5h17v17h-17z') + a('M7 7h10v10H7z') + p('M3.5 3.5L7 7M20.5 3.5L17 7M20.5 20.5L17 17M3.5 20.5L7 17'),
    opening: p('M2.5 18.5h4M17.5 18.5h4M6.5 16.5v4M17.5 16.5v4') + a('M6.5 18.5V7.5') + '<path class="a" stroke-dasharray="1.6 2" d="M6.5 7.5a11 11 0 0 1 11 11"/>',
    roof: a('M1.8 14.2L12 5l10.2 9.2') + p('M5 12.5v8h14v-8') + p('M10 20.5v-4.5h4v4.5'),
    stair: p('M3 20.5h4.5V16H12v-4.5h4.5V7H21') + a('M3.5 14.5l8-8M11.5 6.5H8M11.5 6.5V10'),
    item: p('M5.5 11V8.5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2V11') + a('M3 13.2a2 2 0 0 1 4 0V15h10v-1.8a2 2 0 0 1 4 0V18.5H3z') + p('M6 18.5v2M18 18.5v2'),
    paint: a('M4.5 4h12.5v5H4.5z') + p('M17 6.5h3v5.5h-8v3') + p('M10.5 15h3v6h-3z'),
    outside: a('M12 3.5a5.5 5.5 0 0 1 3.6 9.6 3.6 3.6 0 0 1-3.6 1.4 3.6 3.6 0 0 1-3.6-1.4A5.5 5.5 0 0 1 12 3.5z') + p('M12 9.5v11.5M12 13l2.5-2.5M4 21h16'),
    measure: p('M3.5 7.5v9M20.5 7.5v9M3.5 12h17') + a('M1.8 13.7l3.4-3.4M18.8 13.7l3.4-3.4'),
    walk: '<circle class="a" cx="13.2" cy="4.3" r="2"/>' + p('M12.6 8.6l-1.2 6 3.4 2.6 1 4.3M11.4 14.6l-1.2 3.2-2.8 3.4') + p('M7.6 13l1.2-3 3.8-1.4 2.2 3.2 2.8.9'),
    // --- kinds
    'wall-outer': p('M3 8h18v8H3z') + a('M3 8l4 8M7 8l4 8M11 8l4 8M15 8l4 8M19 8l2 4'),
    'wall-inner': p('M3 10.5h18v3H3z'),
    'wall-mid': p('M3 9.5h18v5H3z') + a('M3 9.5l2.5 5M8 9.5l2.5 5M13 9.5l2.5 5M18 9.5l2.5 5'),
    'room-rect': a('M4 5.5h16v13H4z') + p('M4 5.5v-2M20 5.5v-2M4 3.5h16'),
    'room-poly': a('M4 4.5h9v6h7v9H4z'),
    door: p('M2.5 18h4M17.5 18h4') + a('M6.5 18V7') + '<path class="a" stroke-dasharray="1.6 2" d="M6.5 7a11 11 0 0 1 11 11"/>',
    'door-double': p('M2 17h3M19 17h3') + a('M5 17v-7M19 17v-7') + '<path class="a" stroke-dasharray="1.6 2" d="M5 10a7 7 0 0 1 7 7a7 7 0 0 1 7-7"/>',
    'door-sliding': p('M2 13h5M17 13h5') + a('M6 10h9.5') + a('M9 17h9M18 17l-2-1.6M18 17l-2 1.6'),
    'door-front': p('M6 21V3.5h12V21M3.5 21h17') + a('M9 6.5h6v4H9z') + '<circle class="a f" cx="15" cy="13.5" r="0.9"/>',
    'door-glass': p('M6 21V3.5h12V21M3.5 21h17') + a('M9 6.5h6v11.5H9z'),
    'door-garage': p('M3.5 21V8L12 3.5 20.5 8v13') + a('M6.5 21V10.5h11V21M6.5 14h11M6.5 17.5h11'),
    terrace: p('M4 20.5V4h16v16.5M2.5 20.5h19') + a('M12 4v16.5') + a('M10.2 12.5v-1M13.8 12.5v-1'),
    'terrace-sliding': p('M3 20.5V4h18v16.5M1.5 20.5h21') + a('M12 4v16.5M14.5 12h4M18.5 12l-1.8-1.5M18.5 12l-1.8 1.5'),
    window: p('M4 4.5h16v15H4z') + a('M12 4.5v15M4 12h16'),
    'window-1': p('M6 4.5h12v15H6z') + a('M6 4.5l12 7.5-12 7.5'),
    'window-2': p('M4 4.5h16v15H4z') + a('M12 4.5v15'),
    'window-3': p('M2.5 5.5h19v13h-19z') + a('M8.8 5.5v13M15.2 5.5v13'),
    'window-bars-1': p('M6 4.5h12v15H6z') + a('M12 4.5v15M6 9.5h12M6 14.5h12'),
    'window-bars-2': p('M4 4.5h16v15H4zM12 4.5v15') + a('M4 9.5h16M4 14.5h16'),
    'window-bars-3': p('M2.5 5.5h19v13h-19zM8.8 5.5v13M15.2 5.5v13') + a('M2.5 9.8h19M2.5 14.2h19'),
    'window-fixed': p('M4 4.5h16v15H4z') + a('M7 7.5h10v9H7z'),
    'window-round': '<circle cx="12" cy="12" r="8"/>' + a('M12 4v16M4 12h16'),
    passage: p('M2.5 20.5h4V6.5h11v14h4'),
    'roof-gable': a('M2 13l10-8 10 8') + p('M5 11v9.5h14V11'),
    'roof-hip': a('M2 13.5l5.5-7.5h9L22 13.5z') + p('M5 13.5v7h14v-7'),
    'roof-halfhip': a('M2 13.5l7-7.5h6l7 7.5') + a('M9 6l-1.2 2.2M15 6l1.2 2.2') + p('M5 11.5v9h14v-9') + p('M7.8 8.2h8.4'),
    'roof-pyramid': a('M2.5 13.5L12 4.5l9.5 9z') + p('M5 13.5v7h14v-7') + a('M12 4.5v9'),
    'roof-shed': a('M2 12.5l20-6.5') + p('M5 11.5v9h14V7'),
    'roof-mansard': a('M2.5 13.5l3-6 3.5-2.5h6l3.5 2.5 3 6') + p('M5 13.5v7h14v-7'),
    'roof-flat': a('M2.5 9.5h19') + p('M4.5 9.5v11h15v-11') + a('M2.5 7.5v2M21.5 7.5v2'),
    'stair-straight': p('M8 3h8v18H8zM8 7.5h8M8 12h8M8 16.5h8') + a('M12 19.5V5.5M12 5.5l-2 2.4M12 5.5l2 2.4'),
    'stair-quarter': p('M5 21V4h15v7h-8v10zM5 16.5h7M5 11l7 0M5 4l7 7M12 4v7M16 4v7') + a('M8.5 19.5V7.5h9.5M18 7.5l-2.4-2M18 7.5l-2.4 2'),
    'stair-winder-ends': p('M5.500 2.500h9.500v19h-9.500zM5.500 12h9.500M15 14.500l-9.500 3M15 14.500l-6 7M15 9.500l-9.500-3M15 9.500l-6-7') + a('M21 18.500h-7q-3.700 0-3.700-3.700v-5.600q0-3.700 3.700-3.700h7M21 5.500l-2.400-2M21 5.500l-2.400 2'),
    'stair-half': p('M4 21V3.5h16V21h-7.5V10.5h-1V21zM4 16h7.5M4 10.5h7.5M12.5 10.5H20M12.5 16H20M4 3.5l7.5 7M20 3.5l-7.5 7M12 3.5v7') + a('M7.8 19.5V7h8.4v12.5M16.2 19.5l-2-2.4M16.2 19.5l2-2.4'),
    'stair-landing': p('M5 21V4h15v7h-8v10zM5 16.5h7M5 11h7M12 4v7M16 4v7') + a('M8.5 19.5V7.5h9.5M18 7.5l-2.4-2M18 7.5l-2.4 2'),
    'stair-u': p('M4 21V3.5h16V21h-7.5V10.5h-1V21zM4 16h7.5M4 10.5h16M12.5 16H20') + a('M7.8 19.5V7h8.4v12.5M16.2 19.5l-2-2.4M16.2 19.5l2-2.4'),
    'stair-spiral': '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="1.5"/>' + p('M12 3.5v7M12 13.5v7M3.5 12h7M13.5 12h7M6 6l4.9 4.9M18 6l-4.9 4.9') + a('M7 16.500a6.5 6.5 0 1 1 6.5 2'),
    meadow: p('M3 20.5h18') + a('M6 20.5c0-3-.5-5-2-6.5M10 20.5c0-3 .4-5 1.5-6.5M19 20.5c0-3 .5-5 2-6.5') + p('M15 20.5v-9') + '<circle class="a" cx="15" cy="8.5" r="2.2"/>',
    soil: p('M3.5 5h17v14h-17z') + a('M7 9h.01M12 8h.01M17 9.5h.01M9.5 12.5h.01M14.5 12h.01M7 16h.01M12 16.5h.01M17 15.5h.01'),
    pool: p('M3.5 5.5h17v13h-17z') + a('M6.5 10.5c1.5-1.3 3-1.3 4.5 0s3 1.3 4.5 0 1.5-1.3 2-1M6.5 14.5c1.5-1.3 3-1.3 4.5 0s3 1.3 4.5 0 1.5-1.3 2-1'),
    glass: p('M3 7h18M3 20.5h18M4 7v13.5M20 7v13.5') + a('M12 7v13.5M7 16l3-4M14.5 16.500l3-4'),
    lawn: p('M3 20.5h18') + a('M6 20.5c0-3-.5-5-2-6.5M9 20.5c0-4 .5-7 2-9M12 20.5c0-3 1-5 2.5-6.5M16 20.5c0-3.5.5-6 2.5-8'),
    paving: p('M3.5 5h17v14h-17z') + a('M3.5 9.7h17M3.5 14.3h17M9 5v4.7M15 9.7v4.6M8 14.3V19M14 14.3V19'),
    gravel: p('M3.5 5h17v14h-17z') + '<circle class="a" cx="8" cy="9.5" r="1.3"/><circle class="a" cx="14" cy="8.5" r="1"/><circle class="a" cx="11" cy="14" r="1.5"/><circle class="a" cx="16.5" cy="13.5" r="1.2"/><circle class="a" cx="7" cy="15.5" r="1"/>',
    deck: p('M3.5 5h17v14h-17z') + a('M3.5 8.5h17M3.5 12h17M3.5 15.5h17'),
    flowerbed: p('M3 20.5h18M12 20.5v-7') + '<circle class="a" cx="12" cy="9" r="2"/>' + a('M12 4v1.5M12 12.5V14M7 9h1.5M15.5 9H17M8.5 5.5l1 1M14.5 11.5l1 1M15.5 5.5l-1 1M8.5 12.5l1-1') + p('M12 17c-1.5-.5-3-1.5-3.5-3M12 18c1.5-.5 3-1.5 3.5-3'),
    water: a('M3 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 14c2-2 4-2 6 0s4 2 6 0 4-2 6 0') + p('M3 19c2-2 4-2 6 0s4 2 6 0 4-2 6 0'),
    fence: p('M2.5 10h19M2.5 16h19') + a('M6 20.5V7l1.5-2L9 7v13.5M15 20.5V7l1.5-2L18 7v13.5'),
    hedge: a('M3 20.5v-9c0-2 1.5-2.5 2.5-1.5 0-2.5 3-3 4-1 1-2 4-2 5 0 1-2 4-1.5 4 1 1-1 2.5-.5 2.5 1.5v9z') + p('M2 20.5h20'),
    railing: p('M3 7h18M3 20.5h18') + a('M5 7v13.5M9.7 7v13.5M14.3 7v13.5M19 7v13.5'),
    candle: '<path d="M12 3c1.6 1.9 2.2 2.9 2.2 4a2.2 2.2 0 0 1-4.4 0c0-1.1.6-2.1 2.2-4z"/><path d="M9.5 12h5v6h-5zM12 9.2V12M6 18h12c0 1.7-1.5 3-3.5 3h-5C7.5 21 6 19.7 6 18z"/>',
    tree: a('M12 3.5a5.5 5.5 0 0 1 3.6 9.6 3.6 3.6 0 0 1-3.6 1.4 3.6 3.6 0 0 1-3.6-1.4A5.5 5.5 0 0 1 12 3.5z') + p('M12 9.5v11.5M4 21h16'),
    dormer: p('M2 20.5L9 4h13') + a('M9 20.5V13l4-3.5 4 3.5v7.5') + p('M11.5 20.5v-4.5h3v4.5'),
    roofwindow: p('M2 20.5L9 4h13') + a('M10.5 16.5l3-7h5.5l-3 7z'),
    split: p('M3 12h6M15 12h6') + a('M12 5v14M9.5 7.5L12 5l2.5 2.5M9.5 16.5L12 19l2.5-2.5'),
    // --- interface
    undo: p('M8.5 5L4 9.5 8.5 14M4 9.5h10a5 5 0 0 1 0 10h-3'),
    redo: p('M15.5 5L20 9.5 15.5 14M20 9.5H10a5 5 0 0 0 0 10h3'),
    plus: p('M12 5v14M5 12h14'),
    minus: p('M5 12h14'),
    close: p('M6 6l12 12M18 6L6 18'),
    check: p('M4.5 12.5l5 5L19.5 7'),
    search: '<circle cx="10.5" cy="10.5" r="6"/>' + p('M15 15l5.5 5.5'),
    'chevron-down': p('M6 9.5l6 6 6-6'),
    'chevron-right': p('M9.5 6l6 6-6 6'),
    'chevron-up': p('M6 14.5l6-6 6 6'),
    more: '<circle class="f" cx="12" cy="5.5" r="1.3"/><circle class="f" cx="12" cy="12" r="1.3"/><circle class="f" cx="12" cy="18.5" r="1.3"/>',
    eye: p('M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z') + '<circle cx="12" cy="12" r="2.8"/>',
    'eye-off': p('M4 4l16 16M9.5 5.9A8.6 8.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a15.6 15.6 0 0 1-2.8 3.5M6.2 7.5A15 15 0 0 0 2.5 12S6 18.5 12 18.5a8.5 8.5 0 0 0 3.8-.9M9.9 10.1a2.8 2.8 0 0 0 4 4'),
    sun: '<circle cx="12" cy="12" r="3.8"/>' + p('M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.300L7 7M17 17l1.7 1.7M18.7 5.300L17 7M7 17l-1.7 1.7'),
    moon: p('M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z'),
    share: p('M12 15V3.5M8 7l4-4 4 4M5 12v7.5h14V12'),
    download: p('M12 3.5V15M8 11.5l4 4 4-4M5 19.5h14'),
    folder: p('M3 6.5h6l2 2.5h10v10.5H3z'),
    file: p('M6 3h8l4 4v14H6zM14 3v4h4'),
    trash: p('M4.5 6.5h15M9.5 6.5V4h5v2.5M6.5 6.5l1 14h9l1-14M10 10.5v6M14 10.5v6'),
    edit: p('M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM13.5 7l3.5 3.5'),
    history: p('M4.5 12a7.5 7.5 0 1 0 2.5-5.6M4.5 4v4h4M12 8v4.5l3 2'),
    back: p('M10 6l-6 6 6 6M4 12h16'),
    copy: p('M8.5 8.5h11v11h-11zM5 15.5h-.5v-11h11V5'),
    cut: '<circle cx="6.5" cy="17.5" r="2.7"/><circle cx="17.5" cy="17.5" r="2.7"/>' + p('M8.2 15.4L17 3.5M15.8 15.4L7 3.5'),
    paste: p('M8.5 5H5.5v15.5h13V5h-3M8.5 3.5h7v3.5h-7z') + p('M8.5 11.5h7M8.5 15.5h5'),
    duplicate: p('M8.5 8.5h11v11h-11zM5 15.5h-.5v-11h11V5M14 11.5v5M11.5 14h5'),
    delete: p('M4.5 6.5h15M9.5 6.5V4h5v2.5M6.5 6.5l1 14h9l1-14M10 10.5v6M14 10.5v6'),
    show: p('M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z') + '<circle cx="12" cy="12" r="3"/>',
    'select-all': '<path stroke-dasharray="2.5 2" d="M4 4h16v16H4z"/>' + a('M8 8h8v8H8z'),
    'level-add': p('M4 14.5h16v5.5H4zM12 3.5v7M8.5 7h7'),
    'level-up': p('M4 15h16v5H4zM12 11.5v-8M8.5 7L12 3.5 15.5 7'),
    'level-down': p('M4 4h16v5H4zM12 12.5v8M8.5 17l3.5 3.5 3.5-3.5'),
    below: p('M12 3.5l9 4.5-9 4.5L3 8z') + a('M3 14.5l9 4.5 9-4.5'),
    fit: p('M3.5 7.5v-4h4M16.5 3.5h4v4M20.5 16.5v4h-4M7.5 20.5h-4v-4') + a('M7.5 7.5h9v9h-9z'),
    zoom: '<circle cx="10.5" cy="10.5" r="6"/>' + p('M15 15l5.5 5.5') + a('M8 10.5h5M10.5 8v5'),
    grid: p('M4 4h16v16H4zM4 9.300h16M4 14.7h16M9.3 4v16M14.7 4v16'),
    magnet: p('M5 4h4.5v8a2.5 2.5 0 0 0 5 0V4H19v8a7 7 0 0 1-14 0zM5 7.5h4.5M14.5 7.5H19'),
    dimension: p('M3.5 7.5v9M20.5 7.5v9M3.5 12h17M1.8 13.7l3.4-3.4M18.8 13.7l3.4-3.4'),
    keyboard: p('M2.5 6h19v12h-19zM6 9.5h1M9.5 9.5h1M13.5 9.5h1M17 9.5h1M6 14.5h1M9.5 14.5h5M17 14.5h1'),
    'mirror-x': p('M12 3v18M8.5 7L4 12l4.5 5zM15.5 7L20 12l-4.5 5z'),
    'mirror-y': p('M3 12h18M7 8.5L12 4l5 4.5zM7 15.5l5 4.5 5-4.5z'),
    'align-left': p('M4 3.5v17') + a('M7 6h12v4H7zM7 14h7v4H7z'),
    'align-center': p('M12 3.5V6M12 10v4M12 18v2.5') + a('M5.5 6h13v4h-13zM8.5 14h7v4h-7z'),
    'align-right': p('M20 3.5v17') + a('M5 6h12v4H5zM10 14h7v4h-7z'),
    'align-top': p('M3.5 4h17') + a('M6 7h4v12H6zM14 7h4v7h-4z'),
    'align-middle': p('M3.5 12H6M10 12h4M18 12h2.5') + a('M6 5.5h4v13H6zM14 8.5h4v7h-4z'),
    'align-bottom': p('M3.5 20h17') + a('M6 5h4v12H6zM14 10h4v7h-4z'),
    'distribute-x': p('M3.5 3.5v17M20.5 3.5v17') + a('M9.5 6.5h5v11h-5z') + p('M5 12h3M16 12h3'),
    'distribute-y': p('M3.5 3.5h17M3.5 20.5h17') + a('M6.5 9.5h11v5h-11z') + p('M12 5v3M12 16v3'),
    'rotate-back': p('M4.5 12a7.5 7.5 0 1 0 2.5-5.6M4.5 4v4h4'),
    hide: p('M4 4l16 16M9.5 5.9A8.6 8.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a15.6 15.6 0 0 1-2.8 3.5M6.2 7.5A15 15 0 0 0 2.5 12S6 18.5 12 18.5a8.5 8.5 0 0 0 3.8-.9'),
    lock: p('M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3'),
    replace: p('M4.5 9.500h13M14 5.500l4 4-4 4M19.500 15h-13M10 11.500l-4 3.500 4 4'),
    unlock: p('M6 11h12v9H6zM8.5 11V7a3.5 3.5 0 0 1 6.900-.8'),
    flip: p('M12 3v18M8.5 7L4 12l4.5 5zM15.5 7L20 12l-4.5 5z'),
    rotate: p('M19.5 12a7.5 7.5 0 1 1-2.5-5.600M19.5 4v4h-4'),
    panel: p('M3.5 4.5h17v15h-17zM15 4.5v15'),
    plan: p('M4 4h16v16H4zM4 11h8M12 4v10M12 17v3M15.5 11H20'),
    cube: p('M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12L4 7.5M12 12v9'),
    splitview: p('M3.5 4.5h17v15h-17zM12 4.5v15'),
    globe: '<circle cx="12" cy="12" r="8.5"/>' + p('M3.5 12h17M12 3.5c-5 4.5-5 12.5 0 17M12 3.5c5 4.5 5 12.5 0 17'),
    pipette: p('M14 6.5l3.5 3.5M15.5 4.5a2.1 2.1 0 0 1 4 4l-2.5 2.5-4-4zM14.5 9.5l-9 9-1.5 2 2-1.5 9-9'),
    info: '<circle cx="12" cy="12" r="8.5"/>' + p('M12 11v5.5M12 7.5v.5'),
    walls: p('M3.5 19.5V7l5-2.5v12.5zM8.5 17l12 2.5V8l-12-3.5'),
    whole: p('M3.5 7.5v-4h4M16.5 3.5h4v4M20.5 16.5v4h-4M7.5 20.5h-4v-4') + a('M6 12l6-5 6 5M7.8 10.6v6.4h8.4v-6.4'),
    layers: p('M12 3.5l9 4.5-9 4.5L3 8zM3 12l9 4.5 9-4.5M3 16l9 4.5 9-4.5'),
    pin: p('M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z') + '<circle cx="12" cy="10" r="2.3"/>',
};

export class Icon extends LitElement {
    static override properties = {name: {}, size: {type: Number}};
    static override styles = css`
        :host { display: inline-flex; width: var(--s, 20px); height: var(--s, 20px); }
        svg { width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: var(--sh-icon-stroke, 1.5); stroke-linecap: round; stroke-linejoin: round; }
        .a { stroke: var(--sh-icon-accent, currentColor); }
        .f { fill: currentColor; stroke: none; }
        .a.f { fill: var(--sh-icon-accent, currentColor); }
    `;
    declare name: string;
    declare size: number;

    override render() {
        if (this.size) this.style.setProperty('--s', `${this.size}px`);
        return html`<svg viewBox="0 0 24 24" aria-hidden="true">${unsafeSVG(ICONS[this.name] ?? ICONS['info']!)}</svg>`;
    }
}
customElements.define('sh-icon', Icon);
declare global { interface HTMLElementTagNameMap { 'sh-icon': Icon } }
