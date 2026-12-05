"""Score a model's three straight views against a sheet's label maps (specs/50-vehicle-silhouettes.md#closer-fit).

node scripts/vehicles/sheets/export.mjs hatchback > model.jsonl
python3 scripts/vehicles/sheets/extract.py docs/vehicle-references/<sheet>.png ref.npz
python3 scripts/vehicles/sheets/score.py ref.npz model.jsonl out.png
Both are normalized to the car's own bounds: side by nose..tail and ground..roof, the end
views by the body's width (mirrors left out) and ground..roof. Prints IoU of the outline, the
glass and the black trim (wheels masked out of both), and writes a review image.
"""
import sys, json
import numpy as np
from PIL import Image, ImageDraw

N = 400  # grid width per view
# 'boat': the bottom is the keel's (below the model's origin), every view spans its full width,
# enclosed gaps (between stays and mast, rails and deck) count as inside, as the sheet's mask
# fills them, and glass is a greyish blue, not a bright blue hull.
KIND = 'car'

def _ground_naive(lab):
    rows = np.where((lab == 3).sum(axis=1) > 3)[0]
    return rows[-1] + 1 if len(rows) else lab.shape[0]

def tire_centers(lab, hint=None):
    """Side view: the rims are the wide gaps in paint and trim at hub height (or the extractor's
    hint, where it found the tires another way)."""
    if hint is not None and len(hint): return sorted(float(c) for c in hint)
    g = _ground_naive(lab)
    top = np.where((lab > 0).any(axis=1))[0][0]
    best = []
    for f in np.linspace(0.14, 0.26, 7):
        r = int(g - f * (g - top))
        rim = (lab[r] == 0) | (lab[r] == 5)
        runs, start = [], None
        for x, v in enumerate(rim):
            if v and start is None: start = x
            if not v and start is not None:
                runs.append((start, x)); start = None
        runs = [(a, b) for a, b in runs if b - a > 0.035 * lab.shape[1] and a > 0 and b < lab.shape[1] - 1]
        if len(runs) >= 2:
            runs.sort(key=lambda c: c[1] - c[0], reverse=True)
            cand = sorted((a + b) / 2 for a, b in runs[:2])
            width = sum(b - a for a, b in runs[:2])
            best.append((width, cand))
    found = max(best)[1] if best else []
    W = lab.shape[1]
    if len(found) == 2 and 0.45 * W < found[1] - found[0] < 0.72 * W and 0.08 * W < found[0] < 0.35 * W:
        return found
    # Rims painted like the body (silver), or open air under a tall body: the tires where they
    # meet the floor, or else the outermost black runs just above it.
    return tire_contacts(lab, g, top) or outer_tires(lab, g, top)

def outer_tires(lab, g, top):
    """Side view: the outermost two black runs at 4% of the height, the tires' centers."""
    W = lab.shape[1]
    row = lab[int(g - 0.04 * (g - top))] == 3
    runs, start = [], None
    for x, v in enumerate(row):
        if v and start is None: start = x
        if not v and start is not None:
            runs.append((start, x)); start = None
    runs = [(a, b) for a, b in runs if b - a > 0.04 * W]
    return [(runs[0][0] + runs[0][1]) / 2, (runs[-1][0] + runs[-1][1]) / 2] if len(runs) >= 2 else []

def tire_contacts(lab, g, top):
    """Side view, dark wheels (no rim gaps to find): the two tires where they meet the floor,
    above the floor's shadow, between 3.5% and 8% of the height."""
    W = lab.shape[1]; found = []
    for f in np.linspace(0.035, 0.08, 10):
        row = np.append(lab[int(g - 1 - f * (g - top))] > 0, False)
        runs, start = [], None
        for x, v in enumerate(row):
            if v and start is None: start = x
            if not v and start is not None:
                if runs and start - runs[-1][1] < 0.03 * W: runs[-1] = (runs[-1][0], x)
                else: runs.append((start, x))
                start = None
        runs = sorted(sorted(runs, key=lambda c: c[1] - c[0], reverse=True)[:2])
        if len(runs) == 2 and min(b - a for a, b in runs) > 0.04 * W:
            found.append([(a + b) / 2 for a, b in runs])
    return list(np.median(found, axis=0)) if found else []

def ground_row(lab):
    return _ground_naive(lab)

def body_span(lab, y0, y1):
    """Column extent of the widest row between fractions y0..y1 of the height (above ground)."""
    g = ground_row(lab); h = g
    best = (0, lab.shape[1])
    wmax = -1
    for y in range(int(g - h * y1), int(g - h * y0)):
        cols = np.where(lab[y] > 0)[0]
        if len(cols) and cols[-1] - cols[0] > wmax: wmax = cols[-1] - cols[0]; best = (cols[0], cols[-1] + 1)
    return best

