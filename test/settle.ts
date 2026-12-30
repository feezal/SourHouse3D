import {afterAll, vi} from 'vitest';

// The shapes of cars and two-wheelers are fetched when the first one is asked for, and nobody waits for them. A test file that ends before
// they are here makes vitest fail the whole run, although every test passed.
afterAll(() => vi.dynamicImportSettled());
