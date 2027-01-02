// What a thing is called, wherever it is named: at the head of the inspector and of its menu.
import {groupOf} from '../catalog/groups.ts';
import {lineKindName} from '../catalog/tech.ts';
import {isFolding} from '../geom/folding-stair.ts';
import {isSloped} from '../geom/slope.ts';
import {calledAs, itemType} from '../catalog/index.ts';
import {language, t, tx} from '../i18n/index.ts';
import {isContour, outerSide, plainWalls} from '../model/commands/index.ts';
import {dormerWindows, windowInDormer} from '../model/doc.ts';
import {entityOf} from '../model/store.ts';
import type {EntityRef, HomeDoc} from '../model/types.ts';

export function titleOf(doc: HomeDoc, ref: EntityRef): {icon: string; kind: string; name: string} {
    const e = (entityOf(doc, ref) ?? {}) as {name?: string};
    switch (ref.kind) {
        case 'opening': {
            const o = doc.openings[ref.id]!;
            return {icon: o.kind === 'window' ? 'window' : 'opening', kind: t(`ui.insp.kind.${o.kind}`), name: e.name ?? t(o.type === 'window' ? 'ui.insp.kind.window' : `ui.kind.${o.type}`)};
        }
        case 'item': {
            const type = itemType(doc.items[ref.id]!.type);
            return {icon: type?.category === 'plants' ? 'tree' : type?.category === 'lighting' ? 'sun' : 'item', kind: type ? tx(groupOf(type).name) : t('ui.insp.kind.item'), name: e.name ?? (type ? tx(calledAs(type, doc.items[ref.id]!.params)) : t('ui.insp.kind.item'))};
        }
        case 'zone': { const ramp = isSloped(doc.zones[ref.id]!) && doc.zones[ref.id]!.lie !== 'level'; return {icon: ramp ? 'ramp' : doc.zones[ref.id]!.raised ? 'raised-bed' : doc.zones[ref.id]!.stepping ? 'stepping-stones' : doc.zones[ref.id]!.shape?.kind === 'path' ? 'garden-path' : 'outside', kind: t(ramp ? 'ui.insp.kind.ramp' : 'ui.insp.kind.zone'), name: e.name ?? t(`ui.kind.${doc.zones[ref.id]!.kind}`)}; }
        case 'barrier': if (doc.barriers[ref.id]!.kind === 'wall') return {icon: doc.barriers[ref.id]!.cap === 'wood' ? 'seat-wall' : 'garden-wall', kind: t('ui.kind.wall'), name: e.name ?? t(doc.barriers[ref.id]!.cap === 'wood' ? 'ui.kind.seat-wall' : 'ui.kind.wall')};
            return {icon: 'fence', kind: t('ui.insp.kind.barrier'), name: e.name ?? t(`ui.kind.${doc.barriers[ref.id]!.kind}`)};
        case 'spot': return {icon: 'height-spot', kind: t('ui.insp.kind.spot'), name: e.name ?? t('ui.insp.kind.spot')};
        case 'landline': { const l = doc.landlines[ref.id]!, kind = t(l.level && l.closed ? 'ui.insp.kind.pad' : isContour(l) ? 'ui.insp.kind.contour' : 'ui.insp.kind.landline'); return {icon: 'terrain', kind, name: e.name ?? kind}; }
        case 'line': { const l = doc.lines[ref.id]!; return {icon: 'pipes', kind: t('ui.insp.kind.line'), name: e.name ?? tx(lineKindName(l))}; }
        case 'wall': {
            const w = doc.walls[ref.id]!, walls = plainWalls(doc, w.levelId);
            const outer = outerSide(walls, walls.find(x => x.id === w.id) ?? w);
            const sort = outer ? 'wall-outer' : w.thickness < 0.13 ? 'wall-inner' : w.thickness > 0.2 ? 'wall-24' : 'wall-175';
            const cm = (w.thickness * 100).toLocaleString(language(), {maximumFractionDigits: 1});
            return {icon: 'wall', kind: t('ui.insp.kind.wall'), name: e.name ?? `${t(`ui.kind.${sort}`)} ${cm}`};
        }
        case 'stair': {
            if (doc.stairs[ref.id]!.garden) return {icon: 'garden-steps', kind: t('ui.kind.garden-steps'), name: e.name ?? t('ui.kind.garden-steps')};
            const folding = isFolding(doc.stairs[ref.id]!), kind = t(folding ? 'ui.kind.stair-folding' : 'ui.insp.kind.stair');
            return {icon: folding ? 'stair-folding' : 'stair', kind, name: e.name ?? kind};
        }
        case 'roofWindow': {
            const hatch = doc.roofWindows[ref.id]!.type === 'hatch', kind = t(hatch ? 'ui.kind.roofhatch' : 'ui.insp.kind.roofWindow');
            return {icon: hatch ? 'roofhatch' : 'roofwindow', kind, name: e.name ?? kind};
        }
        case 'dormerWindow': {
            const x = windowInDormer(doc, ref.id);
            return {icon: 'window', kind: t('ui.insp.kind.dormerWindow'), name: x && dormerWindows(x.dormer).length > 1 ? t('ui.insp.dormer.window', {n: x.index + 1}) : t('ui.insp.kind.window')};
        }
        case 'room': if (doc.rooms[ref.id]?.terrace) return {icon: 'roof-terrace', kind: t(doc.rooms[ref.id]!.terrace!.dormerId ? 'ui.insp.terrace.loggia' : 'ui.insp.terrace'), name: e.name ?? ''};
        // falls through
        default: {
            if (ref.kind === 'dormer' && doc.dormers[ref.id]?.kind === 'cut') return {icon: 'roof-cut', kind: t('ui.insp.dormer.cut'), name: e.name ?? t('ui.insp.dormer.cut')};
            const icon = {wall: 'wall', room: 'room', roof: 'roof', dormer: 'dormer', dimension: 'measure', underlay: 'plan'}[ref.kind];
            return {icon, kind: t(`ui.insp.kind.${ref.kind}`), name: e.name ?? t(`ui.insp.kind.${ref.kind}`)};
        }
    }
}
