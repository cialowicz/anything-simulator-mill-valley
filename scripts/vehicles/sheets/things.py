"""Dense masks for the vehicles that aren't cars: aircraft, the sleigh and its reindeer, the
snowmobile and the snowplow (specs/50-vehicle-silhouettes.md#closer-fit).

python3 scripts/vehicles/sheets/things.py fixture <id>             write tests/fixtures/vehicles/sheets/<id>.json
python3 scripts/vehicles/sheets/things.py score <id> model.jsonl out.png   print scores, draw a review image
python3 scripts/vehicles/sheets/things.py labels <id> out.png       the sheet's labels, to check the cut

Unlike the cars' sheets, these lay their straight views out in rows (helicopters: front and
rear on top, the side below), so each view is found as a column group in a band of rows. Each
view is framed by the thing's own bounds, ground to top; a `ceiling` (a fraction of that
height) leaves out what's above it in both, the main rotor's blades, whose pose is arbitrary,
and a `span` frames the width by what's below that share of the height (their drooping tips).
Per thing, too: `pitch` poses the model nose up by that many degrees, as the sheet stands it;
`grow` widens both outlines by that many fixture cells before they're compared, for wires; and
`top` frames the model to that height in metres, for a part the sheet hasn't got.
Labels: 0 none, 1 body, 2 glass, 3 black. Requires numpy and Pillow.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
N = 128  # fixture cells across

# Per thing: the sheet, its layout (views by band), and the framing options above.
THINGS = {
    'apache': dict(sheet='air/apache.png', layout='rows', ceiling=0.75, span=0.6),
    'md500': dict(sheet='air/md-500.png', layout='rows', ceiling=0.85, span=0.6),
    'gyro': dict(sheet='air/gyrocopter.png', layout='rows', ceiling=0.9, span=0.6),
    # The sheet's glider is parked on its base bar, nose up; it is all thin tubes and wires, so
    # outlines are grown by a cell before they're compared (at 128 across a wire is under one).
    'glider': dict(sheet='air/hang-glider.png', layout='rows', pitch=12, grow=1),
    'sleigh': dict(sheet='winter/sleigh.png', layout='across'),
    'reindeer': dict(sheet='winter/reindeer.png', layout='across'),
    # Framed to the windshield's top: the safety flag (spec 50 keeps it) isn't on the sheet.
    'snowmobile': dict(sheet='winter/snowmobile.png', layout='across', top=1.24),
    'plow': dict(sheet='winter/snowplow.png', layout='across'),
}


def classify(rgb):
    r, g, b = (rgb[..., i].astype(int) for i in range(3))
    mx, mn = np.maximum(np.maximum(r, g), b), np.minimum(np.minimum(r, g), b)
    return r, g, b, (r * 3 + g * 6 + b) / 10, (mx - mn) / np.maximum(mx, 1)


def runs(mask, min_gap, min_len):
    out, start, gap, end = [], None, 0, 0
    for i, v in enumerate(mask):
        if v:
            if start is None:
                start = i
            gap, end = 0, i
        elif start is not None:
            gap += 1
            if gap > min_gap:
                if end - start >= min_len:
                    out.append((start, end + 1))
                start = None
    if start is not None and end - start >= min_len:
        out.append((start, end + 1))
    return out


def fill_small_holes(mask, limit):
    """Fill background pockets the border can't reach that are smaller than `limit` cells."""
    h, w = mask.shape
    seen = mask.copy()
    out = mask.copy()
    for y0 in range(h):
        for x0 in range(w):
            if seen[y0, x0]:
                continue
            stack, cells, border = [(y0, x0)], [], False
            seen[y0, x0] = True
            while stack:
                y, x = stack.pop()
                cells.append((y, x))
                if y in (0, h - 1) or x in (0, w - 1):
                    border = True
                for q in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                    if 0 <= q[0] < h and 0 <= q[1] < w and not seen[q]:
                        seen[q] = True
                        stack.append(q)
            if not border and len(cells) < limit:
                for c in cells:
                    out[c] = True
    return out


