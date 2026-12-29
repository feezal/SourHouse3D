import {describe, expect, it} from 'vitest';
import {formatValue, parseLength, parseNumber} from '../src/ui/parse.ts';

describe('what is typed into a measure', () => {
    it('reads comma, point and units', () => {
        expect(parseLength('4,2')).toBe(4.2);
        expect(parseLength('4.2')).toBe(4.2);
        expect(parseLength('420cm')).toBe(4.2);
        expect(parseLength('4200 mm')).toBe(4.2);
        expect(parseLength('4m20')).toBe(4.2);
        expect(parseLength('4m5')).toBe(4.5);
        expect(parseLength('0,365 m')).toBe(0.365);
    });
    it('takes a large bare number as centimetres when metres are shown', () => {
        expect(parseLength('420')).toBe(4.2);
        expect(parseLength('29')).toBe(29);
        expect(parseLength('420', 'mm')).toBe(0.42);
        expect(parseLength('36,5', 'cm')).toBe(0.365);
    });
    it('does sums', () => {
        expect(parseLength('3,8+0,365')).toBe(4.165);
        expect(parseLength('4-0,115')).toBe(3.885);
        expect(parseLength('2*1,2')).toBe(2.4);
        expect(parseLength('5/2')).toBe(2.5);
        expect(parseLength('1+2*0,5')).toBe(2);
        expect(parseLength('2 + 50cm')).toBe(2.5);
    });
    it('refuses nonsense', () => {
        expect(parseLength('')).toBeNull();
        expect(parseLength('abc')).toBeNull();
        expect(parseLength('4,2,1')).toBeNull();
        expect(parseLength('1/0')).toBeNull();
    });
    it('reads plain numbers', () => {
        expect(parseNumber('38°')).toBe(38);
        expect(parseNumber('3,5 mm')).toBe(3.5);
        expect(parseNumber('45/2')).toBe(22.5);
        expect(parseNumber('-15')).toBe(-15);
    });
    it('formats', () => {
        expect(formatValue(4.2, 'm', 'm', 'de')).toBe('4,20');
        expect(formatValue(0.365, 'm', 'm', 'de')).toBe('0,365');
        expect(formatValue(0.365, 'm', 'cm', 'de')).toBe('36,5');
        expect(formatValue(4.2, 'm', 'mm', 'en')).toBe('4200');
        expect(formatValue(38, '°', 'm', 'de')).toBe('38');
    });
});
