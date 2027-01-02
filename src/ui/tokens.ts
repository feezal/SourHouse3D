// The design tokens. Same steps and names as feezal's editor chrome (space, radius, font, colour roles), prefix --sh-.
// Components use these variables only: no literal colours, sizes or shadows.
import {css} from 'lit';

export const tokens = css`
:root {
    --sh-space-0: 2px; --sh-space-1: 4px; --sh-space-2: 8px; --sh-space-3: 12px; --sh-space-4: 16px; --sh-space-5: 24px; --sh-space-6: 32px;
    --sh-radius-xs: 2px; --sh-radius-sm: 4px; --sh-radius-md: 8px; --sh-radius-lg: 12px; --sh-radius-full: 999px;
    /* the system's own face: none is shipped, so none is promised */
    --sh-font: system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif;
    --sh-font-xs: 11px; --sh-font-sm: 12px; --sh-font-md: 13px; --sh-font-lg: 14px; --sh-font-xl: 16px;
    --sh-control-sm: 24px; --sh-control-md: 32px; --sh-control-lg: 40px; --sh-touch: 44px; --sh-bar: 48px;
    --sh-surface: #ffffff; --sh-surface-sub: #f5f5f4; --sh-canvas: #eeeeec;
    --sh-border: #e4e4e7; --sh-border-strong: #c8c8cc;
    --sh-text: #27272a; --sh-text-muted: #63636b;
    --sh-hover: rgba(0, 0, 0, 0.06); --sh-active: rgba(0, 0, 0, 0.12);
    --sh-primary: #0284c7; --sh-primary-fill: #0369a1; --sh-primary-fill-hover: #075985; --sh-on-primary: #ffffff;
    /* the accent as text: the accent itself is too light for small type on white (4.1 : 1), this one reads (5.9 : 1) */
    --sh-primary-text: #0369a1; --sh-tip: #27272a; --sh-on-tip: #ffffff; --sh-primary-soft: rgba(2, 132, 199, 0.12);
    --sh-guide: #db2777; --sh-danger: #c62828; --sh-cut: #c05a12; --sh-fill: #2c70bf; --sh-success: #15803d;
    --sh-shadow-1: 0 1px 3px rgba(0, 0, 0, 0.16); --sh-shadow-2: 0 4px 16px rgba(0, 0, 0, 0.14); --sh-shadow-3: 0 16px 40px rgba(0, 0, 0, 0.24);
    --sh-duration: 140ms; --sh-ease: cubic-bezier(0.2, 0, 0, 1);
    /* measures: the same face as the rest (a second family looked foreign), set tabular where it is used */
    --sh-font-mono: var(--sh-font);
    --sh-rail: 68px; --sh-panel: 288px; --sh-status: 28px;
    /* what is deactivated, on the plan and in the panel: no other thing there is violet */
    --sh-off: #7c3aed;
    /* what runs in pipes and cables, on the plan and in the flow view; each reads on the plan's paper (3 : 1 at least) */
    --sh-medium-power: #c2570c; --sh-medium-water: #1d6fd1; --sh-medium-garden: #2e7d32; --sh-medium-gas: #927300; --sh-medium-heat: #d12c2c; --sh-medium-data: #8e3bd0; --sh-medium-air: #587590;
    --sh-warn: #b45309; --sh-focus: 0 0 0 2px var(--sh-surface), 0 0 0 4px var(--sh-primary);
    --sh-glass: rgba(255, 255, 255, 0.86); --sh-scrim: rgba(24, 24, 27, 0.32);
    /* the daylight slider: night, dawn, noon */
    --sh-sky-night: #1e2a4a; --sh-sky-dawn: #f0a45d; --sh-sky-day: #8fd0f5;
    /* a scanned plan on the drawing: dark lines on light paper, the other way round in the dark */
    --sh-picture-blend: multiply; --sh-picture-filter: none;
}
:root[data-theme='dark'] {
    --sh-surface: #2a2a2c; --sh-surface-sub: #222224; --sh-canvas: #19191b;
    --sh-border: #3b3b3e; --sh-border-strong: #55555a;
    --sh-text: rgba(255, 255, 255, 0.88); --sh-text-muted: rgba(255, 255, 255, 0.55);
    --sh-hover: rgba(255, 255, 255, 0.08); --sh-active: rgba(255, 255, 255, 0.16);
    --sh-primary: #38bdf8; --sh-primary-fill: #0369a1; --sh-primary-fill-hover: #0284c7; --sh-primary-text: #38bdf8; --sh-tip: #f4f4f5; --sh-on-tip: #18181b; --sh-primary-soft: rgba(56, 189, 248, 0.18);
    --sh-guide: #f472b6; --sh-danger: #ef5350; --sh-cut: #f0924a; --sh-fill: #6ba9ec; --sh-success: #4ade80;
    --sh-off: #a78bfa;
    --sh-medium-power: #fb923c; --sh-medium-water: #60a5fa; --sh-medium-garden: #5fc46a; --sh-medium-gas: #eac12c; --sh-medium-heat: #f87171; --sh-medium-data: #c084fc; --sh-medium-air: #9db4c8;
    --sh-warn: #fbbf24; --sh-glass: rgba(42, 42, 44, 0.86); --sh-scrim: rgba(0, 0, 0, 0.5);
    --sh-picture-blend: screen; --sh-picture-filter: invert(1) hue-rotate(180deg);
    --sh-shadow-1: 0 1px 3px rgba(0, 0, 0, 0.5); --sh-shadow-2: 0 4px 16px rgba(0, 0, 0, 0.45); --sh-shadow-3: 0 16px 40px rgba(0, 0, 0, 0.6);
}
@media (max-width: 720px) { :root { --sh-rail: 48px; --sh-bar: 44px; } }
@media (prefers-reduced-motion: reduce) { :root { --sh-duration: 0ms; } }
html, body { margin: 0; height: 100%; overflow: hidden; background: var(--sh-canvas); color: var(--sh-text); font: 400 var(--sh-font-md) / 1.4 var(--sh-font); }
`;

if (typeof document !== 'undefined' && !document.querySelector('#sh-tokens')) {
    const el = document.createElement('style');
    el.id = 'sh-tokens';
    el.textContent = tokens.cssText;
    document.head.append(el);
}
