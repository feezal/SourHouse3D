import {describe, expect, it} from 'vitest';
import {allItemTypes, itemType, sizesFor} from '../src/catalog/index.ts';
import {findItems, understand} from '../src/catalog/search.ts';

const ids = (text: string, more = {}) => findItems(allItemTypes(), {text, ...more}).map(h => h.type.id);

describe('the one search of the catalogue', () => {
    it('finds a name by its beginning and by the end of a compound, the best first', () => {
        expect(ids('tonne').slice(0, 3)).toEqual(expect.arrayContaining(['bin']));
        expect(ids('tonne')).toEqual(expect.arrayContaining(['bin', 'rain-barrel', 'bin-store', 'trash-can']));
        expect(ids('wc')[0]).toBe('toilet');
        expect(ids('sofa')[0]).toBe('sofa-2');
        expect(ids('regal')).toEqual(expect.arrayContaining(['bookcase', 'wall-shelf', 'storage-rack']));
    });
    it('does not find things by the middle of some other word', () => {
        expect(ids('pv')).not.toContain('car-van');
        expect(ids('auto')).not.toContain('coffee-machine');
        expect(ids('klo')).toContain('toilet');
        expect(ids('baum')).not.toContain('sideboard-sliding');
    });
    it('knows what things are called besides their names', () => {
        expect(ids('papierkorb')).toContain('trash-can');
        expect(ids('glotze')).toEqual(expect.arrayContaining(['tv-wall', 'tv-stand']));
        expect(ids('homeoffice')).toContain('desk');
        expect(ids('pfeiler')[0]).toBe('block');
        expect(ids('couch')).toContain('sofa-3');
        expect(ids('mid-century')).toContain('sofa-slim');
        expect(ids('Mitnahmemöbel')).toContain('cube-shelf');
    });
    it('finds things by where they hang or stand', () => {
        const wall = allItemTypes().filter(t => t.mount === 'wall').map(t => t.id), ceiling = allItemTypes().filter(t => t.mount === 'ceiling').map(t => t.id);
        expect(ids('wand')).toEqual(expect.arrayContaining(wall));
        expect(ids('decke')).toEqual(expect.arrayContaining(ceiling));
        expect(ids('draußen')).toEqual(expect.arrayContaining(['bin', 'garden-chair', 'chimney', 'tree-birch']));
        expect(ids('draußen')).not.toContain('sofa-3');
        expect(ids('lampe draußen')).toEqual(expect.arrayContaining(['lamp-outdoor-wall', 'lamp-bollard']));
        expect(ids('lampe draußen')).not.toContain('lamp-floor');
        expect(ids('bad')).toEqual(expect.arrayContaining(['toilet', 'washbasin', 'towel-radiator']));
        // what is called so comes before what only goes there
        expect(ids('wand').indexOf('wall-shelf')).toBeLessThan(ids('wand').indexOf('picture'));
    });
    it('reads a number as a measure and names the ready-made size that has it', () => {
        expect(understand('bett 180')).toEqual({words: ['bett'], measures: [1.8]});
        expect(understand('1,8 m')).toEqual({words: [], measures: [1.8]});
        expect(understand('90x200')).toEqual({words: [], measures: [0.9, 2]});
        expect(understand('regal bis 60 cm')).toEqual({words: ['regal'], measures: [], limit: 0.6});
        const beds = findItems(allItemTypes(), {text: 'bett 180'});
        expect(beds.map(h => h.type.id)).toEqual(expect.arrayContaining(['bed-double', 'bed-boxspring', 'bed-low', 'bed-single', 'bed-headboard-wide']));
        expect(beds.map(h => h.type.id)).not.toContain('bed-cot');
        const single = beds.find(h => h.type.id === 'bed-single')!;
        expect(sizesFor(single.type)[single.size!]!.label).toBe('180 × 200');
        // the bed that is 180 as it comes needs no other size
        for (const h of findItems(allItemTypes(), {text: 'regal bis 60'})) expect(Math.min(h.type.size.w, ...(h.size === undefined ? [] : [sizesFor(h.type)[h.size]!.size.w]))).toBeLessThanOrEqual(0.6);
        expect(ids('regal bis 60')).toContain('bookcase-modular');
    });
    it('takes conditions without words: for the assistant', () => {
        expect(ids('', {group: 'refuse'})).toContain('bin');
        expect(ids('', {group: 'entrance'})).toContain('doorbell');
        expect(ids('', {mount: 'ceiling', area: 'light-tech'}).every(id => itemType(id)!.mount === 'ceiling')).toBe(true);
        expect(ids('', {place: 'bath', mount: 'wall'})).toEqual(expect.arrayContaining(['bath-mirror', 'towel-rail', 'lamp-wall']));
        expect(ids('', {place: 'bath', mount: 'wall'})).not.toContain('tv-wall');
        expect(ids('', {mark: 'modern'})).toContain('table-kidney');
        expect(ids('tisch', {maxWidth: 0.6, outdoor: false}).length).toBeGreaterThan(2);
        expect(ids('', {group: 'no-such-group'})).toEqual([]);
    });
    it('finds a model from outside by its name and by the group its category gives it', () => {
        const own = {...itemType('vase')!, id: 'asset:abc', name: {de: 'Gartenzwerg', en: 'Garden gnome'}, category: 'outdoor' as const, keywords: ['zwerg']};
        expect(findItems([own], {text: 'zwerg'}).length).toBe(1);
        expect(findItems([own], {text: 'gartenmöbel'}).length).toBe(1);
        expect(findItems([own], {text: 'abc'}).length).toBe(0);
    });
});
