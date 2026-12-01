import {
  Component,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { focusWhileOpen } from '../lib/dialog-focus';
import { Nav } from '../lib/nav';
import { Ui } from '../lib/ui-state';
import { T } from '../i18n/t';
import { IconBtn } from './icon-btn';
import { Thumbnail } from './thumbnail';

// How many cards a row holds: n columns fit while n * card + (n - 1) * gap <= room (the grid's gap is 32 px).
export const overviewColumns = (room: number, card: number) =>
  Math.max(1, Math.floor((room + 32) / (card + 32)));

// The slide overview (key `o`, Slidev's QuickOverview): every slide as a live thumbnail.
// Click a card to go there. Arrows move the highlight, Enter goes, Escape closes (see shortcuts.ts).
@Component({
  selector: 'app-overview',
  imports: [Thumbnail, IconBtn, T, RouterLink],
  host: { '(window:resize)': 'measure()', '(window:blur)': 'keepFocus()' },
  templateUrl: './overview.html',
})
export class Overview {
  protected ui = inject(Ui);
  protected nav = inject(Nav);
  protected width = signal(window.innerWidth);
  // The side padding (px-4, sm:px-16). A phone gets narrower cards, with room for the slide number beside them.
  private padding = computed(() => (this.width() < 640 ? 32 : 128));
  protected cardWidth = computed(() => Math.min(300, this.width() - this.padding() - 40));
  // Looked up by id, not kept in a viewChild: a query signal holds its last element until it is read again, which kept every
  // card of a closed overview (thousands of nodes in a long deck) in memory.
  private dialog = () => document.getElementById('overview') ?? undefined;

  // A page in a thumbnail's iframe that focuses itself would take the keys (Escape, arrows) away from the overview; the
  // thumbnails are inert, but a frame's own script can still focus it. Take the focus back.
  protected keepFocus() {
    setTimeout(() => {
      const active = document.activeElement;
      if (this.ui.overview() && active instanceof HTMLIFrameElement && active.closest('#overview'))
        this.dialog()?.focus();
    });
  }

  constructor() {
    focusWhileOpen(this.ui.overview, () => this.dialog());
    effect(() => {
      // Every time the overview opens, highlight the slide on screen.
      if (!this.ui.overview()) return;
      untracked(() => this.ui.overviewPage.set(this.nav.no()));
    });
    // Tell the keys how wide a row is, when the overview opens and when the window is resized: the columns the browser laid
    // out, or the count from the widths where it laid out none.
    afterRenderEffect(() => {
      if (!this.ui.overview()) return;
      const room = this.width() - this.padding();
      const card = this.cardWidth();
      const grid = document.getElementById('overview-grid');
      const tracks = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ') : [];
      const laidOut = tracks.length > 0 && tracks.every((track) => /^[\d.]+px$/.test(track));
      this.ui.overviewColumns.set(laidOut ? tracks.length : overviewColumns(room, card));
    });
    // The arrow keys move the highlight (Ui.overviewPage); once the focus is in the overview it moves with it, so a screen
    // reader says which slide is highlighted. Just opened, the dialog itself keeps the focus.
    effect(() => {
      const no = this.ui.overviewPage();
      if (!this.ui.overview()) return;
      const dialog = this.dialog();
      const active = document.activeElement;
      if (!dialog || !(active === dialog || active?.classList.contains('overview-card'))) return;
      const card = dialog.querySelector<HTMLElement>(`.overview-card[data-no="${no}"]`);
      if (card && card !== active) card.focus();
    });
  }

  measure() {
    this.width.set(window.innerWidth);
  }

  close() {
    this.ui.overview.set(false);
  }

  go(no: number, e: Event) {
    e.stopPropagation(); // the backdrop would close the overview a second time
    this.nav.go(no);
    this.close();
  }
}
