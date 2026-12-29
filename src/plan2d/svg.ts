// Strings for SVG.
import type {Pt} from '../model/types.ts';

/** 0.1 mm is enough for the plan, 0.01 px for the screen */
export const n = (v: number): string => String(Math.round(v * 1e4) / 1e4 + 0);
export const n2 = (v: number): string => String(Math.round(v * 100) / 100 + 0);

export function path(points: readonly Pt[], closed = true): string {
    if (!points.length) return '';
    let d = `M${n(points[0]!.x)} ${n(points[0]!.y)}`;
    for (let i = 1; i < points.length; i++) d += `L${n(points[i]!.x)} ${n(points[i]!.y)}`;
    return closed ? `${d}Z` : d;
}
export const seg = (a: Pt, b: Pt): string => `M${n(a.x)} ${n(a.y)}L${n(b.x)} ${n(b.y)}`;
export const esc = (s: string): string => s.replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]!);
