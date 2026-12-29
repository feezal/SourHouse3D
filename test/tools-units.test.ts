import {describe, expect, it} from 'vitest';
import {parseMeasure, showMeasure} from '../src/tools/units.ts';

describe('typed measures', () => {
    it.each([
        ['4,2', 4.2], ['4.2', 4.2], ['4', 4], ['420', 4.2], ['30', 0.3], ['29', 29], ['420cm', 4.2], ['420 cm', 4.2], ['4200mm', 4.2], ['35 m', 35],
        ['4m20', 4.2], ['4m5', 4.05], ['3,8+0,365', 4.165], ['4,2-11,5cm', 4.085], ['2*(1,2+0,1)', 2.6], ['10/4', 2.5], ['-1,5', -1.5], [',5', 0.5],
        ['88,5', 0.885], ['3*62,5', 187.5], ['3*62,5cm', 1.875], ['100+20', 1.2],
    ])('%s', (text, v) => expect(parseMeasure(text)).toBeCloseTo(v, 6));
    it.each(['', 'a', '4,2,1', '4+', '(3', '1/0', '4 km'])('refuses "%s"', text => expect(parseMeasure(text)).toBeNull());
    it('leaves plain numbers alone', () => {
        expect(parseMeasure('38', 'number')).toBe(38);
        expect(parseMeasure('38°', 'number')).toBe(38);
    });
    it('shows no more decimals than there are', () => {
        expect(showMeasure(4.2, 'm', 'de')).toBe('4,20');
        expect(showMeasure(0.885, 'm', 'de')).toBe('0,885');
        expect(showMeasure(90, '°', 'de')).toBe('90');
        expect(showMeasure(1.4325, 'm', 'de')).toBe('1,433');
        expect(showMeasure(1.4325, 'm', 'de', true)).toBe('1,4325');
        expect(showMeasure(4.2, 'm', 'de', true)).toBe('4,20');
    });
});
