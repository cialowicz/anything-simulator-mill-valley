"""Build the offline review index. Pipe measure.mjs --masks into this script."""
import base64
import json
import re
import sys
from pathlib import Path
from PIL import Image

root = Path("docs/vehicle-comparison")
(root / "masks").mkdir(exist_ok=True)
before = json.loads(Path("tests/fixtures/vehicles/budget.json").read_text())
spec = Path("specs/50-vehicle-silhouettes.md").read_text()
refs = dict((key, (path, cues)) for key, path, cues in re.findall(
    r"\[`(\w+)`\]\(\.\./docs/vehicle-references/([^)]+)\) \| \d+ \| (.*?) \|", spec))
rows = []
for d in map(json.loads, sys.stdin):
    key = d["id"]
    ref, cues = refs[key]
    errors = list(d["landmarks"])
    overlaps = []
    if d["scores"]:
        strip = Image.new("RGB", (480, 160))
        for i, score in enumerate(d["scores"]):
            im = Image.frombytes("P", (160, 160), base64.b64decode(score["mask"]))
            im.putpalette([247,245,240, 201,80,31, 0,140,150, 38,51,72])
            strip.paste(im.transpose(Image.Transpose.FLIP_TOP_BOTTOM),(160*i,0))
            overlaps.append(round(score["iou"]*100,2))
            errors.extend(score["errors"])
        strip.save(root/"masks"/(key+".png"))
    cost = {name:[before[key][name],d[name]] for name in ("body","total","passes")}
    if key=="sleigh":
        deer_error=round(100*max(d["deer"]),2)
    rows.append(dict(id=key,ref=ref,cues=cues,cost=cost,overlaps=overlaps,
                     error=round(100*max(errors),2),count=len(errors)))

assert set(refs)==set(before)=={r["id"] for r in rows}
rows += [
    dict(id="reindeer",ref="winter/reindeer.png",cues="Standing pose · articulated legs, pale rump, branching antlers and bell",error=deer_error),
    dict(id="team",ref="winter/team.png",cues="Four pairs · full harness · 2 m between rows"),
]
for row in rows:
    for path in [root/"before"/(row["id"]+".png"),root/"after"/(row["id"]+".png"),root.parent/"vehicle-references"/row["ref"]]:
        assert path.is_file(),path
(root/"data.js").write_text("const fleet = "+json.dumps(rows,ensure_ascii=False,indent=2)+";\n")