def wheel_circles(lab, g, top):
    """Side view of a bike: each tire is a black ring standing on the floor. The two contact
    patches on the bottom rows give the centers' columns; the radius is the ring that is black
    just inside its edge and not just outside, over its lower half (fenders cover the top)."""
    H = g - top; w = lab.shape[1]
    black = lab == 3
    foot = black[g - max(2, int(0.01 * H)):g].any(axis=0)
    runs, start = [], None
    for x, v in enumerate(list(foot) + [False]):
        if v and start is None: start = x
        if not v and start is not None: runs.append((start, x)); start = None
    runs = sorted(runs, key=lambda r: r[1] - r[0], reverse=True)[:2]
    centers = sorted((a + b) / 2 for a, b in runs)
    # Below the hub (rows grow downward), clear of the floor right under the tire.
    ang = np.concatenate([np.linspace(0.1 * np.pi, 0.38 * np.pi, 18), np.linspace(0.62 * np.pi, 0.9 * np.pi, 18)])
    out = []
    for c0 in centers:
        best = (-1, 0, 0)
        for r, k in [(r, k) for r in range(int(0.12 * H), int(0.38 * H)) for k in range(0, 9, 2)]:
            cy = g - r - k  # the floor row may sit a few pixels under the tire's bottom
            for cx in range(int(c0 - 0.03 * w), int(c0 + 0.03 * w) + 1):
                def ring(rad):
                    ys = (cy + rad * np.sin(ang)).astype(int); xs = (cx + rad * np.cos(ang)).astype(int)
                    ok = (ys >= 0) & (ys < lab.shape[0]) & (xs >= 0) & (xs < w)  # off the crop: backdrop
                    return np.where(ok, black[np.clip(ys, 0, lab.shape[0] - 1), np.clip(xs, 0, w - 1)], False).mean()
                sc = ring(r - 3) - ring(r + 3)
                if sc > best[0]: best = (sc, cx, r, k)
        # The first (smallest) best ring has its outer probe just clear of the tire: that's the edge.
        out.append((best[1], best[2] + 3, best[3]))
    return out

def discs(shape, circles, g):
    """Cells inside each (center column, radius) wheel standing on row g."""
    Y, X = np.mgrid[0:shape[0], 0:shape[1]]
    m = np.zeros(shape, bool)
    for cx, r, k in circles: m |= (X - cx) ** 2 + (Y - (g - r - k + 3)) ** 2 <= r * r
    return m

def wheel_height(side):
    """A bike's tire diameter as a share of its height, from the side view."""
    g = ground_row(side); top = np.where((side[:g] > 0).any(axis=1))[0][0]
    return 2 * max(r for _, r, _ in wheel_circles(side, g, top)) / (g - top)

# Sheets with chrome trim (`--chrome` to fixture.py, CHROME=1 here): chrome highlights near the
# backdrop's colour are cut out as backdrop; in the end views, fill what the car encloses above
# its lower 30% (below that, the backdrop seen under the body is enclosed by the floor's shadow).
CHROME = __import__('os').environ.get('CHROME') == '1'
# Sheets whose floor under the car reads as car (`--floor`, FLOOR=1): a warm reflection of the
# paint. In the end views, clear the floor band between the tires of everything, not only black;
# in the side view, clear it higher, to 8.5% of the height, away from the tires.
FLOOR = __import__('os').environ.get('FLOOR') == '1'
# Side view: sky seen through a roll bar or an open frame isn't body; fill holes over the wheels only.
ROLL_BAR = False
# Side view: fill the spoke gaps only within the wheels' own columns, not the floor between
# them (`--wheel-cols`): pale sheets whose floor the hole fill closes in.
WHEEL_COLS = False
# Sheets with a roof antenna standing above the rest in an end view (`--fin`, FIN=1): the car's
# top there is the roof's, not the antenna's tip.
FIN = __import__('os').environ.get('FIN') == '1'


def hull_bottom(grid):
    """A boat's frame stands on its hull's bottom: the lowest row at least a fifth of the view
    wide. Keels, drives and propellers below it are left out (judged by eye: their reach is the
    boat's spec, which the sheets draw short)."""
    wide = np.where((grid > 0).sum(axis=1) >= 0.2 * grid.shape[1])[0]
    return grid[:wide[-1] + 1] if len(wide) else grid

