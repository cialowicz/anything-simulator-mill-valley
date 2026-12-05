"""Cut a reference sheet's three straight views into label maps.

python3 extract.py sheet.png out.npz [--bike | --boat [--faint]] [--tint N] [--glass-sat S] [--glass-lum L] [--floor-cut] [--white] [--reflection] [--light [--light-floor]] [--shadow] [--tires] [--blobs] [--axles=A,B]
--tint N: glass must be bluer than green by N (for paints, such as teal, that pass for glass).
--glass-sat S: glass must be greyer than saturation S (for blue paints).
--glass-lum L: glass must be darker than L (default 150; the paint's light edges blend toward grey).
--floor-cut: in the end views, cut the pale floor the hole fill closes in between the tires again.
--white: white paint (near the backdrop's colour) counts as car where solid car closes it in: down
  each column in the side view, across each row in the end views, short of the floor.
--reflection: in the end views, the car's reflection on a glossy floor isn't car: in the bottom
  quarter, whatever lies below the first gap in a column (between the tires, under the body).
--shadow: drop a heavy contact shadow on the floor (dull grey, lum 50-150) in the bottom 14% of
each view, keeping black tires and bright hubs; the scorer fills wheel holes back in.
--tires: label the side view's tires as wheels (4), not black trim, so they're masked like the
model's: a stubby sheet stretched to the real car's length turns round tires into ellipses.
--blobs: find the side view's tires as the two broad black blobs along the ground (saved as
side_tires), where the rims don't stand out from the body (a white bus with white hubs).
--light-floor: with --light, the grey floor and its shadow seen under the body, reached from the bottom
edge through pale unsaturated pixels in the bottom fifth, are not car (fill_holes closed them in).
--axles=A,B: the side view's tire centres given instead, as fractions of its width (saved as
side_tires), where neither search finds thin black tire rings round pale hubs.
--light: for a white or pale vehicle on the pale backdrop (a city bus), find the backdrop by
flooding in from the border through smoothly varying, near-backdrop colours, instead of by
saturation and darkness.
Labels: 0 background, 1 paint, 2 glass, 3 black trim (bumpers, flares, strips, grille),
4 tire/wheel (the wheel discs in side view; the tire blocks in end views), 5 lamps/light parts.
Each view is cropped to the car (mirrors included in end views) and kept in sheet pixels,
with the ground row and the car's pixel extents recorded, so a model can be scaled onto it.
"""
import sys, json
import numpy as np
from PIL import Image

def components_1d(mask_cols, min_gap=12, min_len=60):
    runs, start, gap = [], None, 0
    for i, v in enumerate(mask_cols):
        if v:
            if start is None: start = i
            gap = 0; end = i
        elif start is not None:
            gap += 1
            if gap > min_gap:
                if end - start >= min_len: runs.append((start, end + 1))
                start = None
    if start is not None and end - start >= min_len: runs.append((start, end + 1))
    return runs

def fill_holes(mask):
    # Flood the background from the border; whatever it can't reach is inside the car.
    h, w = mask.shape
    outside = np.zeros_like(mask)
    stack = [(0, x) for x in range(w)] + [(h - 1, x) for x in range(w)] + [(y, 0) for y in range(h)] + [(y, w - 1) for y in range(h)]
    while stack:
        y, x = stack.pop()
        if y < 0 or x < 0 or y >= h or x >= w or outside[y, x] or mask[y, x]: continue
        outside[y, x] = True
        stack += [(y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)]
    return ~outside

def close_gaps(car, name):
    """Fill the gaps between solid car along each column (side view) or row (end views),
    leaving any gap that reaches the floor (the bottom 8%; for the end views, the bottom 30%,
    where the backdrop shows between the tires)."""
    h = car.shape[0]
    out = car.copy()
    lines = car.T if name == 'side' else car
    for i, line in enumerate(lines):
        idx = np.where(line)[0]
        if len(idx) < 2: continue
        if name == 'side':
            for a, b in zip(idx[:-1], idx[1:]):
                if b - a > 1 and b < h * 0.92: out[a:b, i] = True
        elif i < h * 0.7:
            out[i, idx[0]:idx[-1] + 1] = True
    return out

def from_bottom(cand):
    """The part of `cand` a flood from the bottom row reaches."""
    h, w = cand.shape
    out = np.zeros_like(cand)
    stack = [(h - 1, x) for x in range(w)]
    while stack:
        y, x = stack.pop()
        if y < 0 or x < 0 or y >= h or x >= w or out[y, x] or not cand[y, x]: continue
        out[y, x] = True
        stack += [(y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)]
    return out