def views(id):
    """The sheet's three straight views as label crops, each cut to the thing's bounds."""
    im = np.asarray(Image.open(ROOT / 'docs/vehicle-references' / THINGS[id]['sheet']).convert('RGB'))
    r, g, b, lum, sat = classify(im)
    bg = np.median(im[:20].reshape(-1, 3), axis=0)
    bl = bg @ [0.3, 0.6, 0.1]
    # The thing: saturated, darker than any soft shadow, or brighter than the backdrop (sails).
    obj = (sat > 0.18) | (lum < bl - 60) | (lum > bl + 10)
    bands = runs(obj.sum(axis=1) > 2, 20, 20)
    found = []
    for y0, y1 in bands[:2]:
        for x0, x1 in runs(obj[y0:y1].any(axis=0), 12, 60):
            found.append((y0, y1, x0, x1))
    order = ['front', 'side', 'rear'] if THINGS[id]['layout'] == 'across' else ['front', 'rear', 'side']
    out = {}
    for name, (y0, y1, x0, x1) in zip(order, found):
        m = obj[y0:y1, x0:x1].copy()
        # The floor's shadow: grey, along the bottom. Tires, hooves and skids are darker; runners
        # are gold.
        rows = np.where(m.any(axis=1))[0]
        low = y0 + rows[-1] + 1 - int(0.06 * (rows[-1] - rows[0]))
        _, _, _, l, s = classify(im[low:y0 + rows[-1] + 1, x0:x1])
        m[low - y0:rows[-1] + 1] &= ~((s < 0.2) & (l > 70))
        rows = np.where(m.any(axis=1))[0]
        cols = np.where(m[rows[0]:rows[-1] + 1].any(axis=0))[0]
        ya, yb, xa, xb = y0 + rows[0], y0 + rows[-1] + 1, x0 + cols[0], x0 + cols[-1] + 1
        m = fill_small_holes(m[ya - y0:yb - y0, xa - x0:xb - x0], 0.004 * (yb - ya) * (xb - xa))
        r, g, b, lum, sat = classify(im[ya:yb, xa:xb])
        lab = np.where(m, 1, 0).astype(np.uint8)
        lab[m & (b > r + 12) & (b >= g) & (lum < 150)] = 2
        lab[m & (lum < 60) & (sat < 0.3) & (lab != 2)] = 3
        span = THINGS[id].get('span')
        if span:
            # The main rotor's blades droop over the body: thin runs up high, apart from what's
            # below them. Fins, masts and the tail rotor are thicker or join what's under them.
            h = lab.shape[0]
            for x in range(lab.shape[1]):
                col = lab[:, x] > 0
                y = 0
                while y < int(h * (1 - span)):
                    if not col[y]:
                        y += 1
                        continue
                    e = y
                    while e < h and col[e]:
                        e += 1
                    if e - y < 0.06 * h and e < h and not col[e]:
                        lab[y:e, x] = 0
                    y = e
        out[name] = lab
    return out


def frame(lab, ceiling, span=None):
    """Cut a view to its bounds below the ceiling (rows above it cleared), at N cells across."""
    H = lab.shape[0]
    cut = int(round(H * (1 - ceiling))) if ceiling else 0
    lab = lab.copy()
    lab[:cut] = 0
    # Across: the extent below `span` of the height (the blades droop at their tips).
    cols = np.where((lab[int(round(H * (1 - span))) if span else 0:] > 0).any(axis=0))[0]
    x0, x1 = cols[0], cols[-1] + 1
    rows = int(N * H / (x1 - x0)) + 1
    ys = (np.arange(rows) + 0.5) * (H / rows)
    xs = x0 + (np.arange(N) + 0.5) * ((x1 - x0) / N)
    return lab[ys.astype(int).clip(0, H - 1)][:, xs.astype(int).clip(0, lab.shape[1] - 1)], (x1 - x0) / H


