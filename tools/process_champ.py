"""샴페인 구피 그림 두 장(tools/src_art/champ_*.png, 4x4=16장씩)을 잘라 desktop-betta/frames/c_*.webp 로 만들고 dims.js 에 더해요.
  champ_swim.png  헤엄(머리가 왼쪽을 봄 → 좌우를 뒤집어 오른쪽을 보게 해요, 다른 물고기와 같은 규칙) → c_swim, c_idle(쉬기는 헤엄 그림을 그대로)
  champ_turn.png  방향 바꾸기(오른쪽 → 정면 → 왼쪽)  → c_turn
배경에 번진 얼룩(희미한 점)은 지우고 물고기 덩어리만 남겨요. 크기는 기존 구피(g_)와 같은 판(300x190)에 맞추고, 헤엄 그림은 꼬리가 크게 휘지 않는 서로 비슷한 장면만 골라 쓰고(울렁거림 방지) 머리(코끝·머리 높이) 기준으로 놓아요.
사용법: python3 tools/process_champ.py   (다른 물고기 그림은 건드리지 않아요. 기존 구피 그림 g_* 가 먼저 있어야 해요)"""
import itertools, json, os
import numpy as np
from PIL import Image, ImageOps
import scipy.ndimage as ndi

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'desktop-betta'); FR = os.path.join(OUT, 'frames')
MASK_COLS = 56; CW, CH = 300, 190; TARGET_W, CX, CY = 200.0, 128.5, 95.0; PRE = 'c_'
D = json.loads(open(os.path.join(OUT, 'dims.js')).read().split('=', 1)[1])
for k in [k for k in D['dim'] if k.startswith(PRE)]: D['dim'].pop(k); D['mask'].pop(k)
for k in [k for k in D['count'] if k.startswith(PRE)]: D['count'].pop(k)
for f in os.listdir(FR):
    if f.startswith(PRE): os.remove(os.path.join(FR, f))


def mask_of(img):
    a = np.asarray(img.getchannel('A')) > 40; h, w = a.shape
    rows = max(1, round(h * MASK_COLS / w))
    ys = np.linspace(0, h, rows + 1).astype(int); xs = np.linspace(0, w, MASK_COLS + 1).astype(int)
    bits = ''.join('1' if a[ys[r]:ys[r + 1], xs[c]:xs[c + 1]].any() else '0' for r in range(rows) for c in range(MASK_COLS))
    return [MASK_COLS, rows, '%x' % int(bits, 2), MASK_COLS * rows]


def stats(im):
    a = np.asarray(im)[:, :, 3] > 128; ys, xs = np.nonzero(a)
    return float(xs.max() - xs.min() + 1), xs.mean(), ys.mean(), float(a.sum())   # 길이, 무게중심 x·y, 넓이


def cells(name):
    """4x4 시트에서 물고기 16마리를 위→아래, 왼→오른쪽 순서로 잘라요 (배경의 희미한 얼룩은 지워요)."""
    sheet = Image.open(os.path.join(ROOT, f'tools/src_art/{name}.png')).convert('RGBA'); arr = np.array(sheet); al = arr[:, :, 3]
    lab, n = ndi.label(al > 128); sz = ndi.sum(al > 128, lab, range(1, n + 1))
    big = [i + 1 for i, s in enumerate(sz) if s > 3000]; assert len(big) == 16, f'{name}: 물고기 덩어리가 {len(big)}개예요 (16개여야 해요)'
    H, W = al.shape; objs = ndi.find_objects(lab); items = []
    for b in big:
        sl = objs[b - 1]; cy, cx = (sl[0].start + sl[0].stop) / 2, (sl[1].start + sl[1].stop) / 2
        items.append((min(3, int(cy / (H / 4))), min(3, int(cx / (W / 4))), b, sl))
    out = []
    for _, _, b, sl in sorted(items, key=lambda t: (t[0], t[1])):
        keep = ndi.binary_dilation(lab == b, iterations=3); c = arr.copy(); c[~keep] = 0
        out.append(Image.fromarray(c).crop((sl[1].start - 4, sl[0].start - 4, sl[1].stop + 4, sl[0].stop + 4)))
    return out


HEAD = 0.22
def head_pos(im):   # 코끝 x(오른쪽을 볼 때), 머리 부분 무게중심 y
    al = np.asarray(im.getchannel('A')) > 128; ys, xs = np.nonzero(al); snout = xs.max(); L = snout - xs.min()
    sel = al.copy(); sel[:, :int(snout - HEAD * L)] = False; hy, _ = np.nonzero(sel)
    return float(snout), float(hy.mean())


# 기존 구피의 코끝·머리 높이·크기를 읽어서 똑같은 자리·비슷한 크기로 맞춰요
old = [Image.open(os.path.join(FR, f'g_swim{i}.webp')).convert('RGBA') for i in range(D['count']['g_swim'])]
SNOUT = float(np.median([head_pos(o)[0] for o in old])); HEADY = float(np.median([head_pos(o)[1] for o in old])); OLD_AREA = float(np.median([stats(o)[3] for o in old]))

