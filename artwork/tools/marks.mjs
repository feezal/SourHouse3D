// The lemon-guy, drawn by construction. His head, a whole lemon, is the mark (in a field of 512 × 512); `guy` is all of him.
// A theme `t` gives the colours: {line, lemon, zest, pith, leaf, face, white}. `line` is what stands against the ground (ink on paper, chalk on night).
import {C, DEG, f, leafPath, lemonPath, polar} from './lib.mjs';

export const LIGHT = {line: C.ink, face: C.ink, lemon: C.lemon, zest: C.zest, pith: C.pith, leaf: C.leaf, white: '#ffffff', ground: C.paper, name: 'light'};
export const DARK = {line: C.chalk, face: C.ink, lemon: C.lemon, zest: C.zest, pith: C.pith, leaf: C.leafLight, white: '#ffffff', ground: C.night, name: 'dark'};
/** one colour: everything that is not line is left out or becomes ground */
export const mono = (line, ground) => ({line, face: ground, lemon: 'none', zest: 'none', pith: 'none', leaf: line, white: 'none', ground, mono: true, name: 'mono'});

// Half-closed lids, one brow up, a mouth that has tasted something: dry, a little sour.
/** `eyes`: their radius, the width of their line and the radius of the pupil; small pictures want them larger and lighter */
export function guyHead(t, {cx = 256, cy = 276, k = 1, outline = 13, pores = true, eyes = [37, outline * 0.8, 13]} = {}) {
    const a = 184 * k, b = 156 * k, rot = -78;
    const body = lemonPath({cx, cy, a, b, rot, nipR: 0.19, nipL: 0.05, wR: 0.21, wL: 0.34});
    const top = polar(cx, cy, a * 1.14, rot * DEG);
    let s = '';
    // the leaf sits behind the tip like a pencil behind an ear
    s += `<path d="${leafPath([top[0] - 16 * k, top[1] + 30 * k], [top[0] - 128 * k, top[1] - 6 * k], 0.3)}" fill="${t.leaf}" ${t.mono ? '' : `stroke="${t.line === C.chalk ? 'none' : t.line}" stroke-width="${outline * 0.8}" stroke-linejoin="round"`}/>`;
    s += `<path d="${body}" fill="${t.mono ? 'none' : t.lemon}" stroke="${t.mono ? t.line : t.line === C.chalk ? 'none' : t.line}" stroke-width="${outline}" stroke-linejoin="round"/>`;
    if (!t.mono) {
        // one tone of shade along the lower right
        const id = `g${Math.round(cx)}${Math.round(cy)}${Math.round(k * 100)}${t.name}`;
        s += `<clipPath id="${id}"><path d="${body}"/></clipPath><g clip-path="url(#${id})"><path d="${lemonPath({cx: cx - 26 * k, cy: cy - 24 * k, a: a * 1.02, b: b * 1.02, rot, nipR: 0.19, nipL: 0.05, wR: 0.21, wL: 0.34})}M${cx - 400} ${cy - 400}h800v800h-800Z" fill="${t.zest}" fill-rule="evenodd"/></g>`;
        s += `<path d="${body}" fill="none" stroke="${t.line === C.chalk ? 'none' : t.line}" stroke-width="${outline}" stroke-linejoin="round"/>`;
    }
    const ink = t.mono ? t.line : t.face, ex = (21 + eyes[0]) * k, ey = cy - 18 * k, er = eyes[0] * k, mid = cx + 6 * k;
    for (const side of [-1, 1]) {
        const x = mid + side * ex, id = `e${Math.round(x)}${Math.round(ey)}${t.name}`;
        const lid = ey - er * 0.12;
        s += `<circle cx="${f(x)}" cy="${f(ey)}" r="${f(er)}" fill="${t.mono ? 'none' : t.white}"/>`;
        s += `<circle cx="${f(x + 10 * k)}" cy="${f(ey + 12 * k)}" r="${f(eyes[2] * k)}" fill="${ink}"/>`;
        s += `<clipPath id="${id}"><circle cx="${f(x)}" cy="${f(ey)}" r="${f(er)}"/></clipPath><rect clip-path="url(#${id})" x="${f(x - er)}" y="${f(ey - er)}" width="${f(2 * er)}" height="${f(lid - ey + er)}" fill="${t.mono ? t.ground : t.zest}"/>`;
        s += `<circle cx="${f(x)}" cy="${f(ey)}" r="${f(er)}" fill="none" stroke="${ink}" stroke-width="${f(eyes[1])}"/>`;
        const hw = Math.sqrt(er * er - (lid - ey) ** 2);
        s += `<path d="M${f(x - hw)} ${f(lid)}H${f(x + hw)}" stroke="${ink}" stroke-width="${f(eyes[1])}" stroke-linecap="round"/>`;
    }
    // brows: the left one lies flat on the lid, the right one is raised
    s += `<path d="M${f(mid - ex - 34 * k)} ${f(ey - er - 20 * k)}L${f(mid - ex + 34 * k)} ${f(ey - er - 14 * k)}" stroke="${ink}" stroke-width="${f(outline)}" stroke-linecap="round"/>`;
    s += `<path d="M${f(mid + ex - 30 * k)} ${f(ey - er - 30 * k)}Q${f(mid + ex + 6 * k)} ${f(ey - er - 50 * k)} ${f(mid + ex + 38 * k)} ${f(ey - er - 30 * k)}" fill="none" stroke="${ink}" stroke-width="${f(outline)}" stroke-linecap="round"/>`;
    // the mouth: small, to one side, pressed
    const mx = mid + 10 * k, my = cy + 74 * k;
    s += `<path d="M${f(mx - 34 * k)} ${f(my + 4 * k)}q${f(11 * k)} ${f(-13 * k)} ${f(22 * k)} ${f(-3 * k)}t${f(22 * k)} ${f(-3 * k)}t${f(20 * k)} ${f(-8 * k)}" fill="none" stroke="${ink}" stroke-width="${f(outline)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (pores && !t.mono) for (const [dx, dy] of [[-104, 62], [-84, 92], [-116, 98]]) s += `<circle cx="${f(cx + dx * k)}" cy="${f(cy + dy * k)}" r="${f(5 * k)}" fill="${t.zest}"/>`;
    return s;
}

/** a folding rule: links from point to point, with joints and ticks */
export function rule(t, pts, {w = 26, outline = 9} = {}) {
    let s = '';
    const edge = t.mono ? t.line : t.line === C.chalk ? 'none' : t.line, fill = t.mono ? t.ground : t.pith, ink = t.mono ? t.line : t.face;
    for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], L = Math.hypot(x1 - x0, y1 - y0), ang = Math.atan2(y1 - y0, x1 - x0) / DEG;
        let g = `<rect x="${f(-w / 2)}" y="${f(-w / 2)}" width="${f(L + w)}" height="${w}" rx="${w / 2}" fill="${fill}" stroke="${edge}" stroke-width="${outline}"/>`;
        for (let x = 20, n = 0; x < L - 12; x += 15, n++) g += `<path d="M${f(x)} ${f(-w / 2 + outline / 2)}v${n % 5 === 0 ? w * 0.55 : w * 0.3}" stroke="${ink}" stroke-width="3.5"/>`;
        g += `<circle r="4.5" fill="${ink}"/><circle cx="${f(L)}" r="4.5" fill="${ink}"/>`;
        s += `<g transform="translate(${f(x0)} ${f(y0)}) rotate(${f(ang)})">${g}</g>`;
    }
    return s;
}
/** The whole lemon-guy, 760 × 600: one hand on the hip, the other holds a folding rule bent into a house. */
export function guy(t, {house = true} = {}) {
    const limb = t.mono ? t.line : t.line, w = 15, ground = 572;
    let s = '';
    const stroke = d => `<path d="${d}" fill="none" stroke="${limb}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
    // legs and shoes
    for (const [x, dir] of [[214, -1], [300, 1]]) {
        s += stroke(`M${x} 450L${x + dir * 6} ${ground - 14}`);
        s += `<path d="M${x + dir * 6 - dir * 16} ${ground}h${dir * 54}a20 20 0 0 0 ${-dir * 20} -24h${-dir * 34}Z" fill="${limb}" stroke="${limb}" stroke-width="6" stroke-linejoin="round"/>`;
    }
    // the arm on the hip goes behind the body, the one with the rule in front
    s += stroke('M118 318L52 372L116 418');
    if (house) {
        const x0 = 486, wd = 122, rise = Math.tan(38 * DEG) * wd, wall = 150, top = ground - 13 - wall;
        s += rule(t, [[x0, ground - 13], [x0, top], [x0 + wd, top - rise], [x0 + 2 * wd, top], [x0 + 2 * wd, ground - 13]]);
        s += guyHead(t);
        s += stroke(`M404 322L452 380L${x0 - 2} ${top + 46}`);
        s += `<circle cx="${x0}" cy="${top + 46}" r="17" fill="${t.mono ? t.ground : t.lemon}" stroke="${t.mono ? t.line : t.face}" stroke-width="9"/>`;
    } else {
        s += guyHead(t);
        s += stroke('M404 322L462 372L400 420');
    }
    return s;
}

