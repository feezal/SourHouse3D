import type {Page} from '@playwright/test';

/**
 * Before the first page.goto of a test that chooses a file. Playwright catches the dialog only while somebody listens, and does not wait until the browser
 * knows: with a listener that comes together with the key press, a busy machine shows the real dialog, and without a window that is closed at once.
 */
export const takesFiles = (page: Page): void => void page.on('filechooser', () => {});
