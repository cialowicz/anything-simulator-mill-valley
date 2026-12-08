"""Aircraft sheets (specs/50-vehicle-silhouettes.md#closer-fit): cut, score and write fixtures.

The aircraft sheets are laid out front and rear on the top row, the side in the middle and two
three-quarter views below, on a plain backdrop that grey and white paint sit close to. So the
aircraft are found by how each pixel differs from a smooth fit of the backdrop: the floor's
shadows darken all three channels alike, paint shifts the hue or brightens.

python3 scripts/vehicles/sheets/air.py extract docs/vehicle-references/air/<sheet>.png out.npz
python3 scripts/vehicles/sheets/air.py score out.npz model.jsonl review.png
python3 scripts/vehicles/sheets/air.py fixture docs/vehicle-references/air/<sheet>.png <vehicle id>
(model.jsonl from scripts/vehicles/sheets/export.mjs). Labels: 0 none, 1 paint, 2 glass,
3 black (tires, anti-glare panels, intakes, markings), 4 wheel (model only), 5 lamps.
Framing: each view by the aircraft's full extents (wingtips, nose to tail, ground to fin top).
Each class scores a tolerant Dice (a cell counts if the other has one within a cell). In a
propeller's disc only the sheet's blades are left out (they stand at any angle), not the body.
Requires numpy and Pillow.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

N = 256  # cells across each view


def backdrop(im):
    """A smooth quadratic fit of the backdrop, refitted without what stands off it."""
    H, W, _ = im.shape
    ys, xs = np.mgrid[0:H:8, 0:W:8]
    S = im[ys, xs].reshape(-1, 3).astype(float)
    Y, X = ys.ravel() / H, xs.ravel() / W
    basis = lambda X, Y: np.stack([np.ones_like(X), X, Y, X * X, Y * Y, X * Y], -1)
    A = basis(X, Y)
    # Seed with the border's colour (always backdrop), then refit to what stays near the fit.
    border = np.concatenate([im[:4].reshape(-1, 3), im[-4:].reshape(-1, 3), im[:, :4].reshape(-1, 3), im[:, -4:].reshape(-1, 3)])
    keep = np.abs(S - np.median(border, 0)).max(1) < 10
    for _ in range(4):
        coef = np.linalg.lstsq(A[keep], S[keep], rcond=None)[0]
        keep = np.abs(A @ coef - S).max(1) < 9
    yy, xx = np.mgrid[0:H, 0:W]
    return basis(xx / W, yy / H) @ coef


def standing(im, bg, dark=0.6):
    ratio = im.astype(float) / np.maximum(bg, 1)
    m, spread = ratio.mean(-1), ratio.max(-1) - ratio.min(-1)
    obj = (spread > 0.03) | (m > 1.03) | (m < dark)
    # Specks: keep what has most of its neighbours.
    n = sum(np.roll(np.roll(obj, dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1))
    return obj & (n >= 4)


def components(mask):
    """4-connected components of a mask: a list of (ys, xs) index arrays."""
    h, w = mask.shape
    seen = ~mask.copy()
    out = []
    for y0 in range(h):
        for x0 in np.where(~seen[y0])[0]:
            if seen[y0, x0]:
                continue
            stack, ys, xs = [(y0, x0)], [], []
            seen[y0, x0] = True
            while stack:
                y, x = stack.pop()
                ys.append(y)
                xs.append(x)
                for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                    if 0 <= ny < h and 0 <= nx < w and not seen[ny, nx]:
                        seen[ny, nx] = True
                        stack.append((ny, nx))
            out.append((np.array(ys), np.array(xs)))
    return out


def drop_specks(mask, share=0.002):
    """Keep only components bigger than `share` of the largest: shadow flecks fall away."""
    comps = components(mask)
    big = max(len(c[0]) for c in comps)
    out = np.zeros_like(mask)
    for ys, xs in comps:
        if len(ys) >= share * big:
            out[ys, xs] = True
    return out


def fill_small_holes(mask, share=0.003):
    """Fill enclosed gaps smaller than `share` of the crop; the open frames between struts,
    wing and fuselage stay open."""
    h, w = mask.shape
    seen = mask.copy()
    out = mask.copy()
    limit = share * h * w
    for y0 in range(h):
        for x0 in np.where(~seen[y0])[0]:
            if seen[y0, x0]:
                continue
            stack, comp, edge = [(y0, x0)], [], False
            seen[y0, x0] = True
            while stack:
                y, x = stack.pop()
                comp.append((y, x))
                if y in (0, h - 1) or x in (0, w - 1):
                    edge = True
                for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                    if 0 <= ny < h and 0 <= nx < w and not seen[ny, nx]:
                        seen[ny, nx] = True
                        stack.append((ny, nx))
            if not edge and len(comp) < limit:
                ys, xs = zip(*comp)
                out[list(ys), list(xs)] = True
    return out


def runs(profile, gap, min_len):
    out, start, last = [], None, None
    for i, v in enumerate(profile):
        if v:
            if start is None:
                start = i
            last = i
        elif start is not None and i - last > gap:
            if last - start >= min_len:
                out.append((start, last + 1))
            start = None
    if start is not None and last - start >= min_len:
        out.append((start, last + 1))
    return out


def classify(crop, obj):
    r, g, b = (crop[..., i].astype(int) for i in range(3))
    mx, mn = np.maximum(np.maximum(r, g), b), np.minimum(np.minimum(r, g), b)
    lum = (r * 3 + g * 6 + b) / 10
    sat = (mx - mn) / np.maximum(mx, 1)
    lab = np.zeros(obj.shape, np.uint8)
    lab[obj] = 1
    # Glass is dark and blue against red; bluish grey paint isn't (b - r at most 15).
    glass = obj & (((b > r + 18) & (lum < 115)) | ((lum < 95) & (b > r + 10))) & (b >= g - 4) & (sat < 0.5)
    black = obj & (lum < 62) & (sat < 0.35) & ~glass
    lamp = obj & (r > 150) & (g < 95) & (b < 95)
    lab[black] = 3
    lab[glass] = 2
    lab[lamp] = 5
    return lab


def extract(path, silver=False):
    im = np.asarray(Image.open(path).convert('RGB'))
    # Silver paint (--silver) is the backdrop's own grey, shaded: anything a fifth darker than
    # the backdrop counts, since these sheets' floor shadows are faint.
    obj = standing(im, backdrop(im), 0.82 if silver else 0.6)
    # The sheet's three rows: cut at the emptiest row between the top row and the side view,
    # and between it and the three-quarter views (a row may come within a few pixels of the next).
    H = obj.shape[0]
    count = obj.sum(1)
    cut = lambda lo, hi: int(lo * H) + int(np.argmin(count[int(lo * H):int(hi * H)]))
    c1, c2 = cut(0.2, 0.45), cut(0.5, 0.8)
    bands = [(0, c1), (c1, c2)]
    top, mid = bands[0], bands[1]
    W = im.shape[1]
    cols = obj[top[0]:top[1]].sum(0) > 1
    # Some sheets (the TS-11's) put all three straight views in the top row, front, side and
    # rear from left to right, with the two three-quarter views below.
    across = runs(cols, 12, 40)
    if len(across) == 3:
        (f0, f1), (s0, s1), (r0, r1) = across
        regions = {'front': (top, (f0, f1)), 'side': (top, (s0, s1)), 'rear': (top, (r0, r1))}
    else:
        # Front on the left, rear on the right: split at the widest empty run near the middle.
        empty = runs(~cols[int(W * 0.3):int(W * 0.7)], 0, 3)
        a, b = max(empty, key=lambda r: r[1] - r[0])
        split = int(W * 0.3) + (a + b) // 2
        regions = {'front': (top, (0, split)), 'rear': (top, (split, W)), 'side': (mid, (0, W))}
    out = {}
    for view, ((y0, y1), (x0, x1)) in regions.items():
        o = drop_specks(obj[y0:y1, x0:x1])
        rows = np.where(o.any(1))[0]
        # The floor's contact shadow runs out sideways from the tires or floats: at the bottom,
        # keep only the columns the aircraft stands in a little higher up.
        # The silver TS-11's sheet draws its floor line in perspective, a tenth up the wheels.
        g, H = rows[-1] + 1, rows[-1] + 1 - rows[0]
        floor = 0.1 if silver else 0.05
        stand = o[int(g - (floor + 0.03) * H)]
        stand = stand | np.roll(stand, 2) | np.roll(stand, -2)
        o[int(g - floor * H):g, ~stand] = False
        o = drop_specks(o)
        rows, cs = np.where(o.any(1))[0], np.where(o.any(0))[0]
        o = o[rows[0]:rows[-1] + 1, cs[0]:cs[-1] + 1]
        crop = im[y0 + rows[0]:y0 + rows[-1] + 1, x0 + cs[0]:x0 + cs[-1] + 1]
        out[view] = classify(crop, fill_small_holes(o))
    return out


def resample(lab, width=N):
    h, w = lab.shape
    rows = int(round(width * h / w)) + 1
    ys = ((np.arange(rows) + 0.5) * h / rows).astype(int)
    xs = ((np.arange(width) + 0.5) * w / width).astype(int)
    return lab[np.clip(ys, 0, h - 1)][:, np.clip(xs, 0, w - 1)], w / h


# The model, drawn the same way: depth-buffered, framed by its own extents, blades left out.
def tri_class(c, part):
    if part == 'wheel':
        return 4
    r, g, b = c[:3]
    if b > r + 0.08 and g > r and b < 0.72:
        return 2
    if max(r, g, b) < 0.36 and max(r, g, b) - min(r, g, b) < 0.08:
        return 3
    return 1


AXES = {
    'side': (lambda P: P[:, 2], lambda P: P[:, 0]),
    'front': (lambda P: -P[:, 0], lambda P: P[:, 2]),
    'rear': (lambda P: P[:, 0], lambda P: -P[:, 2]),
}


def render(model, view, width=N):
    tris = []
    for p in model['parts']:
        if p['name'] == 'blade':
            continue
        v = np.array(p['v']).reshape(-1, 3, 3)
        c = np.array(p['c']).reshape(-1, 3, 4).mean(axis=1) / 255
        for t, col in zip(v, c):
            tris.append((t, tri_class(col, p['name'])))
    u, d = AXES[view]
    allv = np.concatenate([t for t, _ in tris])
    U = u(allv)
    u0, u1, top = U.min(), U.max(), allv[:, 1].max()
    rows = int(round(width * top / (u1 - u0))) + 1
    img = np.zeros((rows, width), np.uint8)
    zb = np.full((rows, width), np.inf)
    for t, k in tris:
        px = (u(t) - u0) / (u1 - u0) * width
        py = (top - t[:, 1]) / top * rows
        dz = d(t)
        x0, x1 = int(max(0, np.floor(px.min()))), int(min(width - 1, np.ceil(px.max())))
        y0, y1 = int(max(0, np.floor(py.min()))), int(min(rows - 1, np.ceil(py.max())))
        if x1 < x0 or y1 < y0:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        (ax, bx, cx), (ay, by, cy) = px, py
        den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(den) < 1e-9:
            continue
        l1 = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / den
        l2 = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / den
        l3 = 1 - l1 - l2
        inside = (l1 >= -1e-6) & (l2 >= -1e-6) & (l3 >= -1e-6)
        Z = l1 * dz[0] + l2 * dz[1] + l3 * dz[2]
        sub, lab = zb[y0:y1 + 1, x0:x1 + 1], img[y0:y1 + 1, x0:x1 + 1]
        win = inside & (Z < sub - 1e-5)
        sub[win] = Z[win]
        lab[win] = k
    # Propeller discs (and, side on, their plane), from each hub and the blades' reach.
    skip = np.zeros_like(img, bool)
    yy, xx = np.mgrid[0:rows, 0:width]
    for b in model.get('blades', []):
        hub, R = np.array(b['hub']), b['r']
        hu = u(hub[None])[0]
        cx_, cy_ = (hu - u0) / (u1 - u0) * width, (top - hub[1]) / top * rows
        sx, sy = width / (u1 - u0), rows / top
        if view == 'side':
            skip |= (np.abs(xx + 0.5 - cx_) <= 0.25 * sx + 1) & (np.abs(yy + 0.5 - cy_) <= R * sy + 1)
        else:
            skip |= ((xx + 0.5 - cx_) / sx) ** 2 + ((yy + 0.5 - cy_) / sy) ** 2 <= (R + 0.1) ** 2
    return img, skip, (u1 - u0) / top


def grow(a):
    """The mask and its eight neighbours."""
    out = a.copy()
    out[1:] |= a[:-1]
    out[:-1] |= a[1:]
    wide = out.copy()
    out[:, 1:] |= wide[:, :-1]
    out[:, :-1] |= wide[:, 1:]
    return out


def overlap(a, b):
    """Each side's cells that the other comes within a cell of, over all cells (a tolerant
    Dice: wings and struts a cell or two thick don't score nothing for a one-cell shift)."""
    n = a.sum() + b.sum()
    return ((a & grow(b)).sum() + (b & grow(a)).sum()) / n if n else 1.0


