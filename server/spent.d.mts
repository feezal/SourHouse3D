export function dollars(model: string, usage: Record<string, unknown>): number;
export function meter(type: string | undefined, done: (usd: number) => void): {hear(piece: Uint8Array): void; end(): void};
