// The GLB of a piece → what its type is made from. Only where files are read: the worker, the checker.
import {buildModel, type DecodePicture, type ModelData} from '../io/sh3d-import/model.ts';
import {readPlainGlb, type ReadGlb} from './glb.ts';
import type {Piece} from './type.ts';

/** Reads the GLB of a piece; throws `GlbError`. */
export async function readModel(piece: Pick<Piece, 'asset' | 'model'>, glb: Uint8Array, decode?: DecodePicture): Promise<{data: ModelData; read: ReadGlb}> {
    const read = readPlainGlb(glb), glow = [...(read.raw.glow ?? []), ...(piece.model.surfaces ?? []).filter(s => s.glows).map(s => s.id)];
    const data = await buildModel(read.raw, glow.length ? {glow} : {}, read.files, decode, piece.asset.id);
    return {data: data!, read};
}