def norm_ref(lab, view, kind='car', tire=None, tires=None):
    """tire: a bike's tire diameter over its height (wheel_height), to mark the tire in the end views.
    tires: the side view's tire centres, where the extractor found them (side_tires)."""
    if KIND == 'boat':
        rows = np.where((lab > 0).any(axis=1))[0]; cols = np.where((lab > 0).any(axis=0))[0]
        top, g = rows[0], rows[-1] + 1; x0, x1 = cols[0], cols[-1] + 1; H = g - top
        out = np.zeros((int(N * H / (x1 - x0)) + 1, N), np.uint8)
        ys = top + (np.arange(out.shape[0]) + 0.5) * (H / out.shape[0])
        xs = x0 + (np.arange(N) + 0.5) * ((x1 - x0) / N)
        R = hull_bottom(lab[np.clip(ys.astype(int), 0, lab.shape[0] - 1)][:, np.clip(xs.astype(int), 0, lab.shape[1] - 1)])
        return R, N / R.shape[0]
    g = ground_row(lab)
    rows = np.where((lab[:g] > 0).any(axis=1))[0]
    top = rows[0]
    if view == 'side' or kind == 'bike':
        cols = np.where((lab[:g] > 0).any(axis=0))[0]; x0, x1 = cols[0], cols[-1] + 1
    else:
        x0, x1 = body_span(lab[:g], 0.12, 0.55)
        if FIN:
            mid, reach = (x0 + x1) / 2, 0.06 * (x1 - x0)
            while np.all(np.abs(np.where(lab[top] > 0)[0] - mid) < reach): top += 1
    H = g - top
    if kind == 'bike':
        # Wheels as solid discs (spokes and rims aside); the floor's shadow off, under the tires.
        lab = lab.copy()
        if view == 'side':
            cs = wheel_circles(lab, g, top)
            lab[int(g - 0.035 * H):g][~discs(lab.shape, cs, g)[int(g - 0.035 * H):g]] = 0
            lab[discs(lab.shape, cs, g)] = 4
        elif tire:
            # The tire end on: the dark column standing on the floor, up to the tire's top.
            foot = np.where(lab[g - max(2, int(0.02 * H)):g].any(axis=0))[0]
            mid = int((foot.min() + foot.max()) / 2)
            dark = (lab[int(g - 0.15 * H):g] == 3).any(axis=0)
            c0, c1 = mid, mid + 1
            while c0 > 0 and dark[c0 - 1]: c0 -= 1
            while c1 < len(dark) and dark[c1]: c1 += 1
            band = lab[int(g - tire * H):g, c0:c1]
            band[band > 0] = 4
    elif view == 'side':
        # The contact shadow along the floor: keep only what's under the tires there.
        lab = lab.copy()
        cs = tire_centers(lab, tires); rr = 0.075 * (x1 - x0)
        cols = np.arange(lab.shape[1])
        keep = np.zeros(lab.shape[1], bool)
        for c in cs: keep |= np.abs(cols - c) < rr
        lab[int(g - (0.085 if FLOOR else 0.035) * H):g, ~keep] = 0
        # Spoke gaps are holes in the wheels; the floor now open, fill what's enclosed (with
        # ROLL_BAR, only over the wheels: not the sky seen through a roll bar or an open frame).
        import extract
        # Only within the wheels' own columns: the floor between them isn't a spoke gap.
        inside = extract.fill_holes(lab[:g] > 0) & (lab[:g] == 0)
        if ROLL_BAR: inside &= keep[None, :]
        if WHEEL_COLS:
            wheel_cols = np.zeros(lab.shape[1], bool)
            for c in cs: wheel_cols |= np.abs(cols - c) < 1.6 * rr
            inside &= wheel_cols[None, :]
        lab[:g][inside] = 4
    else:
        # The floor's shadow under the end views: only the tires stand on the floor.
        lab = lab.copy(); span = x1 - x0
        mid = np.ones(lab.shape[1], bool); mid[:int(x0 + 0.16 * span)] = False; mid[int(x1 - 0.16 * span):] = False
        lab[int(g - 0.06 * H):g, mid] = np.where((lab[int(g - 0.06 * H):g, mid] == 3) | FLOOR, 0, lab[int(g - 0.06 * H):g, mid])
        if CHROME:
            import extract
            cut = int(g - 0.3 * H)
            lab[:cut][extract.fill_holes(lab[:cut] > 0) & (lab[:cut] == 0)] = 1
    out = np.zeros((int(N * H / (x1 - x0)) + 1, N), np.uint8)
    ys = top + (np.arange(out.shape[0]) + 0.5) * (H / out.shape[0])
    xs = x0 + (np.arange(N) + 0.5) * ((x1 - x0) / N)
    return lab[np.clip(ys.astype(int), 0, lab.shape[0] - 1)][:, np.clip(xs.astype(int), 0, lab.shape[1] - 1)], (x1 - x0) / H

