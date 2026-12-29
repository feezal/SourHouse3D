import {strToU8} from 'fflate';
import {afterEach, beforeEach, expect, test} from 'vitest';
import {allItemTypes, itemType, registerItemType, unregisterItemType} from '../src/catalog/index.ts';
import {carryModels, newerOf, offeredTypes, setInstalled} from '../src/catalog/installed.ts';
import {contentId} from '../src/io/content-id.ts';
import {deeds, type There} from '../src/io/models/shared.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {Asset, Item} from '../src/model/types.ts';
import {openPackage, writePackage} from '../src/packages/file.ts';
import type {PackageDef} from '../src/packages/format.ts';
import {pieceOf, typeOf} from '../src/packages/type.ts';
import {provider} from './oidc-kit.ts';
import {backend, withLogin, type Backend} from './server-kit.ts';

const def = (id: string, version = '1.0.0', width = 500): PackageDef => openPackage(strToU8(JSON.stringify({
    format: 'sourhouse-models/1', id, version, author: 'A', license: 'CC0-1.0', models: [{
        id: 'box', name: 'Box', category: 'storage', size: {width, depth: 400, height: 300}, surfaces: [{id: 'body', name: 'Body', material: 'wood'}], shapes: [{shape: 'box', surface: 'body', size: ['width', 'height', 'depth']}],
    }],
}))).pack!;
const bytesOf = (p: PackageDef) => writePackage(p);
const install = (p: PackageDef): Asset => {
    const piece = pieceOf(p, p.models[0]!, new Map());
    registerItemType(typeOf(piece, null));
    return piece.asset;
};

let done: (() => unknown)[] = [];
beforeEach(() => setInstalled([]));
afterEach(async () => {
    for (const d of done.toReversed()) await d();
    done = [];
    for (const t of allItemTypes()) if (t.id.startsWith('asset:')) unregisterItemType(t.id);
});

const put = (s: Store, id: string, type: string): void => s.update('put', d => {
    d.items[id] = {id, levelId: d.levels[0]!.id, type, x: 0, y: 0, rotation: 0, elevation: 0, w: 0.5, d: 0.4, h: 0.3} as Item;
});
test('a house takes a piece with its first use, keeps it without the package, and lets it go with its last', () => {
    const s = new Store(emptyHome('x'));
    s.addReconciler(carryModels);
    const a = install(def('boxes')), type = `asset:${a.id}`;
    expect(offeredTypes(s.doc).some(t => t.id === type)).toBe(false);
    setInstalled([a]);
    expect(offeredTypes(s.doc).some(t => t.id === type)).toBe(true);
    put(s, 'item-1', type);
    expect(s.doc.assets[a.id]).toEqual(a);
    s.update('away', d => void delete d.items['item-1']);
    expect(s.doc.assets).toEqual({});
    s.undo();
    expect(s.doc.assets[a.id]).toBeDefined();
    // the package is removed: the house does not change, and goes on offering it
    setInstalled([]);
    s.update('name', d => void (d.name = 'y'));
    expect(s.doc.assets[a.id]).toBeDefined();
    expect(offeredTypes(s.doc).some(t => t.id === type)).toBe(true);
    s.update('away', d => void delete d.items['item-1']);
    expect(s.doc.assets[a.id]).toBeDefined();
});
test('a newer version is offered in the place of the old one, and changes nothing by itself', () => {
    const s = new Store(emptyHome('x'));
    s.addReconciler(carryModels);
    const one = install(def('boxes')), two = install(def('boxes', '1.1.0', 600));
    setInstalled([one]);
    put(s, 'item-1', `asset:${one.id}`);
    const before = s.doc;
    setInstalled([two]);
    expect(s.doc).toBe(before);
    expect(newerOf(s.doc, `asset:${one.id}`)?.id).toBe(`asset:${two.id}`);
    expect(newerOf(s.doc, `asset:${two.id}`)).toBeUndefined();
    expect(offeredTypes(s.doc).filter(t => t.id.startsWith('asset:')).map(t => t.id)).toEqual([`asset:${two.id}`]);
    expect(itemType(`asset:${one.id}`)).toBeDefined();
    s.update('take', d => void (d.items['item-1']!.type = `asset:${two.id}`));
    expect(Object.keys(s.doc.assets)).toEqual([two.id]);
});

