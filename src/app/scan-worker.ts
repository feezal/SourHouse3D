// Scans are read and searched away from the page. Their points stay here: millions of them, of use to nobody else, and never in a house or on a server.
import {scanGround, type ScanAsk, type ScanGround} from '../geom/scan-ground.ts';
import {png} from '../io/png.ts';
import {readScan, scanFromAbove, ScanError, type Scan, type ScanFault} from '../io/scan.ts';
import type {Pt} from '../model/types.ts';

export type ScanOrder = {id: number; read: {name: string; bytes: ArrayBuffer}} | {id: number; ground: ScanAsk} | {id: number; forget: true};
export interface ScanRead { count: number; w: number; h: number; middle: Pt; width: number; height: number; picture: Uint8Array<ArrayBuffer> }
export interface ScanDone { id: number; read?: ScanRead; ground?: ScanGround | null; fault?: ScanFault | 'failed' }

let scan: Scan | null = null;
self.onmessage = (e: MessageEvent<ScanOrder>) => {
    const order = e.data, {id} = order, say = (x: Omit<ScanDone, 'id'>, move: Transferable[] = []): void => self.postMessage({id, ...x} satisfies ScanDone, {transfer: move});
    try {
        if ('read' in order) {
            scan = null;
            scan = readScan(order.read.name, new Uint8Array(order.read.bytes));
            const v = scanFromAbove(scan), picture = png(v);
            say({read: {count: scan.points.length / 3, w: v.w, h: v.h, middle: {x: v.x, y: v.y}, width: v.width, height: v.height, picture}}, [picture.buffer]);
        } else if ('ground' in order) say({ground: scan && scanGround(scan.points, order.ground)});
        else { scan = null; say({}); }
    } catch (x) {
        say({fault: x instanceof ScanError ? x.fault : 'failed'});
    }
};
