import { createDragSaver } from './drag-saver';

describe('createDragSaver', () => {
  function fake(status: number) {
    const calls: unknown[][] = [];
    const api = {
      request: async (...args: unknown[]) => {
        calls.push(args);
        return status;
      },
    };
    return { api, calls };
  }

  it('posts the place with the slide text it was made from, and answers with the status', async () => {
    const { api, calls } = fake(409);
    const status = await createDragSaver(api)({ slide: 3, site: 1, pos: '1,2,3,4', base: '# Hi' });
    expect(status).toBe(409);
    expect(calls).toEqual([['POST', '/slides/3/drag', { site: 1, pos: '1,2,3,4', base: '# Hi' }]]);
  });

  it('sends no base when the page has none', async () => {
    const { api, calls } = fake(200);
    expect(await createDragSaver(api)({ slide: 2, site: 0, pos: '5,6,7,8' })).toBe(200);
    expect(calls).toEqual([['POST', '/slides/2/drag', { site: 0, pos: '5,6,7,8' }]]);
  });
});
