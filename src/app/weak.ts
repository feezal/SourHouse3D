/** A phone, a tablet or a small machine: its browser throws a page away that needs too much memory, without a word. */
export const WEAK = typeof matchMedia === 'function' && (matchMedia('(pointer: coarse)').matches || ((navigator as {deviceMemory?: number}).deviceMemory ?? 8) <= 4);
