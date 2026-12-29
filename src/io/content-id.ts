// The name of an asset, made from its bytes: the same file twice is one asset. Pure; the optional server checks names with it.

/** Two 53-bit hashes. crypto.subtle is missing on plain http, and nobody attacks their own house. */
export function contentId(bytes: Uint8Array): string {
    const hash = (seed: number): string => {
        let a = 0xdeadbeef ^ seed, b = 0x41c6ce57 ^ seed;
        for (const x of bytes) {
            a = Math.imul(a ^ x, 2654435761);
            b = Math.imul(b ^ x, 1597334677);
        }
        a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
        b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
        return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(11, '0');
    };
    return `asset-${hash(1)}${hash(2)}`;
}
