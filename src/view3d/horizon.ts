// A few groups of trees far out, as one sees them from an upper window: without them the world ends in a line.
import {BackSide, Color, CylinderGeometry, Mesh, ShaderMaterial} from 'three';

/** metres from the house, and as high as the picture of them reaches */
const AWAY = 150, TALL = 14;
/** trees that would fit side by side around the house; most places stay empty */
const PLACES = 210;

/** Stands on y = 0 around its origin. Not for the light, the shadows or the pointer. */
export function treeLine(): Mesh<CylinderGeometry, ShaderMaterial> {
    const m = new Mesh(new CylinderGeometry(AWAY, AWAY, TALL, 96, 1, true).translate(0, TALL / 2, 0), new ShaderMaterial({
        side: BackSide, transparent: true, depthWrite: false, toneMapped: false, uniforms: {color: {value: new Color()}},
        vertexShader: 'varying vec3 vP; varying float vEye; void main() { vP = position; vEye = cameraPosition.y - modelMatrix[3].y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform vec3 color; varying vec3 vP; varying float vEye;
            float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
            float noise(vec2 p) {
                vec2 i = floor(p), f = fract(p);
                f = f * f * (3.0 - 2.0 * f);
                return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
            }
            // how high the crown of tree i reaches at place s: a round head, a little uneven
            float crown(float i, float s, float rough) {
                float n = mod(i, ${PLACES}.0), a = hash(vec2(n, 3.0)), b = hash(vec2(n, 17.0));
                float turn = n / ${PLACES}.0 * 6.2831853;
                // they stand in groups
                if (noise(vec2(cos(turn), sin(turn)) * 4.2 + 5.0) + 0.16 * a < 0.66) return 0.0;
                float wide = 2.2 + 2.0 * b, foot = 0.5 + 0.5 * smoothstep(0.3, 3.4, vP.y), x = (s - i - 0.5 - 0.5 * (a - 0.5)) * ${(2 * Math.PI * AWAY / PLACES).toFixed(3)} / (wide * foot);
                return abs(x) >= 1.0 ? 0.0 : 3.2 + 2.6 * a + (wide * 0.95 + rough) * sqrt(1.0 - x * x) - 1.2;
            }
            void main() {
                float s = (atan(vP.z, vP.x) / 6.2831853 + 0.5) * ${PLACES}.0, i = floor(s);
                float rough = 0.9 * noise(vec2(s * 5.0, vP.y * 1.1)) - 0.4;
                // a hedge between fields, and the trees
                float top = 0.7 + 0.5 * noise(vec2(s * 1.7, 1.0));
                for (float k = -1.0; k <= 1.0; k++) top = max(top, crown(i + k, s, rough));
                float soft = max(0.15, fwidth(vP.y));
                float a = smoothstep(top + soft, top - soft, vP.y);
                // paler towards the ground, where the haze lies; and nothing for an eye high above, which would see a fence
                a *= (0.6 + 0.4 * smoothstep(0.0, 4.0, vP.y)) * (1.0 - smoothstep(8.0, 13.0, vEye));
                gl_FragColor = vec4(color * (0.9 + 0.2 * noise(vec2(s * 4.0, vP.y * 0.9))), a);
            }`,
    }));
    m.raycast = () => {};
    m.renderOrder = -4;
    m.name = 'trees far away';
    return m;
}
