# Coarse outline traces (targets.ts) from the dense sheet fixtures: the largest component's
# boundary, Douglas-Peucker simplified, in percent of the model frame (nose->tail, ground->top).
# Usage: python3 -I trace.py SHEETS_DIR WIDTHS.json FRAMES.json [TOL%=1.2] [OPEN=0] [CLOSE=0] [id,id...]
#   WIDTHS: {id: spec width}; FRAMES: tests/fixtures/vehicles/frames.json. Prints targets.ts lines.
#   Used: TOL 4, OPEN 1 (buses, fire engine); TOL 4, OPEN 1, CLOSE 3 (humvee, tank).
import json, sys
import numpy as np
root = sys.argv[1]; widths = json.load(open(sys.argv[2])); frames = json.load(open(sys.argv[3]))
TOL = float(sys.argv[4]) if len(sys.argv) > 4 else 1.2
def grid(view):
    rows = view['rows']; w = view['width']; g = np.zeros((len(rows), w), np.uint8)
    for y, row in enumerate(rows):
        x = 0
        for run in row.split(' '):
            n = int(run[1:]) if len(run) > 1 else 1; g[y, x:x + n] = int(run[0]); x += n
    return g > 0
OPEN = int(sys.argv[5]) if len(sys.argv) > 5 else 0
def shift(m, dy, dx):
    o = np.zeros_like(m); h, w = m.shape
    o[max(dy, 0):h + min(dy, 0), max(dx, 0):w + min(dx, 0)] = m[max(-dy, 0):h + min(-dy, 0), max(-dx, 0):w + min(-dx, 0)]
    return o
def opened(m, r):
    # Drop parts thinner than 2r+1 cells (antennas, mirror loops, sight posts): erode, then dilate.
    k = [(dy, dx) for dy in range(-r, r + 1) for dx in range(-r, r + 1)]
    e = np.logical_and.reduce([shift(m, dy, dx) for dy, dx in k]) if r else m
    return np.logical_or.reduce([shift(e, dy, dx) for dy, dx in k]) & m if r else m
CLOSE = int(sys.argv[6]) if len(sys.argv) > 6 else 0
ONLY = sys.argv[7].split(',') if len(sys.argv) > 7 else None
def closed(m, r):
    # Bridge notches narrower than 2r+1 cells (between road wheels): dilate, then erode.
    if not r: return m
    k = [(dy, dx) for dy in range(-r, r + 1) for dx in range(-r, r + 1)]
    pad = np.pad(m, r); d = np.logical_or.reduce([shift(pad, dy, dx) for dy, dx in k])
    return np.logical_and.reduce([shift(d, dy, dx) for dy, dx in k])[r:-r, r:-r]
def largest(m):
    lab = np.zeros(m.shape, int); best = None; cur = 0
    for sy, sx in zip(*np.nonzero(m)):
        if lab[sy, sx]: continue
        cur += 1; st = [(sy, sx)]; lab[sy, sx] = cur; n = 0
        while st:
            y, x = st.pop(); n += 1
            for dy, dx in ((1,0),(-1,0),(0,1),(0,-1)):
                a, b = y + dy, x + dx
                if 0 <= a < m.shape[0] and 0 <= b < m.shape[1] and m[a, b] and not lab[a, b]:
                    lab[a, b] = cur; st.append((a, b))
        if best is None or n > best[1]: best = (cur, n)
    return lab == best[0]
def contour(m):
    # Boundary along pixel edges (corners), walked clockwise around the filled cells.
    h, w = m.shape; p = np.zeros((h + 2, w + 2), bool); p[1:-1, 1:-1] = m
    while True:  # close diagonal pinches so every boundary vertex has one way out
        a, b, c, d = p[:-1, :-1], p[:-1, 1:], p[1:, :-1], p[1:, 1:]
        pinch = (a & d & ~b & ~c) | (b & c & ~a & ~d)
        if not pinch.any(): break
        ys, xs = np.nonzero(pinch); p[ys, xs] = p[ys, xs + 1] = p[ys + 1, xs] = p[ys + 1, xs + 1] = True
    edges = {}
    for y in range(h + 2):
        for x in range(w + 2):
            if not p[y, x]: continue
            if not p[y - 1, x]: edges[(x, y)] = (x + 1, y)
            if not p[y, x + 1]: edges[(x + 1, y)] = (x + 1, y + 1)
            if not p[y + 1, x]: edges[(x + 1, y + 1)] = (x, y + 1)
            if not p[y, x - 1]: edges[(x, y + 1)] = (x, y)
    start = min(edges, key=lambda k: (k[1], k[0])); pts = [start]; c = edges[start]
    while c != start: pts.append(c); c = edges[c]
    return [(x - 1, y - 1) for x, y in pts]
def dp(pts, tol):
    def rec(a, b):
        (x0, y0), (x1, y1) = pts[a], pts[b]; best, k = 0, None
        for i in range(a + 1, b):
            x, y = pts[i]; L = np.hypot(x1 - x0, y1 - y0)
            d = abs((x1 - x0) * (y0 - y) - (x0 - x) * (y1 - y0)) / L if L else np.hypot(x - x0, y - y0)
            if d > best: best, k = d, i
        return rec(a, k)[:-1] + rec(k, b) if best > tol else [pts[a], pts[b]]
    far = max(range(len(pts)), key=lambda i: (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2)
    return rec(0, far)[:-1] + rec(far, len(pts) - 1)[:-1] if len(pts) > 2 else pts
def fmt(poly): return ' '.join(f'{round(x)},{round(y)}' for x, y in poly)
for id in widths:
    if ONLY and id not in ONLY: continue
    d = json.load(open(f'{root}/{id}.json')); out = {}
    s = largest(closed(opened(grid(d['side']), OPEN), CLOSE)); h, w = s.shape
    side = [(x / w * 100, 100 - y / h * 100) for x, y in contour(s)]
    f, r = grid(d['front']), grid(d['rear'])
    # Front and rear share one outline: cells that most of front, rear and their mirrors cover.
    H = max(f.shape[0], r.shape[0])
    def rs(g): return g[np.minimum(g.shape[0] - 1, (np.arange(H) * g.shape[0]) // H)]
    f, r = rs(f), rs(r); votes = f.astype(int) + f[:, ::-1] + r + r[:, ::-1]
    e = largest(closed(opened(votes >= 2, OPEN), CLOSE)); h, w = e.shape
    half = frames[id][1][0]; k = widths[id] / 2 / half   # the band-framed sheet spans the body, not the mirrors
    end = [(50 + (x / w - 0.5) * k * 100, 100 - y / h * 100) for x, y in contour(e)]
    print(f"  {id}: car('{fmt(dp(side, TOL))}', '{fmt(dp(end, TOL))}'),")
