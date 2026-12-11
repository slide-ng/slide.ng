import { TestBed } from '@angular/core/testing';
import { DevApi } from '../dev/dev-api';
import { DRAG_SAVER, DragSave, DragState } from './drag-state';

// The dev server's file as the page reads it (GET /slides/n/source) and the answers the saver gets (POST /slides/n/drag).
function setup(answers: number[] = []) {
  const file: Record<number, string> = { 1: 'slide one v1', 2: 'slide two v1' };
  const reads: number[] = [];
  const saves: DragSave[] = [];
  const gates: (() => void)[] = [];
  const api = {
    enabled: true,
    get: async (path: string) => {
      const no = Number(/\/slides\/(\d+)\/source/.exec(path)?.[1]);
      reads.push(no);
      return { raw: file[no] };
    },
  };
  const saver = (s: DragSave) => {
    saves.push(s);
    const status = answers.shift() ?? 200;
    return new Promise<number>((resolve) => gates.push(() => resolve(status)));
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: DevApi, useValue: api },
      { provide: DRAG_SAVER, useValue: saver },
    ],
  });
  const flush = () => new Promise((r) => setTimeout(r));
  return { file, reads, saves, gates, state: TestBed.inject(DragState), flush };
}

describe('DragState: what the file had when the page read it', () => {
  it('sends the slide as the page first read it, not as the file is now', async () => {
    const { file, saves, state, flush } = setup();
    state.watch(2);
    await flush();
    file[2] = 'a new slide was inserted above, this is something else now';
    state.save(2, '0', '1,2,3,_', '0,0,0,_');
    await flush();
    expect(saves).toEqual([{ slide: 2, site: 0, pos: '1,2,3,_', base: 'slide two v1' }]);
  });

  it('takes the file as the base again after a save that was accepted', async () => {
    const { file, saves, gates, state, flush } = setup();
    state.watch(1);
    await flush();
    state.save(1, '0', '1,1,1,_', 'x');
    await flush();
    file[1] = 'slide one v2';
    gates[0]();
    await flush();
    state.save(1, '0', '2,2,2,_', 'x');
    await flush();
    expect(saves.map((s) => s.base)).toEqual(['slide one v1', 'slide one v2']);
  });

  it('writes one move after the other, so the second has the base the first left', async () => {
    const { saves, gates, state, flush } = setup();
    state.watch(1);
    state.save(1, '0', '1,1,1,_', 'x');
    state.save(1, '1', '2,2,2,_', 'x');
    await flush();
    expect(saves).toHaveLength(1);
    gates[0]();
    await flush();
    expect(saves).toHaveLength(2);
  });

  it('reports a refusal (the file changed) and keeps the old base, so a stale page stays refused', async () => {
    const { file, saves, gates, state, flush } = setup([409, 200]);
    state.watch(1);
    await flush();
    state.save(1, '0', '1,1,1,_', 'x');
    await flush();
    file[1] = 'slide one v2';
    gates[0]();
    await flush();
    expect(state.conflict()).toBe(true);
    state.save(1, '0', '2,2,2,_', 'x');
    await flush();
    expect(saves[1].base).toBe('slide one v1');
    gates[1]();
    await flush();
    expect(state.conflict()).toBe(false);
  });
});

describe('DragState: a place chosen here and the place the slide has', () => {
  it('wins while the slide still says what it said, and loses when the slide text changes', () => {
    setup();
    const state = TestBed.inject(DragState);
    expect(state.savedPos(1, '0', '10,10,50,_')).toBeUndefined();
    state.save(1, '0', '20,20,50,_', '10,10,50,_');
    expect(state.savedPos(1, '0', '10,10,50,_')).toBe('20,20,50,_');
    // slides.md was edited (the page took the new text without a reload): the file's place counts again.
    expect(state.savedPos(1, '0', '30,30,50,_')).toBeUndefined();
  });
});
