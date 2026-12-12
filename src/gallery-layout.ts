/** Pack the whole gallery in registration order, with a metre between footprints. */
export function galleryLayout(items: { width: number; depth: number }[], rowWidth: number) {
  const centers: { x: number; z: number }[] = [];
  let width = 0, depth = 0;
  while (centers.length < items.length) {
    const first = centers.length;
    let end = first, across = 0, deep = 0;
    while (end < items.length) {
      const item = items[end];
      const next = across + (end === first ? 0 : 1) + item.width;
      if (end > first && next > rowWidth) break;
      across = next;
      deep = Math.max(deep, item.depth);
      end++;
    }
    let x = -across / 2;
    for (let i = first; i < end; i++) {
      centers.push({ x: x + items[i].width / 2, z: depth + deep / 2 });
      x += items[i].width + 1;
    }
    width = Math.max(width, across);
    depth += deep + 1;
  }
  return { centers, width, depth };
}

/** The gallery anchors its labels at their bottom center. */
export interface GalleryLabel {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function overlapsLabel(a: GalleryLabel, b: GalleryLabel) {
  return Math.abs(a.x - b.x) < (a.width + b.width) / 2 + 2 && a.y > b.y - b.height - 2 && b.y > a.y - a.height - 2;
}
