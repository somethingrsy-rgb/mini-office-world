"""새우 그림(tools/src_art/shrimp_swim.png, 4x4=16장)을 잘라 desktop-betta/frames/s_swim*.webp 로 만들고 dims.js 에 더해요.
머리가 왼쪽을 보는 그림이라 좌우를 뒤집어 오른쪽을 보게 하고(다른 물고기와 같은 규칙), 눈(검은 점)을 같은 자리에 맞춰서 몸이 흔들리지 않고 다리·더듬이만 움직이게 해요.
배경의 붉은 얼룩(반투명)은 지워요. 돌기 그림이 없어서 앱이 몸을 좁혔다 펴며 돌아요.
사용법: python3 tools/process_shrimp.py          (크리스탈 레드 새우 s_)
        python3 tools/process_shrimp.py cherry   (체리 새우 r_)   (다른 물고기 그림은 건드리지 않아요)"""
import json, os, sys
import numpy as np
from PIL import Image, ImageOps
import scipy.ndimage as ndi

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'desktop-betta'); FR = os.path.join(OUT, 'frames')
KIND = sys.argv[1] if len(sys.argv) > 1 else 'shrimp'; SRC_NAME, PRE = {'shrimp': ('shrimp_swim', 's_'), 'cherry': ('cherry_swim', 'r_')}[KIND]
MASK_COLS = 56; CW, CH = 300, 190; EYE_X, EYE_Y = 205.0, 70.0; BODY_LEN = 150.0   # 눈~꼬리 끝 길이(화면 그림 기준)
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


sheet = np.array(Image.open(os.path.join(ROOT, f'tools/src_art/{SRC_NAME}.png')).convert('RGBA'))
sheet[:, :, 3] = np.where(sheet[:, :, 3] > 200, sheet[:, :, 3], 0)   # 반투명 얼룩 제거
al = sheet[:, :, 3]; lab, n = ndi.label(al > 128); sz = ndi.sum(al > 128, lab, range(1, n + 1))
big = [i + 1 for i, s in enumerate(sz) if s > 3000]; assert len(big) == 16, f'새우 덩어리가 {len(big)}개예요'
H, W = al.shape; objs = ndi.find_objects(lab); items = []
for b in big:
    sl = objs[b - 1]; items.append((min(3, int((sl[0].start + sl[0].stop) / 2 / (H / 4))), (sl[1].start + sl[1].stop) / 2, b, sl))
crops = []
for _, _, b, sl in sorted(items, key=lambda t: (t[0], t[1])):
    c = sheet.copy(); c[lab != b] = 0   # 이 새우 덩어리만 남겨요 (다른 칸의 더듬이가 걸쳐도 지워져요)
    crops.append(Image.fromarray(c).crop((sl[1].start - 4, sl[0].start - 4, sl[1].stop + 4, sl[0].stop + 4)))


def eye_and_tail(im):   # 거울로 뒤집기 전(머리가 왼쪽) 그림에서: 눈 중심, 꼬리 끝 x
    a = np.asarray(im); dark = (a[:, :, :3].max(axis=2) < 60) & (a[:, :, 3] > 200)
    l, k = ndi.label(dark)
    if k == 0: raise SystemExit('눈을 못 찾았어요')
    s = ndi.sum(dark, l, range(1, k + 1)); m = l == (int(np.argmax(s)) + 1); ys, xs = np.nonzero(m)
    return xs.mean(), ys.mean(), np.nonzero(a[:, :, 3] > 200)[1].max()


info = [eye_and_tail(c) for c in crops]
b = BODY_LEN / float(np.median([t - e for e, _, t in info]))
print('배율 %.3f' % b)
frames = []
for c, (ex, ey, _) in zip(crops, info):
    r = c.resize((round(c.width * b), round(c.height * b)), Image.LANCZOS)
    ex2, ey2 = ex * b, ey * b                      # 거울: x → width-x
    r = ImageOps.mirror(r); ex2 = r.width - ex2
    f = Image.new('RGBA', (CW, CH), (0, 0, 0, 0)); f.alpha_composite(r, (round(EYE_X - ex2), round(EYE_Y - ey2))); frames.append(f)
D['count'][PRE + 'swim'] = len(frames)
for i, f in enumerate(frames):
    f.save(os.path.join(FR, f'{PRE}swim{i}.webp'), 'WEBP', quality=90, method=6)
    D['dim'][f'{PRE}swim{i}'] = {'w': CW, 'h': CH}; D['mask'][f'{PRE}swim{i}'] = mask_of(f)
# 쉬기(멈춰 있는 동작): 16장 중 이웃한 장끼리 가장 비슷한 4장을 골라 왔다 갔다(0,1,2,3,2,1) 보여 줘요 → 다리·더듬이만 아주 살짝 움직여요
A = [np.asarray(f.getchannel('A')).astype(float) / 255 for f in frames]
d = lambda i, j: float(np.abs(A[i] - A[j]).sum() / max(1.0, A[i].sum()))
best = min(range(16), key=lambda st: sum(d((st + k) % 16, (st + k + 1) % 16) for k in range(3)))
idle = [(best + k) % 16 for k in (0, 1, 2, 3, 2, 1)]
D['count'][PRE + 'idle'] = len(idle)
for k, i in enumerate(idle):
    frames[i].save(os.path.join(FR, f'{PRE}idle{k}.webp'), 'WEBP', quality=90, method=6)
    D['dim'][f'{PRE}idle{k}'] = {'w': CW, 'h': CH}; D['mask'][f'{PRE}idle{k}'] = mask_of(frames[i])
print('쉬기 장면(헤엄 그림 번호):', idle)
open(os.path.join(OUT, 'dims.js'), 'w').write('window.DIMS = ' + json.dumps(D, ensure_ascii=False) + '\n')
bb = [np.asarray(f.getchannel('A')) > 128 for f in frames]
print('새우 프레임', len(frames), '장 | 가로 범위', min(np.nonzero(m)[1].min() for m in bb), '~', max(np.nonzero(m)[1].max() for m in bb), '세로', min(np.nonzero(m)[0].min() for m in bb), '~', max(np.nonzero(m)[0].max() for m in bb))