def tri_class(c):
    r, g, b = c[:3]
    if b > r + 0.08 and g > r and b < 0.72:
        return 2
    if max(r, g, b) < 0.3 and max(r, g, b) - min(r, g, b) < 0.08:
        return 3
    return 1


def triangles(model, id):
    tris = []
    deer = [p for p in model['parts'] if p['name'] == 'deer'][:5]
    for p in deer if id == 'reindeer' else model['parts']:
        if id != 'reindeer' and p['name'] in ('deer', 'effect', 'beam', 'halo'):
            continue
        v = np.array(p['v']).reshape(-1, 3, 3)
        c = np.array(p['c']).reshape(-1, 3, 4).mean(axis=1) / 255
        # The sleigh's traces run forward to the team: not the sleigh's (as in compare.ts).
        tris += [(t, tri_class(col)) for t, col in zip(v, c) if not (id == 'sleigh' and t[:, 2].min() < -1.7)]
    pitch = np.radians(THINGS[id].get('pitch', 0))
    if pitch:
        # Nose (-z) up about the x axis.
        c, s_ = np.cos(pitch), np.sin(pitch)
        tris = [(np.stack([t[:, 0], t[:, 1] * c - t[:, 2] * s_, t[:, 2] * c + t[:, 1] * s_], axis=1), k) for t, k in tris]
    return tris


def grow(mask, n):
    """The mask grown by n cells each way (a 3x3 dilation n times)."""
    for _ in range(n):
        g = mask.copy()
        g[1:] |= mask[:-1]
        g[:-1] |= mask[1:]
        g[:, 1:] |= g[:, :-1].copy()
        g[:, :-1] |= g[:, 1:].copy()
        mask = g
    return mask


def render(model, id, view, width):
    """The model's view, depth-buffered, framed like the sheet's."""
    tris = triangles(model, id)
    u = {'side': lambda P: P[:, 2], 'front': lambda P: -P[:, 0], 'rear': lambda P: P[:, 0]}[view]
    allv = np.concatenate([t for t, _ in tris])
    ground, top = allv[:, 1].min(), THINGS[id].get('top', allv[:, 1].max())
    ceiling = THINGS[id].get('ceiling')
    cy = ground + (top - ground) * ceiling if ceiling else np.inf
    span = THINGS[id].get('span')
    low = allv[allv[:, 1] <= (ground + (top - ground) * span if span else cy)]
    u0, u1 = u(low).min(), u(low).max()
    H = top - ground
    rows = int(width * H / (u1 - u0)) + 1
    img = np.zeros((rows, width), np.uint8)
    zb = np.full((rows, width), np.inf)
    for t, k in tris:
        px = (u(t) - u0) / (u1 - u0) * width
        py = (top - t[:, 1]) / H * rows
        dz = {'side': t[:, 0], 'front': t[:, 2], 'rear': -t[:, 2]}[view]
        x0, x1 = int(max(0, np.floor(px.min()))), int(min(width - 1, np.ceil(px.max())))
        y0, y1 = int(max(0, np.floor(py.min()))), int(min(rows - 1, np.ceil(py.max())))
        if x1 < x0 or y1 < y0:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        (ax, bx, cx), (ay, by, cyy) = px, py
        den = (by - cyy) * (ax - cx) + (cx - bx) * (ay - cyy)
        if abs(den) < 1e-12:
            continue
        l1 = ((by - cyy) * (X - cx) + (cx - bx) * (Y - cyy)) / den
        l2 = ((cyy - ay) * (X - cx) + (ax - cx) * (Y - cyy)) / den
        l3 = 1 - l1 - l2
        inside = (l1 >= -1e-6) & (l2 >= -1e-6) & (l3 >= -1e-6)
        Z = l1 * dz[0] + l2 * dz[1] + l3 * dz[2]
        sub, lab = zb[y0:y1 + 1, x0:x1 + 1], img[y0:y1 + 1, x0:x1 + 1]
        win = inside & (Z < sub - 1e-5)
        sub[win] = Z[win]
        lab[win] = k
    if ceiling:
        img[: int(round(rows * (1 - ceiling)))] = 0
    return img, (u1 - u0) / H


