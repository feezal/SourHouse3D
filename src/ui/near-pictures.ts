// The assistant's pictures in the list of the conversation. A long one has hundreds, and a phone that reads them all as soon as the page is opened may throw
// that page away, again and again. So only what is on the screen and a little around it has a picture, a small one; the others have their place kept free.
import {noChange} from 'lit';
import {AsyncDirective, directive, type ElementPart, type PartInfo, PartType} from 'lit/async-directive.js';
import {decode, encodedAs} from '../io/read-picture.ts';

/** pixels: the list shows them up to 132 px high, on screens of three pixels for one */
const HIGH = 396, AROUND = '700px 0px', EMPTY = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

const seen = new WeakMap<Element, (near: boolean) => void>(), watchers = new WeakMap<Element, IntersectionObserver>();
function watch(list: Element, img: Element, tell: (near: boolean) => void): IntersectionObserver {
    let w = watchers.get(list);
    if (!w) {
        watchers.set(list, w = new IntersectionObserver(all => {
            for (const e of all) seen.get(e.target)?.(e.isIntersecting);
        }, {root: list, rootMargin: AROUND}));
    }
    seen.set(img, tell);
    w.observe(img);
    return w;
}

/** One for all, and drawn by the processor: with a new one on the graphics card for each, scrolling through a long conversation took hundreds of megabytes there. */
let table: HTMLCanvasElement | null = null;
/** who scrolls past does not want to see it */
const PAST = 120;
/** one after the other: every one is decoded in full for a moment */
let last: Promise<unknown> = Promise.resolve();
function small(url: string, wanted: () => boolean): Promise<{blob: Blob; shape: string} | null> {
    const next = last.then(async () => {
        if (!wanted()) return null;
        const p = await decode(await (await fetch(url)).blob()), k = Math.min(1, HIGH / p.height), shape = `${p.width} / ${p.height}`, c = table ??= document.createElement('canvas');
        c.width = Math.max(1, Math.round(p.width * k));
        c.height = Math.max(1, Math.round(p.height * k));
        const g = c.getContext('2d', {willReadFrequently: true})!;
        g.imageSmoothingQuality = 'high';
        g.drawImage(p, 0, 0, c.width, c.height);
        if ('close' in p) p.close();
        const blob = await encodedAs(c, 'image/jpeg', 0.88);
        return blob && {blob, shape};
    }).catch(() => null);
    last = next;
    return next;
}

class Near extends AsyncDirective {
    #img: HTMLImageElement | null = null;
    #picture = '';
    #large = false;
    #near = false;
    #small: Blob | null = null;
    #url = '';
    #watcher: IntersectionObserver | null = null;

    constructor(info: PartInfo) {
        super(info);
        if (info.type !== PartType.ELEMENT) throw new Error('near() stands in an <img>');
    }
    render(_picture: string, _large: boolean): unknown {
        return noChange;
    }
    override update(part: ElementPart, [picture, large]: [string, boolean]): unknown {
        const first = !this.#img;
        this.#img = part.element as HTMLImageElement;
        if (first) {
            this.#img.style.aspectRatio = '3 / 2';
            this.#img.src = EMPTY;
            this.#watch();
        }
        if (picture !== this.#picture) this.#small = null;
        if (first || picture !== this.#picture || large !== this.#large) {
            this.#picture = picture;
            this.#large = large;
            void this.#show();
        }
        return noChange;
    }
    #watch(): void {
        // it is not in the page yet when it is made
        queueMicrotask(() => {
            const img = this.#img, list = img?.closest('.talk');
            if (!img || !list || !this.isConnected) return;
            this.#watcher = watch(list, img, near => {
                if (near === this.#near) return;
                this.#near = near;
                void this.#show();
            });
        });
    }
    async #show(): Promise<void> {
        const picture = this.#picture, img = this.#img!, wanted = (): boolean => this.#near && picture === this.#picture && this.isConnected;
        if (!this.#near) return this.#set('');
        // somebody looks closely
        if (this.#large) return this.#set(picture);
        if (!this.#small) {
            await new Promise(go => setTimeout(go, PAST));
            if (!wanted() || this.#small) return this.#small ? this.#show() : undefined;
            const s = await small(picture, wanted);
            if (picture !== this.#picture) return;
            if (s) {
                this.#small = s.blob;
                img.style.aspectRatio = s.shape;
            } else if (wanted() && !this.#large) return this.#set(picture);
        }
        if (this.#small && wanted() && !this.#large) this.#set(URL.createObjectURL(this.#small));
    }
    #set(url: string): void {
        if (this.#url.startsWith('blob:')) URL.revokeObjectURL(this.#url);
        this.#url = url;
        this.#img!.src = url || EMPTY;
    }
    protected override disconnected(): void {
        if (!this.#img) return;
        this.#watcher?.unobserve(this.#img);
        this.#near = false;
        this.#set('');
    }
    protected override reconnected(): void {
        this.#watch();
    }
}
/** In an `<img>` inside `.talk`: has the picture only while it is near, small unless `large`. */
export const near = directive(Near);