def tri_class(c, part, kind='car'):
    if part == 'wheel': return 4
    r, g, b = c[:3]
    # Bikes: light, unsaturated silver, which the sheet's cut can't see on its backdrop.
    if kind == 'bike' and (max(r, g, b) - min(r, g, b)) / max(r, g, b, 1e-6) < 0.18 and (3 * r + 6 * g + b) / 10 > 145 / 255: return 0
    if b > r + 0.08 and g > r and b < 0.72 and (KIND != 'boat' or (b - r) / b < 0.7): return 2
    if max(r, g, b) < 0.36 and max(r, g, b) - min(r, g, b) < 0.08: return 3
    if r > 0.9 and g > 0.85: return 5
    if r > 0.85 and 0.5 < g < 0.75 and b < 0.3: return 5
    return 1

def render(model, view, aspect_ref, kind='car'):
    tris = []
    for p in model['parts']:
        v = np.array(p['v']).reshape(-1, 3, 3)
        c = np.array(p['c']).reshape(-1, 3, 4).mean(axis=1) / 255
        for t, col in zip(v, c): tris.append((t, tri_class(col, p['name'], kind)))
    allv = np.concatenate([t for t, _ in tris])
    if view == 'side':
        u = lambda P: P[:, 2]; depth = lambda P: P[:, 0].mean()
    elif view == 'front':
        u = lambda P: -P[:, 0]; depth = lambda P: P[:, 2].mean()
    else:
        u = lambda P: P[:, 0]; depth = lambda P: -P[:, 2].mean()
    U = u(allv); top = allv[:, 1].max(); bottom = min(0.0, allv[:, 1].min()) if KIND == 'boat' else 0.0
    if view == 'side': u0, u1 = U.min(), U.max()
    else:
        # Framed like the sheet: by the body's width below 55% of the height (mirrors left out).
        body = np.concatenate([t for t, k in tris if k != 4]); hw = np.abs(body[body[:, 1] < 0.55 * top][:, 0]).max()
        wheel = np.concatenate([t for t, k in tris if k == 4] or [body]); hw = max(hw, np.abs(wheel[:, 0]).max())
        u0, u1 = -hw, hw
    if KIND == 'boat': u0, u1 = U.min(), U.max()
    H = top - bottom
    rows = int(N * H / (u1 - u0)) + 1
    img = np.zeros((rows, N), np.uint8); zb = np.full((rows, N), np.inf)
    for t, k in tris:
        px = (u(t) - u0) / (u1 - u0) * N; py = (top - t[:, 1]) / H * rows; pz = depth(t[None].repeat(1, 0)[0]) if False else None
        dz = {'side': t[:, 0], 'front': t[:, 2], 'rear': -t[:, 2]}[view]
        x0, x1 = int(max(0, np.floor(px.min()))), int(min(N - 1, np.ceil(px.max())))
        y0, y1 = int(max(0, np.floor(py.min()))), int(min(rows - 1, np.ceil(py.max())))
        if x1 < x0 or y1 < y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        (ax, bx, cx), (ay, by, cy) = px, py
        den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(den) < 1e-9: continue
        l1 = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / den
        l2 = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / den
        l3 = 1 - l1 - l2
        inside = (l1 >= -1e-6) & (l2 >= -1e-6) & (l3 >= -1e-6)
        Z = l1 * dz[0] + l2 * dz[1] + l3 * dz[2]
        sub = zb[y0:y1 + 1, x0:x1 + 1]; lab = img[y0:y1 + 1, x0:x1 + 1]
        win = inside & (Z < sub - 1e-5)
        sub[win] = Z[win]; lab[win] = k
    FRAME[view] = (u0, u1, top, rows)
    if KIND == 'boat':
        import extract
        img[extract.fill_holes(img > 0) & (img == 0)] = 1
        img = hull_bottom(img)
        return img, N / img.shape[0]
    return img, (u1 - u0) / H

FRAME = {}

def model_discs(model, view, shape):
    """The model's wheels as solid discs in its side view, as the sheet's are (bikes)."""
    u0, u1, top, rows = FRAME[view]
    Y, X = np.mgrid[0:shape[0], 0:shape[1]] + 0.5
    m = np.zeros(shape, bool)
    for w in model['wheels']:
        cx = (w['p'][2] - u0) / (u1 - u0) * N; cy = (top - w['p'][1]) / top * rows
        rx = w['r'] / (u1 - u0) * N; ry = w['r'] / top * rows
        m |= ((X - cx) / rx) ** 2 + ((Y - cy) / ry) ** 2 <= 1
    return m

