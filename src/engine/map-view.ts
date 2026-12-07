// The big map's pan and zoom (specs/13-navigation.md#the-big-map). Spots on the map are in
// minimap pixels (4 m each, as `MapPictures.px`/`pz` give them); points on the screen in CSS
// pixels. A view is how far it's zoomed past the whole map, and the map spot at the screen's middle.
import { MAP_METERS_PER_PIXEL, OVERVIEW_METERS_PER_PIXEL, tilesIn } from './map-tiles';

export type MapView = { zoom: number; cx: number; cz: number };
type Size = { width: number; height: number };
type Screen = { w: number; h: number };
type Point = { x: number; y: number };
type Spot = { x: number; z: number };

/** Screen points kept clear around the whole map. */
export const MAP_MARGIN = 28;
/** The closest it zooms: screen points per minimap pixel (4 m), past which the tiles only blur. */
export const MAX_SCALE = 2;
/** Most tiles drawn at once, well within the 16 kept, leaving room for the minimap's. */
export const MAX_VIEW_TILES = 9;

/** Screen points per minimap pixel with the whole map in view. */
export function fitScale(screen: Screen, map: Size) {
  return Math.max(1e-6, Math.min((screen.w - MAP_MARGIN * 2) / map.width, (screen.h - MAP_MARGIN * 2) / map.height));
}

export function maxZoom(screen: Screen, map: Size) {
  return Math.max(1, MAX_SCALE / fitScale(screen, map));
}

export function scaleOf(v: MapView, screen: Screen, map: Size) {
  return fitScale(screen, map) * v.zoom;
}

export function wholeView(map: Size): MapView {
  return { zoom: 1, cx: map.width / 2, cz: map.height / 2 };
}

/** Zoom within its limits; each side wider than the screen kept covering it, a narrower one centered. */
export function clampView(v: MapView, screen: Screen, map: Size): MapView {
  const zoom = Math.min(maxZoom(screen, map), Math.max(1, v.zoom));
  const s = fitScale(screen, map) * zoom;
  const axis = (c: number, length: number, shown: number) => {
    if (length * s <= shown) return length / 2;
    const half = shown / 2 / s;
    return Math.min(length - half, Math.max(half, c));
  };
  return { zoom, cx: axis(v.cx, map.width, screen.w), cz: axis(v.cz, map.height, screen.h) };
}

export function toScreen(v: MapView, spot: Spot, screen: Screen, map: Size): Point {
  const s = scaleOf(v, screen, map);
  return { x: (spot.x - v.cx) * s + screen.w / 2, y: (spot.z - v.cz) * s + screen.h / 2 };
}

export function toMap(v: MapView, point: Point, screen: Screen, map: Size): Spot {
  const s = scaleOf(v, screen, map);
  return { x: (point.x - screen.w / 2) / s + v.cx, z: (point.y - screen.h / 2) / s + v.cz };
}

/** Zooms by `factor`, keeping the map spot under `at` where it is (as far as the limits allow). */
export function zoomAt(v: MapView, factor: number, at: Point, screen: Screen, map: Size): MapView {
  const spot = toMap(v, at, screen, map);
  const zoom = Math.min(maxZoom(screen, map), Math.max(1, v.zoom * factor));
  const s = fitScale(screen, map) * zoom;
  return clampView({ zoom, cx: spot.x - (at.x - screen.w / 2) / s, cz: spot.z - (at.y - screen.h / 2) / s }, screen, map);
}

/** Moves the map with a drag of (dx, dy) screen points. */
export function panBy(v: MapView, dx: number, dy: number, screen: Screen, map: Size): MapView {
  const s = scaleOf(v, screen, map);
  return clampView({ zoom: v.zoom, cx: v.cx - dx / s, cz: v.cz - dy / s }, screen, map);
}

export function centerOn(spot: Spot, zoom: number, screen: Screen, map: Size): MapView {
  return clampView({ zoom, cx: spot.x, cz: spot.z }, screen, map);
}

/** The part of the map in view, in minimap pixels, cut to the map. */
export function viewRect(v: MapView, screen: Screen, map: Size) {
  const s = scaleOf(v, screen, map);
  const hw = screen.w / 2 / s,
    hh = screen.h / 2 / s;
  return { x0: Math.max(0, v.cx - hw), z0: Math.max(0, v.cz - hh), x1: Math.min(map.width, v.cx + hw), z1: Math.min(map.height, v.cz + hh) };
}

/** Whether to draw the minimap's tiles: the whole map's picture stretched to 2 points a pixel or more, and few enough in view. */
export function useTiles(v: MapView, screen: Screen, map: Size) {
  const stretch = scaleOf(v, screen, map) * (OVERVIEW_METERS_PER_PIXEL / MAP_METERS_PER_PIXEL);
  return stretch >= 2 && tilesIn(viewRect(v, screen, map), map).length <= MAX_VIEW_TILES;
}
