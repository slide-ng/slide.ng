import { InjectionToken, Injectable, WritableSignal, inject, signal } from '@angular/core';
import { DevApi } from '../dev/dev-api';
import { Arrow, Box } from './drag-math';

interface Common {
  slideNo: number;
  /** The element on the slide. The controls need its real height when a box has an automatic one. */
  el: HTMLElement;
  /** Called when a move, resize or nudge is finished: remembers the new place. */
  commit(): void;
}
/** One thing the user can drag: a box (`slide-ng-drag`) or an arrow (`<slide-ng-drag-arrow>`). */
export type DragTarget =
  | (Common & { kind: 'box'; value: WritableSignal<Box> })
  | (Common & { kind: 'arrow'; value: WritableSignal<Arrow> });

/**
 * What gets sent when a drag ends. `pos` is always the plain spelling, `10,20,30,_[,rotation]` or `x1,y1,x2,y2`. `base` is
 * the slide's markdown as this page last read it: the server answers 409 when the file has another slide there now.
 */
export interface DragSave {
  slide: number;
  site: number;
  pos: string;
  base?: string;
}

/**
 * Something that can write the position into slides.md. Only the dev server provides one (see dev/dev-api.ts). It may answer
 * with the HTTP status: 409 shows that the file changed.
 */
export const DRAG_SAVER = new InjectionToken<(save: DragSave) => void | Promise<number | void>>(
  'DRAG_SAVER',
);

/** The element being dragged or edited now (Slidev: `activeDragElement`), and the places moved during this visit. */
@Injectable({ providedIn: 'root' })
export class DragState {
  readonly active = signal<DragTarget | null>(null);
  private saver = inject(DRAG_SAVER, { optional: true });
  private api = inject(DevApi);
  /** Positions chosen in this session, `slide:site` -> text, with the slide's own text of that moment. They win over the slide's
   *  own value while it says the same, so a built deck keeps a move while you stay on the page. */
  private moved = new Map<string, { pos: string; from: string }>();
  /** Each slide's markdown as this page last read or wrote it (the `base` of a save); the saves of a slide go one after the other. */
  private bases = new Map<number, Promise<string | null>>();
  /** The last save was refused: the file has another slide there than this page shows. */
  readonly conflict = signal(false);

  /** `text` is what the slide says now; a place chosen here counts only while the slide still says what it said then. */
  savedPos(slide: number, site: string | null, text: string): string | undefined {
    const m = site == null ? undefined : this.moved.get(`${slide}:${site}`);
    return m?.from === text ? m.pos : undefined;
  }

  /** A slide with something to drag is on the page: read its markdown now, as the page was built from it. */
  watch(slide: number) {
    if (this.saver && !this.bases.has(slide)) this.bases.set(slide, this.read(slide));
  }

  save(slide: number, site: string | null, pos: string, from: string) {
    if (site == null) return; // no site number: this element was not tagged by the generator
    this.moved.set(`${slide}:${site}`, { pos, from });
    const saver = this.saver;
    if (!saver) return;
    const turn = (this.bases.get(slide) ?? this.read(slide)).then(async (base) => {
      const status = await saver({ slide, site: +site, pos, ...(base == null ? {} : { base }) });
      this.conflict.set(status === 409);
      return status === 200 ? this.read(slide) : base;
    });
    this.bases.set(slide, turn);
  }

  private async read(slide: number): Promise<string | null> {
    return (await this.api.get<{ raw: string }>(`/slides/${slide}/source`))?.raw ?? null;
  }
}

/** The `zoom` of the slide an element is in (`--slidev-zoom` on the slide's host, 1 without one). Slide pixels are scaled by it. */
export const zoomOf = (el: Element): number =>
  Number(getComputedStyle(el).getPropertyValue('--slidev-zoom')) || 1;
