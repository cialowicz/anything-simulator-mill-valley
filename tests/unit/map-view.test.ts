// The big map pans and zooms (specs/13-navigation.md#the-big-map).
import { describe, expect, it } from 'vitest';
import { MAP_MARGIN, MAX_SCALE, centerOn, clampView, fitScale, maxZoom, panBy, scaleOf, toMap, toScreen, useTiles, wholeView, zoomAt } from '../../src/engine/map-view';

// The real map's size in minimap pixels (4 m each), and a laptop's screen.
const map = { width: 7631, height: 4939 };
const screen = { w: 1280, h: 800 };

describe('the big map view', () => {
  it('opens on the whole map, fitted within the margin and centered', () => {
    const v = wholeView(map);
    const s = scaleOf(v, screen, map);
    expect(s).toBeCloseTo(fitScale(screen, map));
    expect(map.width * s).toBeLessThanOrEqual(screen.w - 2 * MAP_MARGIN + 1e-9);
    expect(map.height * s).toBeLessThanOrEqual(screen.h - 2 * MAP_MARGIN + 1e-9);
    const corner = toScreen(v, { x: 0, z: 0 }, screen, map),
      far = toScreen(v, { x: map.width, z: map.height }, screen, map);
    expect((corner.x + far.x) / 2).toBeCloseTo(screen.w / 2);
    expect((corner.y + far.y) / 2).toBeCloseTo(screen.h / 2);
  });

  it('keeps the spot under the pointer where it is as it zooms', () => {
    const at = { x: 400, y: 300 };
    const v = wholeView(map);
    const spot = toMap(v, at, screen, map);
    const z = zoomAt(v, 3, at, screen, map);
    expect(z.zoom).toBeCloseTo(3);
    const back = toScreen(z, spot, screen, map);
    expect(back.x).toBeCloseTo(at.x);
    expect(back.y).toBeCloseTo(at.y);
  });

  it('zooms no further out than the whole map, nor in past 2 points per 4 m', () => {
    const v = wholeView(map);
    expect(zoomAt(v, 0.25, { x: 100, y: 100 }, screen, map).zoom).toBe(1);
    const deep = zoomAt(v, 1000, { x: 100, y: 100 }, screen, map);
    expect(deep.zoom).toBeCloseTo(maxZoom(screen, map));
    expect(scaleOf(deep, screen, map)).toBeCloseTo(MAX_SCALE);
    // A map smaller than the screen still zooms out no further than fitted.
    expect(maxZoom(screen, { width: 100, height: 100 })).toBe(1);
  });

  it('moves with the pointer when dragged', () => {
    const v = zoomAt(wholeView(map), 4, { x: screen.w / 2, y: screen.h / 2 }, screen, map);
    const spot = toMap(v, { x: 600, y: 400 }, screen, map);
    const moved = panBy(v, 50, -30, screen, map);
    const now = toScreen(moved, spot, screen, map);
    expect(now.x).toBeCloseTo(650);
    expect(now.y).toBeCloseTo(370);
  });

  it("can't be dragged away: an edge stops at the screen's edge, a narrow side stays centered", () => {
    const v = zoomAt(wholeView(map), 4, { x: screen.w / 2, y: screen.h / 2 }, screen, map);
    const far = panBy(v, 1e6, 1e6, screen, map);
    const corner = toScreen(far, { x: 0, z: 0 }, screen, map);
    expect(corner.x).toBeCloseTo(0);
    expect(corner.y).toBeCloseTo(0);
    const other = panBy(v, -1e6, -1e6, screen, map);
    const end = toScreen(other, { x: map.width, z: map.height }, screen, map);
    expect(end.x).toBeCloseTo(screen.w);
    expect(end.y).toBeCloseTo(screen.h);
    // Fitted, the map is narrower than the screen both ways: dragging leaves it centered.
    const whole = wholeView(map);
    expect(panBy(whole, 300, 200, screen, map)).toEqual(whole);
    // A tall screen: zoomed a little, wide enough to drag sideways but still centered up and down.
    const tall = { w: 600, h: 1200 };
    const a = zoomAt(wholeView(map), 1.5, { x: 300, y: 600 }, tall, map);
    const b = panBy(a, 100, 300, tall, map);
    expect(b.cz).toBeCloseTo(map.height / 2);
    expect(b.cx).toBeLessThan(a.cx);
  });

  it('centers on a spot, stopping at the edge near one', () => {
    const v = centerOn({ x: map.width / 2, z: map.height / 3 }, 6, screen, map);
    const mid = toScreen(v, { x: map.width / 2, z: map.height / 3 }, screen, map);
    expect(mid.x).toBeCloseTo(screen.w / 2);
    expect(mid.y).toBeCloseTo(screen.h / 2);
    const edge = centerOn({ x: 10, z: 10 }, 6, screen, map);
    const corner = toScreen(edge, { x: 0, z: 0 }, screen, map);
    expect(corner.x).toBeCloseTo(0);
    expect(corner.y).toBeCloseTo(0);
  });

  it('turns screen points into map spots and back', () => {
    const v = clampView({ zoom: 2.5, cx: 3000, cz: 2000 }, screen, map);
    const spot = { x: 2800, z: 2100 };
    const back = toMap(v, toScreen(v, spot, screen, map), screen, map);
    expect(back.x).toBeCloseTo(spot.x);
    expect(back.z).toBeCloseTo(spot.z);
  });

  it('draws tiles only zoomed in, with no more than 9 in view', () => {
    expect(useTiles(wholeView(map), screen, map)).toBe(false);
    // Zoomed to 2 points per 4 m on a laptop: about 2 × 2 tiles.
    const deep = zoomAt(wholeView(map), 1000, { x: 640, y: 400 }, screen, map);
    expect(useTiles(deep, screen, map)).toBe(true);
    // The overview's 16 m pixels stretched just under 2 points each: still the overview.
    const under = clampView({ zoom: (0.49 / fitScale(screen, map)) * 1, cx: 3000, cz: 2000 }, screen, map);
    expect(useTiles(under, screen, map)).toBe(false);
    // Stretched enough, but on a huge screen showing more than 9 tiles: the overview.
    const huge = { w: 5120, h: 2880 };
    const wide = clampView({ zoom: 0.6 / fitScale(huge, map), cx: 3000, cz: 2000 }, huge, map);
    expect(useTiles(wide, huge, map)).toBe(false);
  });
});
