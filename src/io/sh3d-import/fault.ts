// Why a file could not be taken over, in words the interface can translate (import.why.*).
import type {GlbWhy} from '../../packages/glb.ts';

export type ImportFault = 'zip' | 'old' | 'empty' | 'model' | `glb.${GlbWhy}`;
export class ImportError extends Error {
    readonly fault: ImportFault;
    constructor(fault: ImportFault, message: string = fault) {
        super(message);
        this.fault = fault;
    }
}