def scores(ref, model, review=None):
    pal = np.array([[245, 245, 245], [200, 70, 70], [60, 110, 170], [40, 40, 40], [150, 150, 150], [250, 210, 80]], np.uint8)
    out, panels = {}, []
    for view in ['front', 'side', 'rear']:
        M, skip, am = render(model, view)
        R, ar = resample(ref[view])
        R = np.where(R == 5, 1, R)
        # The sheet stretched to the model's rows, bottom-aligned (it may run tall or short).
        R = np.asarray(Image.fromarray(R).resize((N, M.shape[0]), Image.NEAREST))
        M = np.where(M == 5, 1, M)
        wheels = M == 4
        wheels |= np.roll(wheels, 1, 0) | np.roll(wheels, -1, 0) | np.roll(wheels, 1, 1) | np.roll(wheels, -1, 1)
        # In a propeller's disc, the sheet's blades don't count; the body behind them does.
        skip &= ~grow(M > 0)
        R = np.where(skip, 0, R)
        out[view] = dict(
            outline=round(overlap(R > 0, M > 0), 3),
            glass=round(overlap(R == 2, M == 2), 3),
            black=round(overlap((R == 3) & ~wheels, (M == 3) & ~wheels), 3),
            aspect_ref=round(ar, 3),
            aspect_model=round(am, 3),
        )
        ov = np.full(M.shape + (3,), 255, np.uint8)
        ov[(R > 0) & (M > 0)] = [200, 200, 200]
        ov[(R > 0) & (M == 0)] = [220, 60, 60]
        ov[(R == 0) & (M > 0)] = [60, 90, 220]
        ov[(R == 2) & (M == 2)] = [60, 140, 90]
        ov[(R == 2) & (M != 2) & (M > 0)] = [240, 150, 150]
        ov[(M == 2) & (R != 2) & (R > 0)] = [150, 170, 240]
        ov[(R == 3) & (M == 3)] = [60, 60, 60]
        ov[skip] = ov[skip] // 2 + 100
        sp = np.full((M.shape[0], 6, 3), 255, np.uint8)
        panels.append(np.concatenate([pal[R], sp, pal[M], sp, ov], axis=1))
    if review:
        W = max(p.shape[1] for p in panels)
        sheet = np.full((sum(p.shape[0] + 10 for p in panels), W, 3), 255, np.uint8)
        y = 0
        for p in panels:
            sheet[y:y + p.shape[0], :p.shape[1]] = p
            y += p.shape[0] + 10
        Image.fromarray(sheet).resize((W * 2, sheet.shape[0] * 2), Image.NEAREST).save(review)
    return out


