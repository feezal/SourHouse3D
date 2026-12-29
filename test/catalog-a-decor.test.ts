import {expect, it} from 'vitest';
import {decor} from '../src/catalog/sets/decor.ts';
import {checkSet} from './catalog-kit.ts';

checkSet('decor', decor.filter(x => x.id !== 'picture-ledge'), {maxTriangles: 8000, slack: 0.025});
// the pictures stand higher than what they stand on
checkSet('picture ledge', decor.filter(x => x.id === 'picture-ledge'), {slack: 0.4});

it('shows the paper of a picture before its backing, however flat it is', () => {
    const type = decor.find(t => t.id === 'picture')!;
    for (const d of [type.min!.d!, type.size.d, type.max!.d!]) for (const mat of [true, false]) {
        const size = {...type.size, d}, front = new Map<string, number>(), x = 0.003, y = size.h / 2 + 0.002;
        let rim = -Infinity;
        for (const p of type.build(size, {style: 'frame', motif: 'none', mat})) {
            const {positions: q, indices} = p.mesh;
            for (let i = 0; i < indices.length; i += 3) {
                const [a, b, c] = [0, 1, 2].map(k => [0, 1, 2].map(e => q[indices[i + k]! * 3 + e]!)) as [number[], number[], number[]];
                rim = Math.max(rim, a[2]!, b[2]!, c[2]!);
                const den = (b[1]! - c[1]!) * (a[0]! - c[0]!) + (c[0]! - b[0]!) * (a[1]! - c[1]!);
                if (Math.abs(den) < 1e-9) continue;
                const s = ((b[1]! - c[1]!) * (x - c[0]!) + (c[0]! - b[0]!) * (y - c[1]!)) / den, t = ((c[1]! - a[1]!) * (x - c[0]!) + (a[0]! - c[0]!) * (y - c[1]!)) / den;
                if (s >= 0 && t >= 0 && s + t <= 1) front.set(p.slot, Math.max(front.get(p.slot) ?? -Infinity, s * a[2]! + t * b[2]! + (1 - s - t) * c[2]!));
            }
        }
        expect(front.get('paper')!, `${d} ${mat}`).toBeGreaterThan(front.get('frame')! + 0.0005);
        expect(front.get('paper')!).toBeLessThan(rim);
        if (mat) expect(front.get('paper')!).toBeGreaterThan(front.get('mat')!);
    }
});
