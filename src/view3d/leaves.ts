// How leaves and flowers of the garden look: cards with a twig cut out of one sheet (catalog/plants/atlas.ts), coloured by the finish of the plant.
import {Color, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, NoColorSpace, RGBAFormat, UnsignedByteType, type WebGLProgramParametersWithUniforms} from 'three';
import type {Sheet} from '../catalog/plants/atlas.ts';
import {WEAK} from '../app/weak.ts';
import type {SheetDone, SheetJob} from './paint-worker.ts';

/** pixels along a side; a phone gets a quarter of them */
const SIDE = WEAK ? 1024 : 2048;
let painted: Promise<Sheet | null> | null = null;
/** The sheet is the same for every view: painted once, off the main thread. */
function paintedSheet(): Promise<Sheet | null> {
    return (painted ??= new Promise(done => {
        const w = new Worker(new URL('./paint-worker.ts', import.meta.url), {type: 'module'}), end = (s: Sheet | null) => { w.terminate(); done(s); };
        w.onmessage = (e: MessageEvent<SheetDone>) => end(e.data.sheet);
        w.onerror = e => { console.error('painting the leaves failed', e.message); end(null); };
        w.postMessage({sheet: SIDE} satisfies SheetJob);
    }));
}
/** A texture of it for one renderer. `small`: for little pictures. */
export async function sheetTexture(small = false): Promise<DataTexture | null> {
    const s = await paintedSheet();
    if (!s) return null;
    const levels = s.size > 1024 && small ? s.levels.slice(1) : s.levels, side = small ? Math.min(1024, s.size) : s.size;
    const t = new DataTexture(levels[0] as Uint8Array<ArrayBuffer>, side, side, RGBAFormat, UnsignedByteType);
    // its smaller copies are painted so that a crown stays as dense from afar
    t.mipmaps = levels.map((data, i) => ({data: data as Uint8Array<ArrayBuffer>, width: side >> i, height: side >> i}));
    t.generateMipmaps = false;
    t.magFilter = LinearFilter;
    t.minFilter = LinearMipmapLinearFilter;
    t.anisotropy = 4;
    t.colorSpace = NoColorSpace;
    t.flipY = false;
    t.needsUpdate = true;
    return t;
}

function shade(s: WebGLProgramParametersWithUniforms): void {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 tint;\nvarying vec3 vTint;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
            #ifdef USE_BATCHING
                vec3 stands = batchingMatrix[3].xyz;
            #else
                vec3 stands = modelMatrix[3].xyz;
            #endif
            // no two plants are of quite the same green
            vTint = vec3(tint, fract(sin(dot(stands.xz, vec2(12.9898, 78.233))) * 43758.5453) - 0.5);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint;')
        .replace('#include <map_fragment>', `
            vec4 cut = texture2D(map, vMapUv);
            vec3 own = diffuse;
            #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
                own *= vColor.rgb;
            #endif
            float old = vTint.y + vTint.z * 0.5;
            own *= old > 0.0 ? mix(vec3(1.0), vec3(1.34, 1.16, 0.72), old) : mix(vec3(1.0), vec3(0.72, 0.86, 1.02), -old);
            vec3 other = mix(vec3(0.15, 0.1, 0.06), vec3(0.62, 0.38, 0.05), cut.b);
            float bright = cut.r * 1.992;
            diffuseColor.rgb = mix(own, other, cut.g) * bright * bright * vTint.x * (1.0 + vTint.z * 0.12);
            diffuseColor.a = cut.a;`)
        // instances bring the colour of the finish along; it is used above
        .replace('#include <color_fragment>', '')
        // a leaf seen from below is lit by the sky like the crown it belongs to
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
            #if NUM_DIR_LIGHTS > 0
                // against the sun the leaves glow
                float through = saturate(-dot(normal, directionalLights[0].direction)) * 0.3 + pow(saturate(-dot(geometryViewDir, directionalLights[0].direction)), 4.0) * 0.5;
                reflectedLight.directDiffuse += through * directionalLights[0].color * diffuseColor.rgb * vec3(0.34, 0.36, 0.12) * vTint.x;
            #endif`);
}

/** The material of all that is cut from the sheet. Nothing is seen of it until the sheet is painted: there would be squares instead of leaves. */
export function leafMaterial(color: string): MeshStandardMaterial {
    const m = new MeshStandardMaterial({color: new Color(color), roughness: 0.85, metalness: 0, side: DoubleSide, alphaTest: 0.5});
    m.alphaToCoverage = true;
    m.envMapIntensity = 0.75;
    m.visible = false;
    m.onBeforeCompile = shade;
    m.customProgramCacheKey = () => 'leaves';
    return m;
}