def labels_png(ref, path):
    pal = np.array([[245, 245, 245], [200, 60, 60], [60, 110, 170], [40, 40, 40], [120, 120, 120], [250, 210, 80]], np.uint8)
    strip = [pal[ref[k]] for k in ['front', 'side', 'rear']]
    hh = max(s.shape[0] for s in strip)
    canvas = np.full((hh, sum(s.shape[1] for s in strip) + 40, 3), 255, np.uint8)
    x = 0
    for s in strip:
        canvas[:s.shape[0], x:x + s.shape[1]] = s
        x += s.shape[1] + 20
    Image.fromarray(canvas).save(path)


def rle(row):
    out, prev, n = [], int(row[0]), 0
    for v in row:
        if int(v) == prev:
            n += 1
        else:
            out.append(f'{prev}{n}' if n > 1 else f'{prev}')
            prev, n = int(v), 1
    out.append(f'{prev}{n}' if n > 1 else f'{prev}')
    return ' '.join(out)


if __name__ == '__main__':
    cmd, *args = sys.argv[1:]
    silver = '--silver' in args
    args = [a for a in args if a != '--silver']
    if cmd == 'extract':
        ref = extract(args[0], silver)
        np.savez_compressed(args[1], **ref)
        labels_png(ref, args[1].replace('.npz', '-labels.png'))
    elif cmd == 'score':
        ref = dict(np.load(args[0]))
        model = json.loads(open(args[1]).readline())
        print(json.dumps(scores(ref, model, args[2] if len(args) > 2 else None)))
    elif cmd == 'fixture':
        ref = extract(args[0], silver)
        out = {'kind': 'air', **({'options': ['--silver']} if silver else {})}
        for view in ['front', 'side', 'rear']:
            R, aspect = resample(ref[view])
            R = np.where(R == 5, 1, R)
            out[view] = dict(width=N, aspect=round(aspect, 4), rows=[rle(r) for r in R])
        path = Path(__file__).resolve().parents[3] / 'tests/fixtures/vehicles/sheets' / f'{args[1]}.json'
        path.write_text(json.dumps(out, separators=(',', ':')))
        print(path, {v: len(out[v]['rows']) for v in ['front', 'side', 'rear']})
