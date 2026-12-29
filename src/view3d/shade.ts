// A thin shade with the light on: paper is bright and warm where a bulb is near behind it and pale between the bulbs, and every
// crease shows. Worked out for each pixel from the bulbs' places, so the shade itself may be four plain faces.
import {Color, Vector3, type MeshStandardMaterial} from 'three';
import type {Gleam} from '../catalog/types.ts';
import type {V3} from '../geom/mesh.ts';

/** `paper`: the shade's colour, which the light takes on */
export function shineThrough(m: MeshStandardMaterial, bulbs: readonly V3[], paper: string): void {
    const c = new Color(paper), n = bulbs.length;
    m.onBeforeCompile = shader => {
        shader.uniforms.bulbs = {value: bulbs.map(b => new Vector3(...b))};
        shader.uniforms.paper = {value: Math.max(c.r, c.g, c.b, 0.02)};
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOwn;\nvarying vec3 vFace;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = position;\nvFace = normal;');
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vOwn;\nvarying vec3 vFace;\nuniform vec3 bulbs[${n}];\nuniform float paper;`)
            .replace('#include <emissivemap_fragment>', /* glsl */`
            #include <emissivemap_fragment>
            {
                float near = 0.0;
                for (int i = 0; i < ${n}; i++) {
                    vec3 d = vOwn - bulbs[i];
                    // softened: the bulb is no point, and paper scatters; light that comes at a slant gets through less, so edges stay edges
                    near += (0.25 + 0.75 * abs(dot(d, normalize(vFace))) / (length(d) + 0.001)) / (1.0 + dot(d, d) / 0.012);
                }
                float k = near * near / (0.3 + near);
                vec3 through = diffuseColor.rgb / paper;
                // what the paper inside throws to and fro makes the rest pale, not brown: white paper stays white there
                float all = dot(totalEmissiveRadiance, vec3(0.3, 0.59, 0.11));
                totalEmissiveRadiance = (totalEmissiveRadiance * pow(vec3(k), vec3(0.95, 1.05, 1.25)) * vec3(1.0, 0.95, 0.68) + all * 0.05 * vec3(1.0, 0.94, 0.84)) * pow(through, vec3(1.4));
            }`);
    };
    m.customProgramCacheKey = () => `shade${n}`;
}

/** Boughs near small flames: each lights up what is close around it, in the colour of the thing itself. No real lights, so there may be many. */
export function gleaming(m: MeshStandardMaterial, {at, reach, color, power}: Gleam & {color: string; power: number}): void {
    const n = at.length;
    m.onBeforeCompile = shader => {
        shader.uniforms.flames = {value: at.map(p => new Vector3(...p))};
        shader.uniforms.reach2 = {value: reach * reach};
        shader.uniforms.gleam = {value: new Color(color).multiplyScalar(power)};
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOwn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = position;');
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vOwn;\nuniform vec3 flames[${n}];\nuniform vec3 gleam;\nuniform float reach2;`)
            .replace('#include <emissivemap_fragment>', /* glsl */`
            #include <emissivemap_fragment>
            {
                float near = 0.0;
                for (int i = 0; i < ${n}; i++) {
                    vec3 d = vOwn - flames[i];
                    float q = 1.0 + dot(d, d) / reach2;
                    near += 1.0 / (q * q);
                }
                totalEmissiveRadiance += diffuseColor.rgb * gleam * min(near, 1.4) * 2.5;
            }`);
    };
    m.customProgramCacheKey = () => `gleam${n}`;
}
