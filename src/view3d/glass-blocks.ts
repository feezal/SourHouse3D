// Glass blocks as they look: hollow boxes one sees the inside of, with the light of the other side in them. Nothing behind them is drawn
// a second time and nothing is refracted for real: for each pixel the ray is bent at the face and followed through one block to its
// side or its back. What lies behind that is the sky and the ground in broad strokes, or what light the room gives.
import {Color, Vector3, type MeshStandardMaterial, type Scene} from 'three';
import type {BlockFace} from '../build/types.ts';
import {BLOCK_DEPTH} from '../geom/glass-blocks.ts';

/** What the stage knows of the light outside, whatever the light in the room is (`scene.userData.outside`). */
export interface Outside { zenith: Color; horizon: Color; ground: Color; /** to the sun */ sun: Vector3; /** its light */ light: Color }

/** `through`: how much of what is really behind one sees; `waves`: how far they bend the ray; `mist`: how much of the inside is lost in the glass */
const LOOKS = {clear: {through: 0.26, waves: 0.2, mist: 0}, wavy: {through: 0.1, waves: 1, mist: 0.12}, frosted: {through: 0.02, waves: 0.12, mist: 0.75}};
const BEHIND = {sky: 0, room: 1, next: 2};

const HEAD = /* glsl */`
varying vec2 vBlock;
varying vec3 vPlace;
varying vec3 vOut;
uniform vec2 blockSize;
uniform vec3 blockTint;
uniform vec3 outZenith, outHorizon, outGround, outSun, outLight;
uniform float waves, mist, through;
// one mould for all blocks, laid in one of four ways round
vec2 swell(vec2 p, vec2 cell, out float curve) {
    float turn = floor(4.0 * fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453));
    vec2 flip = vec2(mod(turn, 2.0) * 2.0 - 1.0, floor(turn / 2.0) * 2.0 - 1.0), q = p * flip * 66.0;
    q += 0.9 * vec2(sin(q.y * 0.62 + 1.3), sin(q.x * 0.55 + 4.1));
    vec2 g = vec2(0.0);
    curve = 0.0;
    vec4 w;
    w = vec4(0.95, 0.42, 0.4, 0.55); g += w.xy * w.w * cos(dot(q, w.xy) + w.z); curve -= w.w * dot(w.xy, w.xy) * sin(dot(q, w.xy) + w.z);
    w = vec4(-0.5, 1.02, 2.1, 0.5); g += w.xy * w.w * cos(dot(q, w.xy) + w.z); curve -= w.w * dot(w.xy, w.xy) * sin(dot(q, w.xy) + w.z);
    w = vec4(1.35, -0.85, 5.2, 0.22); g += w.xy * w.w * cos(dot(q, w.xy) + w.z); curve -= w.w * dot(w.xy, w.xy) * sin(dot(q, w.xy) + w.z);
    w = vec4(0.7, 1.75, 3.6, 0.16); g += w.xy * w.w * cos(dot(q, w.xy) + w.z); curve -= w.w * dot(w.xy, w.xy) * sin(dot(q, w.xy) + w.z);
    return g * flip;
}
vec3 outdoors(float up) { return mix(outGround * 0.8, mix(outHorizon, outZenith, smoothstep(0.05, 0.9, up)), smoothstep(-0.22, 0.16, up)); }
`;
const INSIDE = /* glsl */`
{
    vec2 cell = floor(vBlock), p = (fract(vBlock) - 0.5) * blockSize, halfSize = 0.5 * blockSize;
    // from afar a block is a few pixels, and the waves would only flicker
    float px = max(length(dFdx(vPlace)), length(dFdy(vPlace))), near = 1.0 - smoothstep(0.006, 0.028, px);
    vec3 N = normalize(vec3(vOut.x, 0.0, vOut.z)), R = normalize(vec3(N.z, 0.0, -N.x)), see = normalize(vPlace - cameraPosition);
    vec3 d = vec3(dot(see, R), see.y, max(0.08, -dot(see, N)));
    float c1, c2;
    vec2 g1 = swell(p, cell, c1) * waves * near;
    vec2 s = d.xy / 1.5 - g1 * 0.16;
    s /= sqrt(max(0.2, 1.0 - dot(s, s)));
    // the hollow in it: the glass is a good centimetre thick at the sides
    vec2 room = halfSize - 0.013, at = clamp(p, -room, room), end = at + s * ${(BLOCK_DEPTH - 0.02).toFixed(3)};
    vec2 over = max(abs(end) - room, 0.0) / max(abs(s) * ${(BLOCK_DEPTH - 0.02).toFixed(3)}, 1e-4);
    float missed = clamp(max(over.x, over.y), 0.0, 1.0), soft = 0.02 + 0.5 * mist;
    float onSide = smoothstep(0.0, 0.05 + soft, missed), deep = 1.0 - missed;
    vec2 g2 = swell(clamp(end, -room, room) * vec2(-1.0, 1.0) + 0.031, cell + 7.0, c2) * waves * near;
    // the solid rim: light runs along in it, so it is the darker, greener line around each block
    vec2 e = halfSize - abs(p);
    float side = min(e.x, e.y), rim = 1.0 - smoothstep(0.009, 0.015 + px, side), corner = length(max(vec2(0.014) - e, 0.0)) - 0.014;
    float up = d.y - g2.y * 0.2 - g1.y * 0.12, lens = 1.0 + clamp((c1 + c2) * 0.16 * waves * near, -0.38, 0.5);
    vec3 tint = blockTint, thick = tint * tint * tint;
    vec3 back = tint * lens;
    float line = (1.0 - smoothstep(0.0, 0.0035 + px, abs(side - 0.0135))) * near;
    // the sides of the hollow are lit from behind, and the more the nearer to the back
    vec3 sides = thick * (0.26 + 0.5 * deep * deep), glassy = mix(back, sides, onSide * (1.0 - 0.4 * mist));
    glassy = mix(glassy, thick * 0.42, rim * 0.85) + tint * line * 0.16;
    #if BEHIND == 0
        float sunny = max(0.0, dot(outSun, -N));
        vec3 light = mix(outdoors(up), 0.5 * (outdoors(0.35) + outdoors(-0.1)), mist) * 0.92 + outLight * sunny * (0.2 + 0.25 * mist);
        totalEmissiveRadiance = glassy * light;
        diffuseColor.rgb = tint * 0.12;
    #elif BEHIND == 1
        // from outside a room is dark: one sees the glass itself, and with the lamps on their light in it
        diffuseColor.rgb = mix(glassy * 0.34, tint * 0.5, mist);
        totalEmissiveRadiance *= glassy * (0.75 + 0.35 * smoothstep(0.6, -0.4, up));
    #else
        diffuseColor.rgb = mix(glassy * 0.78, tint * 0.8, mist * 0.7);
        totalEmissiveRadiance *= glassy * 0.3;
    #endif
    diffuseColor.a *= 1.0 - through * near * (1.0 - onSide) * (1.0 - rim);
    // the corners are round: there one sees the mortar
    diffuseColor.a *= 1.0 - smoothstep(-0.5 * px, 0.5 * px + 0.0003, corner);
    normal = normalize(normal + (viewMatrix * vec4(R * g1.x + vec3(0.0, g1.y, 0.0), 0.0)).xyz * 0.12);
}
`;