def flood_backdrop(im, bg, step=4, reach=20):
    """The backdrop: what a flood from the border reaches through near-backdrop colours that change
    by at most `step` from pixel to pixel (a body's edge always has a highlight or a shade)."""
    from collections import deque
    im = im.astype(int)
    h, w, _ = im.shape
    far = np.abs(im - bg[None, None, :]).max(axis=2)
    out = np.zeros((h, w), bool)
    q = deque([(0, x) for x in range(w)] + [(h - 1, x) for x in range(w)] + [(y, 0) for y in range(h)] + [(y, w - 1) for y in range(h)])
    for y, x in q: out[y, x] = True
    while q:
        y, x = q.popleft(); c = im[y, x]
        for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if 0 <= yy < h and 0 <= xx < w and not out[yy, xx] and far[yy, xx] < reach and np.abs(im[yy, xx] - c).max() <= step:
                out[yy, xx] = True; q.append((yy, xx))
    return out

def black_blobs(lab):
    """Side view: the centers of the two widest runs of columns mostly black in the bottom 15%."""
    import score
    g = score.ground_row(lab)
    top = np.where((lab[:g] > 0).any(axis=1))[0][0]
    band = lab[int(g - 0.15 * (g - top)):g]
    frac = (band == 3).mean(axis=0)
    w = lab.shape[1]
    on = frac > 0.45
    on[:int(0.04 * w)] = False; on[int(0.96 * w):] = False
    runs, start = [], None
    for x, v in enumerate(list(on) + [False]):
        if v and start is None: start = x
        if not v and start is not None: runs.append((start, x)); start = None
    runs = sorted((r for r in runs if r[1] - r[0] > 0.025 * w), key=lambda r: r[0] - r[1])[:2]
    return sorted((a + b) / 2 for a, b in runs)

def mark_tires(lab, hint=None):
    """Side view: each tire (the largest circle standing on the ground whose outer band is mostly
    black) becomes 4, rubber and all."""
    import score
    g = score.ground_row(lab)
    top = np.where((lab[:g] > 0).any(axis=1))[0][0]
    yy, xx = np.mgrid[:lab.shape[0], :lab.shape[1]]
    for c in score.tire_centers(lab, hint):
        best = None
        for R in np.arange(0.12, 0.45, 0.005) * (g - top):
            d = np.hypot(yy - (g - R), xx - c)
            ring = (d < R) & (d > 0.85 * R) & (yy < g)
            if ring.any() and (lab[ring] == 3).mean() > 0.5: best = R
        if best:
            lab[(np.hypot(yy - (g - best), xx - c) < best * 1.03) & (lab == 3)] = 4

def classify(rgb):
    r, g, b = rgb[..., 0].astype(int), rgb[..., 1].astype(int), rgb[..., 2].astype(int)
    mx, mn = np.maximum(np.maximum(r, g), b), np.minimum(np.minimum(r, g), b)
    lum = (r * 3 + g * 6 + b) / 10
    sat = (mx - mn) / np.maximum(mx, 1)
    return r, g, b, lum, sat

def options(args):
    """The sheet's flags, as keyword arguments for main()."""
    get = lambda k, d: type(d)(args[args.index(k) + 1]) if k in args else d
    return dict(tint=get('--tint', 0), glass_sat=get('--glass-sat', 1.0), glass_lum=get('--glass-lum', 150), floor='--floor-cut' in args, white='--white' in args, reflection='--reflection' in args,
                light='--light' in args, shadow='--shadow' in args, tires='--tires' in args, blobs='--blobs' in args, light_floor='--light-floor' in args,
                axles=next(([float(v) for v in f.split('=')[1].split(',')] for f in args if f.startswith('--axles=')), None))

