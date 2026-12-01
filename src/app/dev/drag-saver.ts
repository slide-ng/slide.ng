import { DragSave } from '../drag/drag-state';
import { DevApi } from './dev-api';

/** Writes a drag into slides.md and answers with the HTTP status (409: the file has another slide there now, 0: no answer). */
export function createDragSaver(api: Pick<DevApi, 'request'>) {
  return (save: DragSave): Promise<number> =>
    api.request('POST', `/slides/${save.slide}/drag`, {
      site: save.site,
      pos: save.pos,
      ...(save.base === undefined ? {} : { base: save.base }),
    });
}