def iou(a, b):
    u = (a | b).sum()
    return (a & b).sum() / u if u else 1.0


def scores(id, model, out=None):
    ref = views(id)
    res, panels = {}, []
    pal = np.array([[245, 245, 245], [200, 70, 70], [60, 110, 170], [40, 40, 40]], np.uint8)
    for view in ['front', 'side', 'rear']:
        R, ar = frame(ref[view], THINGS[id].get('ceiling'), THINGS[id].get('span'))
        M, am = render(model, id, view, N * 3)
        R = np.asarray(Image.fromarray(R).resize((N * 3, M.shape[0]), Image.NEAREST))
        k = THINGS[id].get('grow', 0) * 3
        res[view] = dict(outline=round(iou(grow(R > 0, k), grow(M > 0, k)), 3), glass=round(iou(R == 2, M == 2), 3), black=round(iou(R == 3, M == 3), 3), aspect_ref=round(ar, 3), aspect_model=round(am, 3))
        ov = np.full(R.shape + (3,), 255, np.uint8)
        ov[(R > 0) & (M > 0)] = [200, 200, 200]
        ov[(R > 0) & ~(M > 0)] = [220, 60, 60]
        ov[~(R > 0) & (M > 0)] = [60, 90, 220]
        sp = np.full((R.shape[0], 8, 3), 255, np.uint8)
        panels.append(np.concatenate([pal[R], sp, pal[M], sp, ov], axis=1))
    if out:
        W = max(p.shape[1] for p in panels)
        sheet = np.full((sum(p.shape[0] + 12 for p in panels), W, 3), 255, np.uint8)
        y = 0
        for p in panels:
            sheet[y:y + p.shape[0], :p.shape[1]] = p
            y += p.shape[0] + 12
        Image.fromarray(sheet).save(out)
    return res


def fixture(id):
    ref = views(id)
    out = {'ceiling': THINGS[id].get('ceiling', 0), 'span': THINGS[id].get('span', 0)}
    for key in ('pitch', 'grow', 'top'):
        if key in THINGS[id]:
            out[key] = THINGS[id][key]
    for view in ['front', 'side', 'rear']:
        R, aspect = frame(ref[view], THINGS[id].get('ceiling'), THINGS[id].get('span'))
        rows = []
        for row in R:
            parts, prev, n = [], int(row[0]), 0
            for v in row:
                if int(v) == prev:
                    n += 1
                else:
                    parts.append(f'{prev}{n}' if n > 1 else f'{prev}')
                    prev, n = int(v), 1
            parts.append(f'{prev}{n}' if n > 1 else f'{prev}')
            rows.append(' '.join(parts))
        out[view] = dict(width=N, aspect=round(aspect, 4), rows=rows)
    path = ROOT / 'tests/fixtures/vehicles/sheets' / f'{id}.json'
    path.write_text(json.dumps(out, separators=(',', ':')))
    print(path, {v: len(out[v]['rows']) for v in ['front', 'side', 'rear']})


if __name__ == '__main__':
    cmd, id = sys.argv[1:3]
    if cmd == 'fixture':
        fixture(id)
    elif cmd == 'labels':
        ref = views(id)
        pal = np.array([[245, 245, 245], [200, 60, 60], [60, 110, 170], [40, 40, 40]], np.uint8)
        strip = [pal[ref[k]] for k in ['front', 'side', 'rear']]
        hh = max(s.shape[0] for s in strip)
        canvas = np.full((hh, sum(s.shape[1] for s in strip) + 40, 3), 255, np.uint8)
        x = 0
        for s in strip:
            canvas[:s.shape[0], x:x + s.shape[1]] = s
            x += s.shape[1] + 20
        Image.fromarray(canvas).save(sys.argv[3])
    else:
        model = next(json.loads(line) for line in open(sys.argv[3]) if json.loads(line)['id'] == ('sleigh' if id == 'reindeer' else id))
        print(json.dumps(scores(id, model, sys.argv[4] if len(sys.argv) > 4 else None)))