# ── 헤엄 ──
sw = [ImageOps.mirror(c) for c in cells('champ_swim')]
length = float(np.median([stats(c)[0] for c in sw])); area = float(np.median([stats(c)[3] for c in sw]))
b_len, b_area = TARGET_W / length, (OLD_AREA / area) ** 0.5
b = (b_len * b_area) ** 0.5   # 길이 기준과 넓이 기준의 가운데 (몸·꼬리가 풍성하면 같은 길이에서도 더 커 보여서)
print('헤엄 배율 길이기준 %.3f 넓이기준 %.3f → %.3f' % (b_len, b_area, b))


def place(c, bb):
    r = c.resize((round(c.width * bb), round(c.height * bb)), Image.LANCZOS); sx, hy = head_pos(r)
    f = Image.new('RGBA', (CW, CH), (0, 0, 0, 0)); f.alpha_composite(r, (round(SNOUT - sx), round(HEADY - hy))); return f


full = [place(c, b) for c in sw]
A = [np.asarray(f.getchannel('A')).astype(float) / 255 for f in full]
diff = lambda i, j: float(np.abs(A[i] - A[j]).sum() / max(1.0, A[i].sum()))
K = 3   # 이 그림은 꼬리가 크게 휘는 장면이 많아서(16장 사이 차이가 기존 구피의 2~3배) 가장 비슷한 연속 3장만 써요
low = list(min(itertools.combinations(range(16), K), key=lambda s: max(diff(i, j) for i in s for j in s)))
print('헤엄: 고른 장면', low, '| 서로 가장 다른 쌍 %.3f (기존 구피 0.067)' % max(diff(i, j) for i in low for j in low))
best = min(itertools.permutations(low), key=lambda p: sum(diff(p[k], p[k + 1]) for k in range(len(p) - 1)))
seq = [i for i in list(best) + list(best[-2:0:-1]) for _ in (0, 1)]   # 앞뒤로 오가고, 장면마다 두 번씩 보여서 너무 빨리 팔랑거리지 않게 해요
for fam in ('swim', 'idle'):
    D['count'][f'{PRE}{fam}'] = len(seq)
    for k, i in enumerate(seq):
        full[i].save(os.path.join(FR, f'{PRE}{fam}{k}.webp'), 'WEBP', quality=90, method=6)
        D['dim'][f'{PRE}{fam}{k}'] = {'w': CW, 'h': CH}; D['mask'][f'{PRE}{fam}{k}'] = mask_of(full[i])

# ── 돌기 (오른쪽 → 정면 → 왼쪽) ──
tn = cells('champ_turn'); n = len(tn)
ref = tn[:2] + tn[-2:]; bt = (length * b) / float(np.median([stats(c)[0] for c in ref]))   # 편안한 자세(처음·끝 2장)의 길이가 헤엄 그림과 같아지게
rs = [c.resize((round(c.width * bt), round(c.height * bt)), Image.LANCZOS) for c in tn]
sx0, hy0 = head_pos(rs[0]); _, cx0, cy0, _ = stats(rs[0]); start_cx = SNOUT - (sx0 - cx0)   # 첫 장: 코끝이 헤엄 그림과 같은 자리에 오게
_, cxN, cyN, _ = stats(rs[-1]); xsN = np.nonzero(np.asarray(rs[-1].getchannel('A')) > 128)[1].min()
end_cx = (CW - SNOUT) + (cxN - xsN)   # 마지막 장(왼쪽을 봄): 헤엄 그림을 좌우로 뒤집었을 때의 코끝 자리
cy_const = cy0 + HEADY - hy0   # 세로: 몸 무게중심을 '첫 장의 머리 높이를 헤엄 그림과 맞췄을 때의 높이'로 고정 (돌기 내내 같은 높이)
D['count'][f'{PRE}turn'] = n
for i, r in enumerate(rs):
    t = i / (n - 1); want_x = start_cx + (end_cx - start_cx) * (t * t * (3 - 2 * t)); _, cx, cy, _ = stats(r)
    f = Image.new('RGBA', (CW, CH), (0, 0, 0, 0)); f.alpha_composite(r, (round(want_x - cx), round(cy_const - cy)))
    f.save(os.path.join(FR, f'{PRE}turn{i}.webp'), 'WEBP', quality=90, method=6)
    D['dim'][f'{PRE}turn{i}'] = {'w': CW, 'h': CH}; D['mask'][f'{PRE}turn{i}'] = mask_of(f)
# 돌기 속도 조절: 모양이 많이 바뀌는 곳은 오래, 조금 바뀌는 곳은 짧게 (기존 구피와 같은 방법)
tf = [np.asarray(Image.open(os.path.join(FR, f'{PRE}turn{i}.webp')).convert('RGBA').getchannel('A')).astype(float) / 255 for i in range(n)]
df = [np.abs(tf[i + 1] - tf[i]).sum() / max(1.0, tf[i].sum()) for i in range(n - 1)]; med = float(np.median(df))
D.setdefault('pace', {})[f'{PRE}turn'] = [round(min(3.0, max(0.8, d / med)), 2) for d in df] + [1.0]
open(os.path.join(OUT, 'dims.js'), 'w').write('window.DIMS = ' + json.dumps(D, ensure_ascii=False) + '\n')
print('샴페인 구피 프레임: 헤엄·쉬기 각', len(seq), '장 + 돌기', n, '장 | 돌기 배율 %.3f' % bt)