export function glassBlocks(m: MeshStandardMaterial, face: BlockFace, tint: string): void {
    const look = LOOKS[face.pattern], black = () => ({value: new Color(0.5, 0.5, 0.5)});
    const u = {
        blockSize: {value: [...face.size]}, blockTint: {value: new Color(tint)}, waves: {value: look.waves}, mist: {value: look.mist}, through: {value: look.through},
        outZenith: black(), outHorizon: black(), outGround: black(), outLight: {value: new Color(0, 0, 0)}, outSun: {value: new Vector3(0, 1, 0)},
    };
    m.opacity = 1;
    // smoother, and the sun breaks into single glaring pixels on the waves
    m.roughness = {clear: 0.08, wavy: 0.2, frosted: 0.5}[face.pattern];
    m.defines = {...m.defines, BEHIND: BEHIND[face.behind]};
    m.onBeforeRender = (_r, scene: Scene) => {
        const o = scene.userData.outside as Outside | undefined;
        if (!o) return;
        u.outZenith.value.copy(o.zenith);
        u.outHorizon.value.copy(o.horizon);
        u.outGround.value.copy(o.ground);
        u.outLight.value.copy(o.light);
        u.outSun.value.copy(o.sun);
    };
    m.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, u);
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vBlock;\nvarying vec3 vPlace;\nvarying vec3 vOut;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBlock = uv;\nvPlace = (modelMatrix * vec4(position, 1.0)).xyz;\nvOut = mat3(modelMatrix) * normal;');
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${INSIDE}`);
    };
    m.customProgramCacheKey = () => `blocks${BEHIND[face.behind]}`;
}
