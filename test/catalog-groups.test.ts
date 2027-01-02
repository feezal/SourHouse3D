import {describe, expect, it} from 'vitest';
import {builtInTypes, itemType} from '../src/catalog/index.ts';
import {AREAS, GROUPS, givenHome, groupOf, groupsOf, isOutdoor, placesNamed, placesOf, techCategory} from '../src/catalog/groups.ts';

describe('where the things of the catalogue are found', () => {
    it('gives every built-in type exactly one home', () => {
        const homeless = builtInTypes().filter(t => !givenHome(t)).map(t => t.id);
        // a new type has to be put into a group of src/catalog/groups.ts
        expect(homeless).toEqual([]);
        for (const t of builtInTypes()) expect(GROUPS.filter(g => g.ids.includes(t.id)).length, t.id).toBeLessThanOrEqual(1);
    });
    it('names only types that exist, and no guest in its own home', () => {
        for (const g of GROUPS) {
            for (const id of [...g.ids, ...g.guests]) expect(itemType(id), `${g.id}: ${id}`).toBeDefined();
            for (const id of g.guests) expect(g.ids, `${g.id}: ${id}`).not.toContain(id);
        }
    });
    it('has groups with distinct ids, a name in both languages and words to be found by', () => {
        expect(new Set(GROUPS.map(g => g.id)).size).toBe(GROUPS.length);
        for (const g of GROUPS) expect(g.name.de && g.name.en && g.words && g.places.length, g.id).toBeTruthy();
        expect(AREAS.length).toBe(8);
    });
    it('keeps every car with the cars, also one that comes later', () => {
        expect(groupOf(itemType('car-compact')!).id).toBe('cars');
        expect(groupOf({id: 'car-of-tomorrow', category: 'vehicles', mount: 'floor'}).id).toBe('cars');
    });
    it('finds a place for a model from outside by what its package says', () => {
        expect(groupOf({id: 'asset:1', category: 'lighting', mount: 'ceiling'}).id).toBe('ceiling-lights');
        expect(groupOf({id: 'asset:2', category: 'bath', mount: 'floor'}).id).toBe('bath');
        expect(placesOf({id: 'asset:2', category: 'bath', mount: 'floor'})).toEqual(['bath']);
    });
    it('reads from the name of a room what it is', () => {
        expect(placesNamed('Wohnen, Essen, Kochen')).toEqual(['living', 'dining', 'kitchen']);
        expect(placesNamed('Gäste-Bad')).toEqual(['bath']);
        expect(placesNamed('Gästebad')).toEqual(['bath']);
        expect(placesNamed('Hauswirtschaft')).toEqual(['utility']);
        expect(placesNamed('Arbeiten')).toEqual(['office']);
        expect(placesNamed('Kinderzimmer 2')).toEqual(['kids']);
        expect(placesNamed('Schlafzimmer Eltern')).toEqual(['bedroom']);
        expect(placesNamed('Diele')).toEqual(['hall']);
        expect(placesNamed('Garage')).toEqual(['garage']);
        expect(placesNamed('Terrasse')).toEqual(['terrace']);
        expect(placesNamed('Living room')).toEqual(['living']);
        // a name that says nothing is no reason to guess
        expect(placesNamed('Zimmer 3')).toEqual([]);
        expect(placesNamed('Raum 1')).toEqual([]);
        expect(placesNamed('Studio')).toEqual([]);
    });
    it('knows second homes, places and what belongs outside', () => {
        expect(groupsOf(itemType('wallbox')!).map(g => g.id)).toEqual(['parking', 'heating', 'tech-power']);
        expect(placesOf(itemType('bench')!)).toEqual(['dining', 'hall']);
        expect(isOutdoor(itemType('bin')!)).toBe(true);
        expect(isOutdoor(itemType('sofa-3')!)).toBe(false);
    });
    it('knows what belongs to the building services, and to which category', () => {
        expect(['meter-cabinet', 'inverter', 'battery', 'heat-pump-indoor', 'router'].map(techCategory)).toEqual(['power', 'power', 'power', 'heating', 'data']);
        expect(['service-head', 'valve', 'gas-boiler', 'ventilation-unit'].map(techCategory)).toEqual(['power', 'water', 'heating', 'air']);
        // they are still found where they were
        expect(groupsOf(itemType('battery')!).map(g => g.id)).toEqual(['tech-power', 'heating']);
        expect(groupsOf(itemType('router')!).map(g => g.id)).toEqual(['tech-network', 'media']);
        // what belongs to its room is no part of them
        expect(['socket', 'radiator', 'solar-panels', 'solar-thermal', 'heat-pump', 'sofa-3', 'asset:1'].map(techCategory)).toEqual([null, null, null, null, null, null, null]);
    });
});
