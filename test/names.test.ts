import {expect, test} from 'vitest';
import {namesakes, tellApart, type Named} from '../src/io/names.ts';

const when = (t: number) => `Tag ${t}`;
const h = (id: string, name: string, more: Partial<Named> = {}): Named => ({id, name, from: 'Computer', owner: 'Anna', created: 1, ...more});
const tags = (...houses: Named[]) => Object.fromEntries(tellApart(houses, when));

test('a name that is there once needs nothing beside it', () => {
    expect(tags(h('a', 'Home'), h('b', 'Gartenhaus'))).toEqual({});
});
test('two of the same name are told apart by the device they were begun on, whatever the case of the letters', () => {
    expect(tags(h('a', 'Home'), h('b', ' home', {from: 'iPhone'}), h('c', 'Gartenhaus'))).toEqual({a: 'Computer', b: 'iPhone'});
});
test('else by the person, by both, by the day, and at last by a number', () => {
    expect(tags(h('a', 'Home'), h('b', 'Home', {owner: 'Ben'}))).toEqual({a: 'Anna', b: 'Ben'});
    expect(tags(h('a', 'Home'), h('b', 'Home', {owner: 'Ben'}), h('c', 'Home', {from: 'iPhone'}))).toEqual({a: 'Anna, Computer', b: 'Ben, Computer', c: 'Anna, iPhone'});
    expect(tags(h('a', 'Home'), h('b', 'Home', {created: 2}))).toEqual({a: 'Computer, Tag 1', b: 'Computer, Tag 2'});
    expect(tags(h('b', 'Home'), h('a', 'Home'))).toEqual({a: 'Tag 1, 1', b: 'Tag 1, 2'});
});
test('without a server nobody knows a device or a person: the day tells', () => {
    const plain = {from: '', owner: ''};
    expect(tags(h('a', 'Mein Haus', plain), h('b', 'Mein Haus', {...plain, created: 2}))).toEqual({a: 'Tag 1', b: 'Tag 2'});
    // one of them is known, the other is from before that was written down
    expect(tags(h('a', 'Home', plain), h('b', 'Home', {owner: '', from: 'iPhone', created: 2}))).toEqual({a: 'Tag 1', b: 'iPhone, Tag 2'});
});
test('groups', () => {
    expect(namesakes([h('a', 'X'), h('b', 'Y'), h('c', 'x')]).map(g => g.map(x => x.id))).toEqual([['a', 'c']]);
});