/** 16 and 24 px: drawn again on the pixel grid, not scaled down. `g`: 16 or 24, the grid. */
export function guyTiny(t, g = 16) {
    const edge = t.mono ? t.line : t.line === C.chalk ? t.lemon : t.line, ink = t.mono ? t.line : t.face, k = g / 16;
    let s = `<path d="${leafPath([8.6 * k, 2.6 * k], [4.4 * k, 1.3 * k], 0.36)}" fill="${t.leaf}"/><path d="${lemonPath({cx: g / 2, cy: 9 * k, a: 6.2 * k, b: 5.9 * k, rot: -78, nipR: 0.17, nipL: 0.03, n: 36})}" fill="${t.mono ? 'none' : t.lemon}" stroke="${edge}" stroke-width="${g === 16 ? 1 : 1.4}"/>`;
    // every edge of the face lies on a pixel: [left eye, right eye, top of the lid, width, lid, white, pupil's width and height, mouth: x, y, width, height]
    const [l, r, y, w, lid, white, pw, ph, mx, my, mw, mh] = g === 16 ? [3, 9, 7, 4, 1, 2, 2, 1, 6, 12, 4, 1] : [5, 13, 10, 6, 2, 3, 3, 2, 9, 18, 6, 2];
    for (const x of [l, r]) s += `<rect x="${x}" y="${y + lid}" width="${w}" height="${white}" fill="${t.mono ? 'none' : t.white}"/><rect x="${x}" y="${y}" width="${w}" height="${lid}" fill="${ink}"/><rect x="${x + w - pw}" y="${y + lid}" width="${pw}" height="${ph}" fill="${ink}"/>`;
    return s + `<rect x="${mx}" y="${my}" width="${mw}" height="${mh}" fill="${ink}"/>`;
}
