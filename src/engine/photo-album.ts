// Photos (specs/24-activities.md#photo-spots): a small picture of the view at each photo spot,
// saved in the browser for the journal's album.
import type { AppBase } from 'playcanvas';
import type { Activities } from '../gameplay/activities';
import { saveKeys } from '../gameplay/saves';
import type { browserStorage } from './settings-panel';

export function photoAlbum(app: AppBase, canvas: HTMLCanvasElement, storage: ReturnType<typeof browserStorage>, activities: Activities) {
  const photoKey = saveKeys.photos.key;
  const loadPhotos = (): Record<string, string> => {
    try {
      const raw = JSON.parse(storage?.getItem(photoKey) ?? '{}');
      const out: Record<string, string> = {};
      for (const [id, v] of Object.entries(raw ?? {}))
        if (typeof v === 'string' && v.startsWith('data:image/') && activities.map.photos.some((p) => p.id === id)) out[id] = v;
      return out;
    } catch {
      return {};
    }
  };
  const snapPhoto = (id: string) =>
    app.once('frameend', () => {
      try {
        const small = document.createElement('canvas');
        small.width = 256;
        small.height = 144;
        const g = small.getContext('2d')!;
        const w = canvas.width,
          h = canvas.height;
        const cw = Math.min(w, (h * 16) / 9),
          ch = (cw * 9) / 16;
        g.drawImage(canvas, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, 256, 144);
        const photos = loadPhotos();
        photos[id] = small.toDataURL('image/jpeg', 0.72);
        storage?.setItem(photoKey, JSON.stringify(photos));
      } catch {
        // No picture this time; the photo still counts.
      }
    });
  return { load: loadPhotos, snap: snapPhoto };
}