def dilated(a, d):
    """Grow a mask by d cells each way, so thin tubes a cell apart still overlap."""
    if d <= 0: return a
    p = np.pad(a, d); out = np.zeros_like(a)
    for dy in range(2 * d + 1):
        for dx in range(2 * d + 1): out |= p[dy:dy + a.shape[0], dx:dx + a.shape[1]]
    return out

def iou(a, b):
    u = (a | b).sum(); return (a & b).sum() / u if u else 1.0

def main(refp, modp, out, kind='car', dilate=0):
    """kind 'bike': wheels as discs, lamps as paint, a paint score; dilate in cells of a 128-wide grid."""
    ref = np.load(refp); model = json.loads(open(modp).readline())
    d = int(round(dilate * N / 128))
    D = lambda a: dilated(a, d)
    pal = np.array([[245, 245, 245], [200, 70, 70], [60, 110, 170], [40, 40, 40], [150, 150, 150], [250, 210, 80]], np.uint8)
    panels, scores = [], {}
    tire = wheel_height(ref['side']) if kind == 'bike' else None
    for view in ['front', 'side', 'rear']:
        R, ar = norm_ref(ref[view], view, kind, tire, ref['side_tires'] if 'side_tires' in ref else None)
        M, am = render(model, view, ar, kind)
        if kind == 'bike':
            if view == 'side': M[model_discs(model, view, M.shape)] = 4
            R = np.where(R == 5, 1, R); M = np.where(M == 5, 1, M)
        # Shape, not proportions: stretch the reference to the model's aspect (proportions come
        # from the real car's dimensions; the generated sheets run tall).
        R = np.asarray(Image.fromarray(R).resize((N, M.shape[0]), Image.NEAREST))
        h = max(R.shape[0], M.shape[0])
        # Same normalized frame: pad the shorter to the bottom-aligned height.
        def pad(A):
            P = np.zeros((h, N), np.uint8); P[h - A.shape[0]:] = A; return P
        R, M = pad(R), pad(M)
        wheels = (R == 4) | (M == 4)
        s = dict(outline=iou(D(R > 0), D(M > 0)), glass=iou(R == 2, M == 2), black=iou(D((R == 3) & ~wheels), D((M == 3) & ~wheels)), aspect_ref=round(ar, 3), aspect_model=round(am, 3))
        if kind == 'bike': s['paint'] = iou(D((R == 1) & ~wheels), D((M == 1) & ~wheels))
        scores[view] = s
        # Review: reference labels, model labels, outline overlay (ref only red, model only blue).
        ov = np.full((h, N, 3), 255, np.uint8)
        ov[(R > 0) & (M > 0)] = [200, 200, 200]
        ov[(R > 0) & ~(M > 0)] = [220, 60, 60]
        ov[~(R > 0) & (M > 0)] = [60, 90, 220]
        g = (R == 2) & (M == 2); ov[g] = [60, 140, 90]
        ov[(R == 2) & ~(M == 2) & (M > 0)] = [240, 150, 150]
        ov[(M == 2) & ~(R == 2) & (R > 0)] = [150, 170, 240]
        bk = np.full((h, N, 3), 255, np.uint8)
        bk[(R > 0) | (M > 0)] = [235, 235, 235]
        rb, mb = (R == 3) & ~wheels, (M == 3) & ~wheels
        bk[rb & mb] = [90, 90, 90]; bk[rb & ~mb] = [220, 60, 60]; bk[mb & ~rb] = [60, 90, 220]
        sp = np.full((h, 8, 3), 255, np.uint8)
        panels.append(np.concatenate([pal[R], sp, pal[M], sp, ov, sp, bk], axis=1))
    W = max(p.shape[1] for p in panels)
    sheet = np.full((sum(p.shape[0] + 12 for p in panels), W, 3), 255, np.uint8)
    y = 0
    for p in panels: sheet[y:y + p.shape[0], :p.shape[1]] = p; y += p.shape[0] + 12
    Image.fromarray(sheet).save(out)
    print(json.dumps({v: {k: round(x, 3) if isinstance(x, float) else x for k, x in s.items()} for v, s in scores.items()}))

if __name__ == '__main__':
    a = sys.argv[1:]
    if '--boat' in a: KIND = 'boat'
    main(*[x for x in a if not x.startswith('--')][:3], kind='bike' if '--bike' in a else 'car', dilate=int(a[a.index('--dilate') + 1]) if '--dilate' in a else 0)
