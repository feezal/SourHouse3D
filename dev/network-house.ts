// An invented house with a network from the street to a television two switches further on, over two storeys, and a tablet that hears an access
// point. For the tests and for pictures of the flow view.
import {itemType} from '../src/catalog/index.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {r4} from '../src/geom/vec.ts';
import {openingDefaults} from '../src/geom/openings.ts';
import {addHouseBlock, addWallChain} from '../src/model/commands/index.ts';
import {emptyHome, levelOf} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Id, Item, LineEnd} from '../src/model/types.ts';
import {Fitter} from './installations-house.ts';

/** the things a film passes on its way from the street to the television */
export const FILM = ['entry', 'modem', 'router', 'switch-low', 'switch-up', 'socket', 'tv'] as const;

export function networkHouse(): HomeDoc {
    const store = new Store(emptyHome('Haus mit Netzwerk', 'Erdgeschoss'));
    store.addReconciler(reconcileRooms);
    store.update('build', d => {
        const ground = d.levels[0]!.id, N = 0.365;
        addHouseBlock(d, {x: 0, y: 0, w: 9, h: 7}, {full: 2, knee: null, roof: 'none'});
        const upper = d.levels[1]!.id, up = levelOf(d, upper)!.elevation, f = new Fitter(d), at = (item: Id, port: string): LineEnd => ({item, port});
        d.levels[1]!.name = 'Obergeschoss';
        for (const level of [ground, upper]) addWallChain(d, level, [{x: 3.2, y: 0.365}, {x: 3.2, y: 6.635}], {thickness: 0.115});
        for (const w of Object.values(d.walls)) if (Math.abs(w.a.x - 3.2) < 0.01 && Math.abs(w.b.x - 3.2) < 0.01) d.openings[`door-${w.levelId}`] = {id: `door-${w.levelId}`, wallId: w.id, pos: 5, ...openingDefaults('door')};
        const north = (id: Id, name: string, level: Id, type: string, x: number, more: Partial<Item> = {}): void => f.put(id, name, level, type, x, N + (more.d ?? itemType(type)!.size.d) / 2 + 0.001, 0, more);
        const cable = {medium: 'data', kind: 'cable', diameter: 0.0075} as const, air = {medium: 'data', kind: 'radio', diameter: 0} as const;

        // the utility room: what comes from the street, and the first switch on a sideboard
        const board = itemType('sideboard')!.size, top = board.h;
        north('board-low', 'Sideboard', ground, 'sideboard', 2.2, {w: 1.6});
        north('entry', 'Glasfaseranschluss', ground, 'line-entry', 0.7);
        north('modem', 'Glasfasermodem', ground, 'modem', 1.05);
        f.put('router', 'Router', ground, 'router', 1.75, N + 0.2, 0, {elevation: top});
        f.put('switch-low', 'Switch Technikraum', ground, 'network-switch', 2.25, N + 0.25, 0, {elevation: top});
        f.put('nas', 'Netzwerkspeicher', ground, 'nas', 2.75, N + 0.25, 0, {elevation: top});
        f.line('street', 'Anschluss zum Modem', ground, cable, at('entry', 'out'), at('modem', 'wan'), [[0.73, N + 0.018, 1.05], [1.015, N + 0.018, 1.05]]);
        f.line('wan', 'Modem zum Router', ground, cable, at('modem', 'lan1'), at('router', 'wan'), [[1.07, N + 0.013, 1], [1.8, N + 0.013, 1], [1.8, N + 0.03, r4(top + 0.02)]]);
        const jack = (id: Id, port: string) => f.place(ground, at(id, port));
        const front = (id: string, name: string, a: LineEnd, b: LineEnd, y: number): void => {
            const p = f.place(ground, a), q = f.place(ground, b);
            f.line(id, name, ground, cable, a, b, [[p.x, y, p.z], [q.x, y, p.z]]);
        };
        front('first', 'Router zum Switch', at('router', 'lan1'), at('switch-low', 'lan1'), N + 0.05);
        f.line('to-nas', 'Switch zum Speicher', ground, cable, at('switch-low', 'lan2'), at('nas', 'lan'), [[jack('switch-low', 'lan2').x, N + 0.36, jack('switch-low', 'lan2').z], [2.42, N + 0.36, jack('switch-low', 'lan2').z], [2.42, N + 0.06, jack('switch-low', 'lan2').z], [jack('nas', 'lan').x, N + 0.06, jack('nas', 'lan').z]]);

        // up in the corner of the wall, and on to the second switch
        const last = jack('switch-low', 'lan8');
        f.line('riser', 'Steigleitung', ground, cable, at('switch-low', 'lan8'), [3.1, N + 0.004, up], [[last.x, N + 0.34, last.z], [3.1, N + 0.34, last.z], [3.1, N + 0.004, last.z]]);
        north('board-up', 'Kommode', upper, 'sideboard', 2.2, {w: 1.6});
        f.put('switch-up', 'Switch Obergeschoss', upper, 'network-switch', 2.3, N + 0.25, 0, {elevation: top, params: {poe: true}});
        const first = f.place(upper, at('switch-up', 'lan8')), out = f.place(upper, at('switch-up', 'lan1'));
        f.line('riser-up', 'Steigleitung oben', upper, cable, [3.1, N + 0.004, 0], at('switch-up', 'lan8'), [[3.1, N + 0.004, first.z], [3.1, N + 0.36, first.z], [first.x, N + 0.36, first.z]]);

        // the living room: a socket low on the wall, the television over it
        north('socket', 'Netzwerkdose', upper, 'network-socket', 5.2);
        north('tv', 'Fernseher', upper, 'tv-wall', 5.9);
        f.put('sofa', 'Sofa', upper, 'sofa-3', 5.9, 4, 180);
        const dose = f.place(upper, at('socket', 'lan1')), tv = f.place(upper, at('tv', 'lan'));
        f.line('to-socket', 'Switch zur Dose', upper, cable, at('switch-up', 'lan1'), at('socket', 'lan1'), [[out.x, N + 0.4, out.z], [1.3, N + 0.4, out.z], [1.3, N - 0.02, out.z], [1.3, N - 0.02, dose.z], [dose.x, N - 0.02, dose.z]]);
        f.line('to-tv', 'Dose zum Fernseher', upper, cable, at('socket', 'lan2'), at('tv', 'lan'), [[f.place(upper, at('socket', 'lan2')).x, N + 0.03, dose.z], [tv.x, N + 0.03, dose.z], [tv.x, N + 0.03, tv.z]]);

        // the access point on the ceiling, fed by the same switch; the tablet hears it
        const room = levelOf(d, upper)!.height, size = itemType('access-point')!.size;
        f.put('wifi', 'Access-Point', upper, 'access-point', 6, 3.4, 0, {elevation: r4(room - size.h), params: {reach: 6}});
        f.put('tablet', 'Tablet', upper, 'tablet-wall', 9 - N - itemType('tablet-wall')!.size.d / 2, 5, 90);
        const two = f.place(upper, at('switch-up', 'lan2'));
        f.line('to-wifi', 'Switch zum Access-Point', upper, cable, at('switch-up', 'lan2'), at('wifi', 'uplink'), [[two.x, N + 0.44, two.z], [1.2, N + 0.44, two.z], [1.2, N + 0.004, two.z], [1.2, N + 0.004, room + 0.05], [6, N + 0.004, room + 0.05], [6, 3.4, room + 0.05]]);
        f.line('hop', 'WLAN zum Tablet', upper, air, {item: 'wifi'}, {item: 'tablet'});
    });
    return JSON.parse(JSON.stringify(store.doc)) as HomeDoc;
}
