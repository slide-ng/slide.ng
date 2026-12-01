import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Nav } from '../lib/nav';
import { Drawings } from './drawings';

function drawings() {
  const nav = { isPresenter: true, no: signal(1) } as unknown as Nav;
  TestBed.configureTestingModule({ providers: [Drawings, { provide: Nav, useValue: nav }] });
  return TestBed.inject(Drawings);
}
// jsdom's <svg> has no createSVGPoint, which drauu needs when it mounts.
const layer = () => ({
  svg: Object.assign(document.createElementNS('http://www.w3.org/2000/svg', 'svg'), {
    createSVGPoint: () => ({}),
  }),
  area: document.createElement('div'),
});

describe('Drawings: the layer comes and goes', () => {
  it('does not mount drauu on a layer that was removed while the library loaded', async () => {
    const d = drawings();
    const { svg, area } = layer();
    const attached = d.attach(svg, area);
    d.detach();
    await attached;
    expect((d as unknown as { drauu: unknown }).drauu).toBeNull();
  });

  it('mounts drauu on a layer that stays', async () => {
    const d = drawings();
    const { svg, area } = layer();
    await d.attach(svg, area);
    expect((d as unknown as { drauu: unknown }).drauu).not.toBeNull();
    d.detach();
  });
});