test('two devices come to the same list, whoever changed what', () => {
    const here = (id: string, file: string, shared: string, version = '1.0.0') => ({id, file, shared, pack: {...def('x', version), id}}), there = (id: string, file: string, version = '1.0.0', gone = false): There => ({id, file, version, gone});
    const none = new Map<string, string>(), what = (...a: Parameters<typeof deeds>) => deeds(...a).map(d => `${d.do} ${d.id}`);
    expect(what([here('a', 'f1', '')], none, [])).toEqual(['send a']);
    expect(what([], none, [there('a', 'f1')])).toEqual(['fetch a']);
    expect(what([here('a', 'f1', 'f1')], none, [there('a', 'f1')])).toEqual(['same a']);
    expect(what([here('a', 'f1', 'f1')], none, [there('a', 'f2')])).toEqual(['fetch a']);
    expect(what([here('a', 'f2', 'f1')], none, [there('a', 'f1')])).toEqual(['send a']);
    // both changed it: the newer version, and of equals the server's
    expect(what([here('a', 'f2', 'f1', '2.0.0')], none, [there('a', 'f3', '1.5.0')])).toEqual(['send a']);
    expect(what([here('a', 'f2', 'f1')], none, [there('a', 'f3')])).toEqual(['fetch a']);
    // removed there, removed here, removed here while another device brought a newer one
    expect(what([here('a', 'f1', 'f1')], none, [there('a', 'f1', '1.0.0', true)])).toEqual(['remove-here a']);
    expect(what([here('a', 'f2', '')], none, [there('a', 'f1', '1.0.0', true)])).toEqual(['send a']);
    expect(what([], new Map([['a', 'f1']]), [there('a', 'f1')])).toEqual(['remove-there a']);
    expect(what([], new Map([['a', 'f1']]), [there('a', 'f2')])).toEqual(['fetch a']);
    expect(what([], new Map([['a', 'f1']]), [there('a', 'f1', '1.0.0', true)])).toEqual(['forget a']);
    // a server that was begun anew takes nothing away
    expect(what([here('a', 'f1', 'f1')], none, [])).toEqual(['send a']);
});

const ask = (b: Backend, path = '', init: RequestInit = {}) => fetch(`${b.url}/api/models${path}`, {...init, headers: {'x-sourhouse': '1', ...init.headers as Record<string, string>}});
test('the server keeps packages, and only what is one', async () => {
    const b = await backend({SH_OPEN: 'yes'});
    done.push(() => b.stop());
    expect(await (await ask(b)).json()).toEqual({models: []});
    const one = bytesOf(def('boxes')), two = bytesOf(def('boxes', '1.1.0', 600)), id = contentId(one);
    expect((await ask(b, '/boxes', {method: 'PUT', body: one})).status).toBe(200);
    const list = (await (await ask(b)).json()) as {models: There[]};
    expect(list.models).toMatchObject([{id: 'boxes', file: id, version: '1.0.0'}]);
    expect(new Uint8Array(await (await ask(b, '/boxes')).arrayBuffer())).toEqual(one);
    // who does not know what is there may not write over it
    expect((await ask(b, '/boxes', {method: 'PUT', body: two})).status).toBe(409);
    expect((await ask(b, '/boxes', {method: 'PUT', body: two, headers: {'x-replaces': id}})).status).toBe(200);
    for (const [path, body] of [['/other', one], ['/boxes', strToU8('{"format": 1}')], ['/boxes', new Uint8Array(100)]] as const) expect((await ask(b, path, {method: 'PUT', body})).status).toBe(400);
    for (const path of ['/../key', '/..%2fkey', '/index.json', '/Boxes', '/a--b']) expect((await ask(b, path)).status, path).toBe(404);
    expect((await fetch(`${b.url}/api/models`)).status).toBe(403);
    expect((await ask(b, '/boxes', {method: 'DELETE', headers: {'x-replaces': id}})).status).toBe(409);
    expect((await ask(b, '/boxes', {method: 'DELETE', headers: {'x-replaces': contentId(two)}})).status).toBe(200);
    expect((await ask(b, '/boxes')).status).toBe(404);
    // the other devices hear that it is gone
    expect(((await (await ask(b)).json()) as {models: There[]}).models).toMatchObject([{id: 'boxes', gone: true}]);
    expect((await ask(b, '/boxes', {method: 'PUT', body: one})).status).toBe(200);
});
test('nobody without a login sees or changes them, and without houses there are none', async () => {
    const p = await provider(), b = await backend(withLogin(p, 'http://127.0.0.1/')), alone = await backend({});
    done.push(() => p.stop(), () => b.stop(), () => alone.stop());
    for (const [path, method] of [['', 'GET'], ['/boxes', 'GET'], ['/boxes', 'PUT'], ['/boxes', 'DELETE']] as const) expect([401, 403], `${method} ${path}`).toContain((await ask(b, path, {method})).status);
    expect((await ask(alone)).status).toBe(404);
});
