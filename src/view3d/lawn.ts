// Grass in the picture. The lawn is the background of everything: lighter and quieter than the painted blades, the same green around the
// house as in a lawn that was drawn, and a calm meadow further out.
import type {WebGLProgramParametersWithUniforms} from 'three';

/** GLSL: the painted grass → the grass of the picture */
export const LAWN = `vec3 lawn(vec3 c) { return mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 0.78) * 1.5; }`;

/** For grass that lies as a zone, on a roof garden, anywhere. */
export function lawnShader(shader: WebGLProgramParametersWithUniforms): void {
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${LAWN}`)
        .replace('#include <map_fragment>', '#include <map_fragment>\n#ifdef USE_MAP\ndiffuseColor.rgb = lawn(diffuseColor.rgb);\n#endif');
}
