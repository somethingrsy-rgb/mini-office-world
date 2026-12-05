"""눈 내리는 오르골의 두 번째 그림(워터볼 2) 만들기.
원본(tools/src_art/snowglobe2_off.png 불꺼짐, snowglobe2_on.png 불켜짐)  →  desktop-snowglobe/art/ (off2.webp, on2.webp, geom2.js/json)
눈 그림(snow_off.png, snow_on.png)은 워터볼 1과 같은 걸 같이 써요. 먼저 tools/process_snowglobe.py 로 art/ 가 만들어져 있어야 해요.
사용: python3 tools/process_snowglobe2.py
"""
import json, os
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'tools', 'src_art'); OUT = os.path.join(ROOT, 'desktop-snowglobe', 'art')
W = 700


def load(n): return Image.open(os.path.join(SRC, n)).convert('RGBA')


def clean_specks(im, min_area=1500):
    a = np.array(im); lab, n = ndi.label(a[:, :, 3] > 6, structure=np.ones((3, 3)))
    if n == 0: return im
    area = ndi.sum(np.ones_like(lab), lab, index=np.arange(1, n + 1))
    a[np.isin(lab, [i + 1 for i, s in enumerate(area) if s < min_area]), 3] = 0
    return Image.fromarray(a)


off, on = clean_specks(load('snowglobe2_off.png')), clean_specks(load('snowglobe2_on.png'))
bb = None
for im in (off, on):
    b = Image.fromarray(np.array(im)[:, :, 3]).point(lambda v: 255 if v > 6 else 0).getbbox()
    bb = b if bb is None else (min(bb[0], b[0]), min(bb[1], b[1]), max(bb[2], b[2]), max(bb[3], b[3]))
pad = 4; bb = (bb[0] - pad, bb[1] - pad, bb[2] + pad, bb[3] + pad)
s = W / (bb[2] - bb[0]); H = round((bb[3] - bb[1]) * s)
for n, im in (('off2', off), ('on2', on)):
    im.crop(bb).resize((W, H), Image.LANCZOS).save(os.path.join(OUT, n + '.webp'), quality=94, method=6)

# 구슬 모양: 유리 테두리가 가장 넓은 높이대의 좌우 끝으로 원을 맞춰요 (안쪽이 투명해도 테두리는 보여요)
a = np.array(on.crop(bb).resize((W, H), Image.LANCZOS))[:, :, 3]
top = np.where(a.max(axis=1) > 128)[0][0]
ext = []
for y in range(int(top + 0.38 * W), int(top + 0.55 * W)):
    xs = np.where(a[y] > 60)[0]
    if len(xs): ext.append((xs[0], xs[-1]))
l, r_ = np.median([e[0] for e in ext]), np.median([e[1] for e in ext])
cx = (l + r_) / 2; r = (r_ - l) / 2; cy = top + r
PAD = 42; CW, CH = W + 2 * PAD, H + 2 * PAD; GW = 96; GH = round(GW * CH / CW)
full = Image.new('RGBA', (CW, CH)); full.paste(Image.open(os.path.join(OUT, 'off2.webp')).convert('RGBA'), (PAD, PAD))
ga = np.array(full.resize((GW, GH), Image.BOX))[:, :, 3] > 24
grid = [''.join('1' if v else '0' for v in row) for row in ga]
geom = {'w': W, 'h': H, 'cx': round(float(cx), 1), 'cy': round(float(cy), 1), 'r': round(float(r * 0.965), 1), 'floorY': round(float(cy + r * 0.72), 1), 'mask': grid}
open(os.path.join(OUT, 'geom2.js'), 'w').write('window.GLOBE2 = ' + json.dumps(geom) + '\n')
open(os.path.join(OUT, 'geom2.json'), 'w').write(json.dumps(geom) + '\n')
print('워터볼 2', W, 'x', H, {k: v for k, v in geom.items() if k != 'mask'})
