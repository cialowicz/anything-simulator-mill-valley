"""Write a sheet's normalized label grids as a test fixture (specs/50-vehicle-silhouettes.md#closer-fit).

python3 scripts/vehicles/sheets/fixture.py docs/vehicle-references/<sheet>.png <vehicle id> [flags]
(--bike, --boat, --faint and the sheet's flags as for extract.py; --chrome, --floor, --fin, --roll-bar, --wheel-cols as for score.py)
Each view: the car's own bounds (side: nose..tail, ends: body width without mirrors) and
ground..roof, 128 cells wide, rows at the sheet's aspect; run-length coded row by row, into
tests/fixtures/vehicles/sheets/<id>.json. Requires numpy and Pillow.
"""
import json
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import extract  # noqa: E402
import score  # noqa: E402

sheet_png, vid = [a for a in sys.argv[1:] if not a.startswith('--')][:2]
# --boat: a boat's sheet (extract.py and score.py's boat modes); --faint as for extract.py.
kind = 'bike' if '--bike' in sys.argv else 'boat' if '--boat' in sys.argv else 'car'
boat = kind == 'boat'
# A chrome grille's highlights read as backdrop: fill the holes they leave (see score.CHROME).
score.CHROME = '--chrome' in sys.argv[3:]
# The floor under the car read as car (see score.FLOOR).
score.FLOOR = '--floor' in sys.argv[3:]
# A roof antenna above the end views' roof (see score.FIN).
score.FIN = '--fin' in sys.argv[3:]
# Sky seen through a roll bar (see score.ROLL_BAR).
score.ROLL_BAR = '--roll-bar' in sys.argv[3:]
# Spoke gaps filled only over the wheels (see score.WHEEL_COLS).
score.WHEEL_COLS = '--wheel-cols' in sys.argv[3:]
# Every flag after the id (and its value), recorded in the fixture so it can be cut again the same way.
options = [o[2:] if o.startswith('--') else o for o in sys.argv[3:] if o not in ('--bike', '--boat')]
score.N = 128
score.KIND = 'boat' if boat else 'car'
with tempfile.TemporaryDirectory() as tmp:
    npz = str(Path(tmp) / 'ref.npz')
    extract.main(sheet_png, npz, kind=kind, faint='--faint' in sys.argv, **extract.options(sys.argv[3:]))
    ref = dict(__import__('numpy').load(npz))
out = {}
tire = score.wheel_height(ref['side']) if kind == 'bike' else None
for view in ['front', 'side', 'rear']:
    R, aspect = score.norm_ref(ref[view], view, kind, tire, ref.get('side_tires'))
    R = R.copy(); R[R == 5] = 1  # lamps count as body here
    rows = []
    for row in R:
        runs, prev, n = [], int(row[0]), 0
        for v in row:
            if int(v) == prev:
                n += 1
            else:
                runs.append(f'{prev}{n}' if n > 1 else f'{prev}')
                prev, n = int(v), 1
        runs.append(f'{prev}{n}' if n > 1 else f'{prev}')
        rows.append(' '.join(runs))
    out[view] = dict(width=128, aspect=round(aspect, 4), rows=rows)
if boat: out['kind'] = 'boat'
path = Path(__file__).resolve().parents[3] / 'tests/fixtures/vehicles/sheets' / f'{vid}.json'
# The options it was cut with, so it can be cut again the same way.
if options:
    out['options'] = options
path.write_text(json.dumps(out, separators=(',', ':')))
print(path, {v: len(out[v]['rows']) for v in ['front', 'side', 'rear']}, options)
