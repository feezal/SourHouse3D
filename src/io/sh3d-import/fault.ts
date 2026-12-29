// Why a file could not be taken over, in words the interface can translate (import.why.*).
export type ImportFault = 'zip' | 'old' | 'empty' | 'model';
export class ImportError extends Error {
    readonly fault: ImportFault;
    constructor(fault: ImportFault, message: string = fault) {
        super(message);
        this.fault = fault;
    }
}