def boat_solid(crop, bg, faint=False):
    """A boat: anything off the backdrop's colour (white hulls are only a little lighter than
    it; the backdrop itself varies by 5 at most), less the floor's soft shadow, peeled up from the bottom of each column."""
    r, g, b, lum, sat = classify(crop)
    d = np.abs(crop.astype(int) - bg[None, None, :]).max(axis=2)
    solid = (d > 8) | (sat > 0.18)
    bl = (bg * [3, 6, 1]).sum() / 10
    # The shadow is the backdrop's own warm grey, darkened: as warm as it, no warmer (a dark
    # hull's shading is warmer, a keel's grey neutral), and not near black (a black bottom).
    warm = (r - b) / np.maximum(lum, 1)
    shadow = (lum < bl + 2) & (lum > (bl - 30 if faint else 62)) & (sat < 0.14) & (warm > 0.04) & (warm < 0.14)
    for x in range(solid.shape[1]):
        ys = np.where(solid[:, x])[0]
        miss = 0
        for y in ys[::-1]:
            # A stray pixel or two in the shadow doesn't stop the peel.
            miss = 0 if shadow[y, x] else miss + 1
            if miss > 2: break
            solid[y, x] = False
        for y in ys[::-1][:max(0, len(ys))]:
            if solid[y, x]: break
        # Put back what the peel ate above the last stop (the 1-2 pixels it skipped).
        if miss > 2:
            for y in ys[::-1]:
                if solid[y, x]: break
                if not shadow[y, x]: solid[y, x] = True
    # Threads left hanging below the hull from the shadow: runs a few pixels wide in the
    # bottom fifth.
    h = solid.shape[0]
    rows = np.where(solid.any(axis=1))[0]
    if len(rows):
        y0 = int(rows[-1] - 0.2 * (rows[-1] - rows[0]))
        for y in range(y0, rows[-1] + 1):
            row = solid[y]; x = 0
            while x < len(row):
                if row[x]:
                    e = x
                    while e < len(row) and row[e]: e += 1
                    if e - x < 4: row[x:e] = False
                    x = e
                else: x += 1
    return largest(solid)

def largest(mask, keep=0.002):
    """The mask's big pieces only: specks and stray marks off the boat go (4-connected)."""
    h, w = mask.shape
    seen = np.zeros_like(mask); out = np.zeros_like(mask)
    for y0, x0 in zip(*np.where(mask)):
        if seen[y0, x0]: continue
        stack, cells = [(y0, x0)], []
        seen[y0, x0] = True
        while stack:
            y, x = stack.pop(); cells.append((y, x))
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < h and 0 <= xx < w and mask[yy, xx] and not seen[yy, xx]:
                    seen[yy, xx] = True; stack.append((yy, xx))
        if len(cells) > keep * h * w:
            ys, xs = zip(*cells); out[list(ys), list(xs)] = True
    return out

# Outlines marked by hand (sheet pixels, top half), unioned into a boat's mask where its paint
# is the backdrop's own grey and no colour test can find it: the speedboat's white lower hull,
# visible to the eye only by its soft shading (traced from contrast-boosted crops).
HAND = {
    'speedboat': {
        'side': [(400, 201), (470, 225), (530, 255), (590, 280), (650, 296), (750, 303), (1000, 306), (1265, 303), (1290, 290), (1290, 215), (430, 205)],
        'front': [(85, 230), (100, 255), (110, 268), (140, 300), (160, 312), (200, 345), (203, 346), (240, 312), (262, 300), (290, 268), (300, 255), (312, 230)],
        'rear': [(1462, 265), (1470, 290), (1490, 310), (1500, 318), (1540, 322), (1570, 335), (1600, 345), (1620, 335), (1650, 322), (1690, 318), (1700, 310), (1715, 290), (1720, 265)],
    },
}

def polygon_mask(shape, pts):
    from PIL import ImageDraw
    img = Image.new('1', (shape[1], shape[0]), 0)
    ImageDraw.Draw(img).polygon(pts, fill=1)
    return np.asarray(img, bool)

# Per-sheet settings where the defaults (tuned on a saturated paint) misread the car:
#   car_diff: also car where any channel differs from the backdrop by more than this (silver paint)
#   lamp_lum: neutral pixels brighter than this are lamps and chrome (default 175)
#   black_sat, black_lum: trim is darker than black_lum and less saturated than black_sat
#   glass_br: glass is bluer than red by more than this (default 12)
#   fill_above: in end views, fill enclosed holes (chrome near the backdrop's color) above this
#     fraction of the height
#   fill_side: fill enclosed holes in the side view too, above fill_above
#   floor_cut: in end views, only tire black stands in this bottom fraction of the rows (a grey
#     floor shadow under silver paint)
#   warm: also car where red exceeds blue by more than this in a light pixel (a cream roof)
#   floor_paint: in every view, paint and light in this bottom fraction of the rows are the floor's shadow
#   low_lum: in the bottom quarter, light unsaturated pixels brighter than this are floor shadow
OPTIONS = {
    'suv-ford-explorer': dict(car_diff=30, lamp_lum=200, low_lum=150, glass_br=7, fill_above=0.3, fill_side=True, floor_cut=0.035),
    'offroad-land-rover-110': dict(black_sat=0.16, warm=14, floor_paint=0.035, fill_above=0.3),
    'pickup-toyota-hilux': dict(floor_paint=0.035),
}

