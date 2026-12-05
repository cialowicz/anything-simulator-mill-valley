"""Render the output of export.mjs with an orthographic software depth buffer.
Usage: node scripts/vehicles/export.mjs | python3 scripts/vehicles/gallery.py after
Requires numpy and Pillow. No runtime dependencies.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path('docs/vehicle-comparison')
FIX = Path('tests/fixtures/vehicles')
mode = sys.argv[1]
frames = json.loads((FIX/'frames.json').read_text())
views = [(0,0),(90,0),(180,0),(52,17),(128,17)]

def render(v, colors, yaw, pitch, center, size):
    a,b = np.radians([yaw,pitch])
    right = np.array([-np.cos(a),0,np.sin(a)])
    toward = np.array([-np.sin(a)*np.cos(b),np.sin(b),-np.cos(a)*np.cos(b)])
    up = np.cross(toward,right)
    basis = np.array([right,-up,toward]).T
    # Use a fixed projection of the baseline bounding box.
    bounds = size @ abs(basis)
    scale = 2*min(350/bounds[0],184/bounds[1])
    points = (v-center) @ basis * scale + [384,208,0]
    depth = np.full((416,768),-np.inf)
    rgb = np.full((416,768,3),[238,235,231],dtype=np.uint8)
    for (p,q,r),col in zip(points,colors):
        u,w = q-p,r-p
        det = u[0]*w[1]-u[1]*w[0]
        if det > -0.001: continue
        x0,y0 = np.maximum(np.ceil(np.minimum(np.minimum(p,q),r)[:2]),0).astype(int)
        x1,y1 = np.minimum(np.floor(np.maximum(np.maximum(p,q),r)[:2])+1,[768,416]).astype(int)
        if x1<=x0 or y1<=y0: continue
        X=np.arange(x0,x1)-p[0]
        Y=np.arange(y0,y1)[:,None]-p[1]
        s=(X*w[1]-Y*w[0])/det
        t=(Y*u[0]-X*u[1])/det
        z=p[2]+u[2]*s+w[2]*t
        region=np.s_[y0:y1,x0:x1]
        keep=(s>=-1e-6)&(t>=-1e-6)&(s+t<=1.000001)&(z>depth[region])
        depth[region][keep]=z[keep]
        rgb[region][keep]=col[0]+s[keep,None]*(col[1]-col[0])+t[keep,None]*(col[2]-col[0])
    return Image.fromarray(rgb).resize((384,208),Image.Resampling.LANCZOS)

def sheet(key,parts,cut=False):
    v=np.vstack([p['v'] for p in parts]).reshape(-1,3,3)
    col=np.concatenate([p['color'] for p in parts]).reshape(-1,3,4)[:,:,:3]
    if cut:
        keep=v[:,:,2].min(axis=1)>-1.49
        v,col=v[keep],col[keep]
    n=np.cross(v[:,1]-v[:,0],v[:,2]-v[:,0])
    light=n@[-.35,.85,-.4]/np.maximum(np.linalg.norm(n,axis=1),1e-8)
    col=np.clip(col*(.9+.18*light[:,None,None]),0,255)
    lo,hi=np.array(frames[key])
    sheet=Image.new('RGB',(1152,416),(238,235,231))
    for angles,xy in zip(views,[(0,0),(384,0),(768,0),(192,208),(576,208)]):
        sheet.paste(render(v,col,*angles,(hi+lo)/2,hi-lo),xy)
    sheet.save(ROOT/mode/(key+'.png'))

for line in sys.stdin:
    d=json.loads(line)
    parts=d['parts']
    if d['id']=='sleigh':
        sheet('team',parts)
        sheet('reindeer',[p for p in parts if p['name']=='deer'][:5])
        sheet('sleigh',[parts[0]],True)
    else: sheet(d['id'],parts)