def main(path, out, half='top', kind='car', faint=False, tint=0, glass_sat=1.0, glass_lum=150, floor=False, white=False, reflection=False,
         light=False, shadow=False, tires=False, blobs=False, axles=None, light_floor=False):
    """kind 'bike': thin frames, so nothing is filled in, and no glass (bike paint is often blue)."""
    hand = HAND.get(__import__('pathlib').Path(path).stem, {}) if kind == 'boat' else {}
    from pathlib import Path
    o = dict(fill_side=False, warm=None, floor_paint=None, floor_cut=None, fill_above=None, car_diff=None, lamp_lum=175, black_sat=0.35, black_lum=75, low_lum=110, glass_br=12)
    o.update(OPTIONS.get(Path(path).stem, {}))
    im = np.asarray(Image.open(path).convert('RGB'))
    H, W, _ = im.shape
    top = im[: H // 2] if half == 'top' else im[H // 2:]
    r, g, b, lum, sat = classify(top)
    bg = np.median(top[:20].reshape(-1, 3), axis=0)
    # Car: saturated, or darker than the backdrop by more than a soft shadow is.
    def body(crop, sat, lum):
        m = (sat > 0.18) | (lum < bg.mean() - 75)
        if o['car_diff'] is not None: m |= np.abs(crop.astype(int) - bg[None, None, :]).max(axis=2) > o['car_diff']
        if o['warm'] is not None: m |= warm(crop)
        return m
    def warm(crop):
        c = crop.astype(int)
        return (c[..., 0] - c[..., 2] > o['warm']) & (c.sum(axis=2) > 450) if o['warm'] is not None else np.zeros(crop.shape[:2], bool)
    solid = body(top, sat, lum) if kind != 'boat' else boat_solid(top, bg, faint)
    if kind == 'bike':
        # Tall mirrors on the obliques below can reach over the halfway line: cut at the last
        # clear band of rows above the bottom.
        rows = solid.any(axis=1)
        if rows[-1]:
            y = len(rows) - 1
            while y > 0 and not rows[y - 6:y].sum() == 0: y -= 1
            top = top.copy(); top[y:] = bg.astype(np.uint8)
            r, g, b, lum, sat = classify(top)
            solid = body(top, sat, lum)
    if light:
        backdrop = flood_backdrop(top, bg)
        solid |= ~backdrop
    views = components_1d(solid.any(axis=0))
    assert len(views) == 3, views
    res = {}
    for name, (x0, x1) in zip(['front', 'side', 'rear'], views):
        crop = top[:, x0:x1]
        r, g, b, lum, sat = classify(crop)
        car = body(crop, sat, lum) if kind != 'boat' else boat_solid(crop, bg, faint)
        if light: car |= ~backdrop[:, x0:x1]
        if name in hand:
            pts = [(x - x0, y) for x, y in hand[name]]
            poly = polygon_mask(car.shape, pts)
            # Below the traced hull's lower half only the drives and propellers stand: the rest
            # is the floor's shadow, browner there than the peel takes.
            warm = (r - b) / np.maximum(lum, 1)
            under = np.zeros_like(car); under[max(y for _, y in pts) - 50:] = True
            car = (car & ~(under & ~poly & (warm > 0.04) & (lum > 62) & (sat < 0.35))) | poly
        rows = np.where(car.sum(axis=1) > (2 if kind == 'boat' else 0))[0]
        y0, y1 = rows[0], rows[-1] + 1
        boat = car[y0:y1]
        car = fill_holes(car[y0:y1]) if kind == 'car' else car[y0:y1]
        crop = crop[y0:y1]; r, g, b, lum, sat = classify(crop)
        if kind == 'boat':
            # White parts as light as the backdrop leave holes inside the outline: fill them.
            car = fill_holes(boat)
        elif light:
            # Pale paint is near the backdrop too: only what the flood reached is backdrop, and
            # only what's darker than the backdrop low down is the floor's shadow.
            low = np.zeros_like(car); low[int(car.shape[0] * 0.75):] = True
            near = backdrop[y0:y1, x0:x1]
            car &= ~near & ~(low & (lum > 110) & (sat < 0.18) & (lum < (bg[0] * 3 + bg[1] * 6 + bg[2]) / 10 - 10))
            # Pale panels the flood seeped into through a gap are still inside the outline.
            car = fill_holes(car)
            if light_floor:
                band = np.zeros_like(car); band[int(car.shape[0] * 0.8):] = True
                car &= ~from_bottom(band & (sat < 0.2) & (lum > 55))
        else:
            # Backdrop seen under the body, and the floor's shadow, are not car: near-backdrop
            # colours anywhere, and in the bottom quarter anything but tire black or paint.
            near = (np.abs(crop.astype(int) - bg[None, None, :]).max(axis=2) < 24) & ~warm(crop)
            low = np.zeros_like(car); low[int(car.shape[0] * 0.75):] = True
            car &= ~near & ~(low & (lum > o['low_lum']) & (sat < 0.18))
            if name != 'side' and kind == 'car':
                filled = fill_holes(car)
                car = filled & ~near
                if o['fill_above'] is not None:
                    car[: int(car.shape[0] * (1 - o['fill_above']))] |= filled[: int(car.shape[0] * (1 - o['fill_above']))]
            elif name == 'side' and o['fill_side']:
                # Silver panels near the backdrop's color: fill what the body encloses, above the wheels' hubs.
                cut = int(car.shape[0] * (1 - o['fill_above']))
                car[:cut] |= fill_holes(car)[:cut]
            if white:
                car = close_gaps(car, name)
            if floor and name != 'side':
                car &= ~(low & (lum > 110) & (sat < 0.18))
            if reflection and name != 'side':
                h0 = int(car.shape[0] * 0.75)
                for x in range(car.shape[1]):
                    gap = np.where(~car[h0:, x])[0]
                    if len(gap) and car[:h0 + gap[0], x].any():
                        car[h0 + gap[0]:, x] = False
        if shadow:
            band = np.zeros_like(car); band[int(car.shape[0] * 0.86):] = True
            car &= ~(band & (lum > 50) & (lum < 150) & (sat < 0.22))
        lab = np.zeros(car.shape, np.uint8)
        lab[car] = 1
        glass = car & (b > r + o['glass_br']) & (b >= g + tint) & (lum < glass_lum) & (sat < glass_sat) & (kind != 'bike') & ((sat < 0.4) if kind == 'boat' else True)
        black = car & (lum < o['black_lum']) & (sat < o['black_sat']) & ~glass
        if kind == 'bike':
            # Bikes' black parts are dark greys, tinted: their facets run lighter than a car's trim.
            black = car & (((lum < 110) & (sat < 0.3)) | (lum < 45))
        lampish = car & (((r > 200) & (g > 120) & (b < 90) & (r - g < 110)) | ((lum > o['lamp_lum']) & (sat < 0.12)))
        lab[black] = 3
        lab[glass] = 2
        lab[lampish] = 5
        if o['floor_cut'] is not None and name != 'side':
            n = int(lab.shape[0] * o['floor_cut'])
            lab[-n:][lab[-n:] != 3] = 0
        if o['floor_paint'] is not None:
            n = max(1, int(lab.shape[0] * o['floor_paint']))
            lab[-n:][(lab[-n:] == 1) | (lab[-n:] == 5)] = 0
        if blobs and name == 'side':
            res_tires = black_blobs(lab)
        if axles and name == 'side':
            res_tires = [a * lab.shape[1] for a in axles]
        if tires and name == 'side':
            mark_tires(lab, res_tires if blobs or axles else None)
        res[name] = dict(lab=lab, x0=int(x0), y0=int(y0 + (0 if half == 'top' else H // 2)))
    np.savez_compressed(out, **{k: v['lab'] for k, v in res.items()}, **({'side_tires': np.array(res_tires)} if blobs or axles else {}))
    json.dump({k: dict(x0=v['x0'], y0=v['y0'], w=int(v['lab'].shape[1]), h=int(v['lab'].shape[0])) for k, v in res.items()}, open(out.replace('.npz', '.json'), 'w'))
    pal = np.array([[245, 245, 245], [200, 60, 60], [60, 110, 170], [40, 40, 40], [120, 120, 120], [250, 210, 80]], np.uint8)
    strip = [pal[res[k]['lab']] for k in ['front', 'side', 'rear']]
    hh = max(s.shape[0] for s in strip)
    canvas = np.full((hh, sum(s.shape[1] for s in strip) + 40, 3), 255, np.uint8)
    x = 0
    for s in strip:
        canvas[:s.shape[0], x:x + s.shape[1]] = s; x += s.shape[1] + 20
    Image.fromarray(canvas).save(out.replace('.npz', '-labels.png'))

if __name__ == '__main__':
    # --faint: the hull's own shade is the shadow's grey (a white lower hull); peel only the faint shadow.
    main(sys.argv[1], sys.argv[2], kind='bike' if '--bike' in sys.argv else 'boat' if '--boat' in sys.argv else 'car', faint='--faint' in sys.argv, **options(sys.argv[3:]))
