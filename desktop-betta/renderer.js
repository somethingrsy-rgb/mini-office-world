// 베타 물고기: 모든 모니터를 아주 천천히 돌아다니고, 두 번 누르면 꼬리를 활짝 펼쳐요.
//  · 헤엄(swim) 16장을 돌려 보여 주고, 쉴 때는 살랑(idle) 8장을 보여 줘요. 그림마다 눈 위치를 맞춰 둬서 몸이 튀지 않아요
//  · 가려는 방향이 지금 보는 방향과 반대면 도는(turn) 12장을 보여 주고 나서 가요 (좌우를 갑자기 뒤집지 않아요)
//  · 더블클릭하면 꼬리 펼치기(flare) 24장을 보여 줘요 (그동안에도 보던 방향으로 아주 천천히 계속 헤엄쳐요)
//  · 물고기 모양이 있는 곳만 클릭돼요(나머지는 뒤 창으로 통과)
let dims = null, size = 1   // size: 가장 마지막으로 계산한 물고기의 크기 (만남 거리 계산용, 마리마다 따로 있어요)
// 종류마다 따로: show 보이기, count 마리 수, size 크기, speed 속도. pre 는 그림 이름 앞(''분홍 / o_ 주황 / p_ 보라)
const KINDS = [['pink', ''], ['orange', 'o_'], ['purple', 'p_'], ['nemo', 'n_'], ['guppy', 'g_'], ['champagne', 'c_'], ['yellow', 'y_'], ['shrimp', 's_'], ['cherry', 'r_']]
let fishConf = { pink: { show: true, count: 2, size: 0.5, speed: 1 }, orange: { show: false, count: 1, size: 0.5, speed: 1 }, purple: { show: false, count: 1, size: 0.5, speed: 1 }, nemo: { show: true, count: 1, size: 0.5, speed: 1 }, guppy: { show: true, count: 1, size: 0.5, speed: 1 }, champagne: { show: true, count: 2, size: 0.5, speed: 1 }, yellow: { show: true, count: 1, size: 0.5, speed: 1 }, shrimp: { show: true, count: 3, size: 0.5, speed: 1 }, cherry: { show: true, count: 3, size: 0.5, speed: 1 } }
// 종류별 움직임: horiz 가로로 쭉 가는 비율, vert 세로로 쭉 가는 비율(누적 기준 아님, 나머지는 비스듬히), maxAng 위/아래로 갈 때 기울어지는 최대 각도
const MOVE = { g_: { horiz: 0.7, vert: 0, slant: 20, maxAng: 20 }, c_: { horiz: 0.7, vert: 0, slant: 20, maxAng: 20 }, s_: { horiz: 0.85, vert: 0, slant: 12, maxAng: 12 }, r_: { horiz: 0.85, vert: 0, slant: 12, maxAng: 12 } }   // 구피: 70%는 가로로 쭉, 30%는 위나 아래로 20도 비스듬히(몸도 20도 기울어서 가는 방향과 몸 방향이 같아요). 수직으로 곧장 오르내리지 않아요
const moveOf = (pre) => MOVE[pre] || { horiz: 0.45, vert: 0.3, maxAng: 20 }
const ACTIVE = (pre) => pre === 'n_' || pre === 'g_' || pre === 'c_' || pre === 's_' || pre === 'r_'   // 니모·구피: 활발해서 방향을 빨리 돌고, 가끔 저절로 지느러미를 펼쳐요
const kindOf = (pre) => KINDS.find((k) => k[1] === pre)[0]
const bridge = window.api || { ignore() {}, config: async () => ({ size: 1 }), layout: async () => null, onConfig() {}, onLayout() {}, onCursor() {} }
const SCALE = 0.8            // 그림 1px이 화면에서 차지하는 크기
const BASE_SPEED = 16        // 보통 크기에서 초당 이동 px (아주 천천히)
const DASH_MS = 650   // 새우가 튀는 시간
const SWIM_MS = 85, IDLE_MS = 140, TURN_MS = 95, FLARE_MS = 100
const rnd = (a, b) => a + Math.random() * (b - a)
const clamp = (v, a, b) => Math.min(Math.max(v, a), Math.max(a, b))

let layout = { w: innerWidth, h: innerHeight, displays: [{ x: 0, y: 0, w: innerWidth, h: innerHeight }] }
const mouse = { x: -999, y: -999 }
let fishes = [], hover = false
const imgCache = {}   // 프레임 이름 -> 불러 둔 그림

// ── 프레임마다 미리 만들어 둔 작은 모양 지도(dims.js의 mask)로 판단해요: 투명한 곳은 클릭이 통과 ──
const maskCache = {}
function maskOf(key) {
  if (maskCache[key]) return maskCache[key]
  const [cols, rows, hex, n] = dims.mask[key]
  return (maskCache[key] = { cols, rows, bits: BigInt('0x' + hex).toString(2).padStart(n, '0') })
}

function makeFish(i, pre) {   // pre: '' 분홍 베타, 'o_' 주황 베타 (그림 이름 앞에 붙어요)
  // 물고기는 작은 캔버스에 그려요: 화면 위치는 정수로, 그 안의 그림은 소수점 위치로 그려서 아주 느리게 갈 때도 계단처럼 움찔거리지 않고 부드럽게 움직여요
  const el = document.createElement('div'); el.className = 'fish'
  const cv = document.createElement('canvas'); el.appendChild(cv); document.body.appendChild(el)
  const ctx = cv.getContext('2d'), PAD = 30, DPR = window.devicePixelRatio || 1
  const fade = { fam: '', layers: [], last: [], t0: 0 }
  const d = layout.displays[Math.floor(Math.random() * layout.displays.length)]
  const st = { x: d.x + rnd(0.2, 0.8) * d.w, y: d.y + rnd(0.25, 0.75) * d.h, vx: 0, vy: 0, tx: 0, ty: 0, wait: rnd(0, 2), face: Math.random() < 0.5 ? -1 : 1, mode: 'swim', flareT: 0, turnT: 0, turnFrom: 1, phase: i * 1.7, box: null }
  const isShrimp = pre === 's_' || pre === 'r_'
  const fc = () => fishConf[kindOf(pre)]
  const mySize = () => { const f = fc(); return f.sizes && f.sizes[i] != null ? f.sizes[i] : f.size }   // 마리별 크기(sizes)를 정했으면 그 크기, 아니면 종류 전체 크기
  const pad = () => dims.dim[pre + 'swim0'].w * SCALE * mySize() * 0.45 + 16

  function pickTarget() {   // 모든 모니터 중 하나를 (넓이에 비례해) 골라 그 안의 아무 곳이나 목표로 삼아요
    const tot = layout.displays.reduce((s, d) => s + d.w * d.h, 0)
    let r = Math.random() * tot, disp = layout.displays[0]
    for (const d of layout.displays) { r -= d.w * d.h; if (r <= 0) { disp = d; break } }
    const p = pad()
    // 가로로 쭉, 세로로 쭉 헤엄치는 구간을 늘려요: 보통 45%는 거의 수평으로 멀리, 30%는 거의 수직으로 멀리, 나머지 25%만 비스듬히 가요 (구피는 80% 가로, 6% 세로)
    const far = (cur, lo, hi, minD) => { let v = rnd(lo, hi); if (Math.abs(v - cur) < minD) v = cur - lo > hi - cur ? rnd(lo, Math.max(lo, cur - minD)) : rnd(Math.min(hi, cur + minD), hi); return v }
    const mv = moveOf(pre), mode = Math.random()
    const xlo = disp.x + p, xhi = disp.x + disp.w - p, ylo = disp.y + p * 0.6, yhi = disp.y + disp.h - p * 0.6
    if (mode < mv.horiz) { st.tx = far(st.x, xlo, xhi, disp.w * (mv.horiz > 0.6 ? 0.4 : 0.3)); st.ty = clamp(st.y + rnd(-25, 25), ylo, yhi) }
    else if (mv.slant && mode >= mv.horiz + mv.vert) {   // 위/아래로 slant도 비스듬히: 가는 길과 몸 기울기가 같은 각도
      const k = Math.tan(mv.slant * Math.PI / 180)
      let dirX = Math.random() < 0.5 ? -1 : 1
      if ((dirX > 0 ? xhi - st.x : st.x - xlo) < 150) dirX = -dirX
      let up = Math.random() < 0.5 ? -1 : 1
      if ((up > 0 ? yhi - st.y : st.y - ylo) < 40) up = -up
      let dx = rnd(0.5, 1) * Math.min(dirX > 0 ? xhi - st.x : st.x - xlo, disp.w * 0.5)
      dx = Math.min(dx, (up > 0 ? yhi - st.y : st.y - ylo) / k)   // 위/아래 자리가 모자라면 가로 거리도 줄여서 각도를 지켜요
      st.tx = st.x + dirX * Math.max(dx, 1); st.ty = st.y + up * Math.max(dx, 1) * k
    }
    else if (mode < mv.horiz + mv.vert) { st.tx = clamp(st.x + rnd(-25, 25), xlo, xhi); st.ty = far(st.y, ylo, yhi, disp.h * 0.25) }
    else { st.tx = clamp(disp.x + rnd(0, disp.w), xlo, xhi); st.ty = clamp(disp.y + rnd(0, disp.h), ylo, yhi) }
  }
  pickTarget()
  st.nextFlare = performance.now() + rnd(8000, 20000)   // 처음엔 조금 일찍 한 번 보여 줘요

  function update(now, dt) {
    // 니모는 헤엄치다가 가끔(30~80초에 한 번) 저절로 지느러미를 펼쳐요 (더블클릭하지 않아도 보여요)
    if (pre === 'n_' && st.mode === 'swim' && st.wait <= 0 && now > st.nextFlare) { flare(false, now); st.nextFlare = now + rnd(30000, 80000) }
    const size = mySize(), speedMul = fc().speed
    const speed = BASE_SPEED * speedMul * Math.max(size, 0.5)   // 작은 크기여도 기본 크기보다 느려지지 않아요
    const dx = st.tx - st.x, dy = st.ty - st.y
    const dist = Math.hypot(dx, dy)
    let want = 1, resting = false
    if (st.mode === 'drag') { want = 0; st.vx = st.vy = 0 }
    else if (st.mode === 'turn' || st.mode === 'flare' || st.mode === 'dash') want = 0
    else if (st.wait > 0) { st.wait -= dt; want = 0.12; resting = true }      // 목표에 닿으면 잠깐 쉬어요
    else if (dist < 18) { st.wait = isShrimp ? rnd(10, 25) : rnd(3, 9); pickTarget() }   // 새우는 한 번 가면 10~25초 동안 멈춰서 다리·더듬이만 움직여요   // 목표에 닿으면 가만히 떠서 쉬는 시간을 길게 가져요
    else if (dist < 120) want = 0.35 + 0.65 * (dist / 120)                    // 닿기 전에 부드럽게 느려져요
    // 가려는 방향이 보던 방향과 반대(가로로 충분히 멀 때)면 먼저 몸을 돌려요
    if (st.mode === 'swim' && want > 0 && Math.abs(dx) > 50 && Math.sign(dx) !== st.face) {
      st.mode = 'turn'; st.turnT = now; st.turnFrom = st.face
    }
    const nx = dist > 0 ? dx / dist : 0, ny = dist > 0 ? dy / dist : 0
    let tvx = nx * speed * want, tvy = ny * speed * want
    if (st.mode === 'flare') { tvx = st.flareStill ? 0 : st.face * speed * 0.25; tvy = st.flareStill ? 0 : tvy * 0 }          // 꼬리를 펼치는 동안에도 보던 방향으로 아주 천천히 헤엄쳐요
    const k = Math.min(1, dt * 0.7)                                             // 방향·속도가 천천히 바뀌어요
    st.vx += (tvx - st.vx) * k; st.vy += (tvy - st.vy) * k
    st.x += st.vx * dt; st.y += st.vy * dt
    if (st.mode === 'dash') {   // 놀라서 튀기: 처음에 확 튀어 나가고(빠르게 시작) 끝에서 미끄러지듯 멈춰요
      const t = Math.min(1, Math.max(0, (now - st.dashT) / DASH_MS)), e = 1 - (1 - t) * (1 - t), v = 2 * (1 - t) / DASH_MS * 1000   // 가로 위치, 초당 속도 배율 (출발이 빠르고 끝이 느려요)
      st.x = st.dx0 + (st.dx1 - st.dx0) * e
      st.y = st.dy0 + (st.dy1 - st.dy0) * t - st.dArc * 4 * t * (1 - t)   // 세로는 포물선: 위로 솟았다가 내려앉아요
      st.vx = (st.dx1 - st.dx0) * v; st.vy = ((st.dy1 - st.dy0) - st.dArc * 4 * (1 - 2 * t)) / DASH_MS * 1000
      if (t >= 1) { st.mode = 'swim'; st.vx = st.vy = 0; st.wait = rnd(8, 16); pickTarget() }   // 튀고 나면 8~16초 쉬어요
    }

    // 지금 보여 줄 그림: 그림 장수를 시간으로 나눠 '몇 번째 + 다음 장과 얼마나 섞을지(frac)'를 구해요. 다음 장을 frac만큼 겹쳐 그려서 장면이 부드럽게 이어져요
    const swimMs = st.mode === 'dash' ? 45 : SWIM_MS * (1 + (3 - clamp(speedMul, 1, 3)) * 0.25)         // 느리게 갈수록 지느러미도 천천히 살랑거려요
    const idleMs = IDLE_MS * (1 + (3 - clamp(speedMul, 1, 3)) * 0.15) * ((pre === 's_' || pre === 'r_') ? 3 : 1)   // 새우는 쉴 때 더 느리게(다리·더듬이만 살짝)
    const cnt = (fam) => dims.count[pre + fam]
    const has = (fam) => cnt(fam) > 0          // 보라 베타는 지금 헤엄 그림만 있어서, 없는 동작은 헤엄 그림으로 대신해요
    const seq = (fam, tt, n, loop) => { tt = Math.max(0, tt); const i = Math.floor(tt), f = tt - i,   // tt가 음수가 되면(더블클릭한 순간의 시계가 프레임 시계보다 앞설 때) 없는 그림 이름이 만들어져 전체가 멈췄어요
      a = loop ? i % n : Math.min(i, n - 1), b = loop ? (a + 1) % n : (a + 1 < n ? a + 1 : -1); return { fam, key: `${pre}${fam}${a}`, next: b >= 0 ? `${pre}${fam}${b}` : null, frac: f } }
    let pose, flip = st.face < 0
    if (st.mode === 'turn' && !has('turn')) {      // 돌기 그림이 없으면: 몸을 가로로 좁혔다가 반대로 펴서 돌아요
      const tt = (now - st.turnT) / 650
      if (tt >= 1) { st.face = -st.turnFrom; st.mode = 'swim'; flip = st.face < 0 }
      else { pose = seq('swim', now / swimMs, cnt('swim'), true); flip = (tt < 0.5 ? st.turnFrom : -st.turnFrom) < 0; pose.sx = Math.max(0.12, Math.abs(Math.cos(Math.PI * tt))) }
    } else if (st.mode === 'turn') {
      const pace = dims.pace && dims.pace[pre + 'turn']   // 장마다 머무는 시간 배율 (없으면 모두 같은 시간)
      const turnMs = ACTIVE(pre) ? 65 : TURN_MS   // 니모·구피는 한 장에 65ms로 돌아요
      let tt = (now - st.turnT) / turnMs
      if (pace) { let el = (now - st.turnT) / turnMs, i = 0; while (i < pace.length && el >= pace[i]) { el -= pace[i]; i++ } tt = i >= pace.length ? pace.length : i + el / pace[i] }
      if (tt >= cnt('turn')) { st.face = -st.turnFrom; st.mode = 'swim'; flip = st.face < 0 }
      else { pose = seq('turn', tt, cnt('turn'), false); flip = st.turnFrom < 0 }   // 오른쪽→왼쪽은 그대로, 왼쪽→오른쪽은 좌우를 뒤집어서 보여 줘요
    } else if (st.mode === 'flare') {
      const tt = (now - st.flareT) / FLARE_MS
      if (tt >= cnt('flare')) { st.mode = 'swim'; st.flareStill = false } else pose = seq('flare', tt, cnt('flare'), false)
    }
    // 노랑 베타는 위·아래로 갈 때 쓰는 헤엄 그림(swim2)이 따로 있어요
    if (!pose) pose = (has('idle') && resting) ? seq('idle', now / idleMs, cnt('idle'), true) : (() => { const fam = (has('swim2') && Math.abs(st.vy) > Math.abs(st.vx) * 0.35) ? 'swim2' : 'swim'; return seq(fam, now / swimMs, cnt(fam), true) })()
    const dd = dims.dim[pose.key], w = dd.w * SCALE * size, h = dd.h * SCALE * size
    const bob = ACTIVE(pre) ? 0 : Math.sin(now / 2200 + st.phase) * 3 * size   // 니모·구피는 천천히 위아래로 출렁이는 움직임을 없앴어요
    // 가는 방향으로 몸을 기울여요: 올라갈 때는 얼굴이 위로(최대 20도), 내려갈 때는 얼굴이 아래로(최대 20도). 옆으로만 갈 때나 돌기·꼬리 펼치기·쉬기 중에는 수평이에요
    // 가는 방향으로 몸을 기울여요: 올라갈 때는 얼굴이 위로(최대 20도), 내려갈 때는 얼굴이 아래로(최대 20도). 옆으로만 갈 때나 돌기·꼬리 펼치기·쉬기 중에는 수평이에요
    const moving = (pose.fam === 'swim' || pose.fam === 'swim2') && Math.hypot(st.vx, st.vy) > speed * 0.25
    let wantAng = 0
    if (moving) { const deg = Math.atan2(st.vy, Math.max(Math.abs(st.vx), speed * 0.15)) * 180 / Math.PI; wantAng = clamp(deg, -moveOf(pre).maxAng, moveOf(pre).maxAng) * (flip ? -1 : 1) }
    st.ang = (st.ang || 0) + (wantAng - (st.ang || 0)) * Math.min(1, dt * 1.6)         // 천천히 부드럽게 기울어져요
    const tilt = st.ang
    // 다른 동작으로 바뀌는 순간에는 직전 모습을 0.2초 동안 남겨서 서서히 바꿔요
    if (fade.fam !== pose.fam) { fade.last = fade.layers; fade.t0 = now; fade.fam = pose.fam }
    const p = Math.min(1, (now - fade.t0) / 200)
    const sx = pose.sx || 1
    const cur = [{ key: pose.key, a: 1, flip, sx }]; if (pose.next && pose.frac > 0.02) cur.push({ key: pose.next, a: pose.frac, flip, sx })
    fade.layers = cur
    // 그리기
    const W = Math.ceil(w + PAD * 2), H = Math.ceil(h + PAD * 2)
    if (cv.width !== Math.ceil(W * DPR) || cv.height !== Math.ceil(H * DPR)) { cv.width = Math.ceil(W * DPR); cv.height = Math.ceil(H * DPR); cv.style.width = W + 'px'; cv.style.height = H + 'px' }
    const x0 = st.x - w / 2, y0 = st.y + bob - h / 2, fx = Math.floor(x0), fy = Math.floor(y0)
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H)
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
    const draw = (layers, k) => {
      for (const L of layers) {
        const im = imgCache[L.key]; if (!im || !im.complete) continue
        ctx.save(); ctx.globalAlpha = L.a * k
        ctx.translate(PAD + w / 2 + (x0 - fx), PAD + h / 2 + (y0 - fy)); ctx.rotate(tilt * Math.PI / 180); ctx.scale((L.flip ? -1 : 1) * (L.sx || 1), 1)
        ctx.drawImage(im, -w / 2, -h / 2, w, h); ctx.restore()
      }
    }
    if (p < 1) draw(fade.last, 1)
    draw(cur, p < 1 ? p : 1)
    el.style.transform = `translate(${fx - PAD}px, ${fy - PAD}px)`
    st.box = { x: x0, y: y0, w, h, key: pose.key, flip }
  }

  function overFish(x, y) {
    const b = st.box
    if (!b || x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) return false
    const m = maskOf(b.key)
    let cx = Math.floor(((x - b.x) / b.w) * m.cols); const cy = Math.floor(((y - b.y) / b.h) * m.rows)
    if (b.flip) cx = m.cols - 1 - cx
    for (let ddy = -1; ddy <= 1; ddy++) for (let ddx = -1; ddx <= 1; ddx++) {
      const X = cx + ddx, Y = cy + ddy
      if (X >= 0 && X < m.cols && Y >= 0 && Y < m.rows && m.bits[Y * m.cols + X] === '1') return true
    }
    return false
  }
  const flare = (still, t) => { if (st.mode === 'swim' && dims.count[pre + 'flare'] > 0) { st.mode = 'flare'; st.flareT = t === undefined ? performance.now() : t; st.flareStill = !!still } }
  // 더블클릭: 반대 방향으로 돌아서 헤엄쳐요 (니모·구피). 반대쪽에 새 목표를 잡아 주면 평소의 방향 돌기가 알아서 일어나요
  function turnAround() {
    if (st.mode !== 'swim') return
    const d = layout.displays.find((q) => st.x >= q.x && st.x < q.x + q.w && st.y >= q.y && st.y < q.y + q.h) || layout.displays[0]
    const p = pad(), lo = d.x + p, hi = d.x + d.w - p
    let dir = -st.face
    if ((dir > 0 ? hi - st.x : st.x - lo) < 120) dir = -dir   // 반대쪽에 자리가 없으면 그대로 가요
    st.tx = clamp(st.x + dir * rnd(300, 700), lo, hi)
    st.ty = clamp(st.y + rnd(-25, 25), d.y + p * 0.6, d.y + d.h - p * 0.6)
    st.wait = 0
  }
  // 더블클릭(새우): 놀라서 순간이동하듯 멀리 튀어가요. 가는 쪽을 곧바로 보고 0.4초 만에 화면을 가로질러요
  function dash() {
    if (st.mode !== 'swim' && st.mode !== 'turn') return
    const d = layout.displays.find((q) => st.x >= q.x && st.x < q.x + q.w && st.y >= q.y && st.y < q.y + q.h) || layout.displays[0]
    const p = pad(), lo = d.x + p, hi = d.x + d.w - p, ylo = d.y + p * 0.6, yhi = d.y + d.h - p * 0.6
    const roomR = hi - st.x, roomL = st.x - lo
    let dir = Math.random() < roomR / Math.max(1, roomR + roomL) ? 1 : -1   // 자리가 넓은 쪽으로 튀기 쉬워요
    const dist = Math.min(rnd(0.27, 0.45) * d.w, dir > 0 ? roomR : roomL)
    st.dx0 = st.x; st.dy0 = st.y; st.dx1 = clamp(st.x + dir * dist, lo, hi); st.dy1 = clamp(st.y + rnd(-0.05, 0.05) * d.h, ylo, yhi)
    st.dArc = clamp(Math.abs(st.dx1 - st.dx0) * rnd(0.3, 0.45), 0, Math.max(0, Math.min(st.dy0, st.dy1) - ylo))   // 솟는 높이: 가는 거리의 30~45% (위쪽 자리가 모자라면 낮게)
    st.face = dir; st.dashT = performance.now(); st.mode = 'dash'
    st.tx = st.dx1; st.ty = st.dy1
  }
  // 마우스로 잡아서 옮기기: 잡은 동안은 커서를 따라오고, 놓으면 그 자리에서 다시 헤엄쳐요
  function grab(x, y) { st.flareStill = false; st.mode = 'drag'; st.dragDx = st.x - x; st.dragDy = st.y - y; st.vx = st.vy = 0 }
  function dragTo(x, y) { st.x = x + st.dragDx; st.y = y + st.dragDy; st.vx = st.vy = 0 }
  function drop() { st.mode = 'swim'; st.vx = st.vy = 0; st.wait = rnd(0.5, 1.5); pickTarget() }
  return { st, el, pre, mySize, update, overFish, flare, turnAround, dash, grab, dragTo, drop, remove: () => el.remove() }
}

// 몇 마리를 어떤 종류로 띄울지: 분홍·주황 번갈아면 분홍, 주황, 분홍… 순서예요
// 종류마다 보이기/마리 수대로 물고기를 늘리거나 줄여요 (크기·속도는 물고기가 매번 읽어서 바로 반영돼요)
function syncFish() {
  for (const [kind, pre] of KINDS) {
    const want = fishConf[kind].show ? fishConf[kind].count : 0
    const mine = fishes.filter((f) => f.pre === pre)
    for (let i = mine.length; i > want; i--) { const f = mine[i - 1]; f.remove(); fishes.splice(fishes.indexOf(f), 1) }
    for (let i = mine.length; i < want; i++) fishes.push(makeFish(i, pre))
  }
}
const mergeConf = (c) => {
  if (c && c.fish) for (const [k] of KINDS) fishConf[k] = { ...fishConf[k], ...(c.fish[k] || {}) }
}

async function init() {
  dims = window.DIMS
  const c = await bridge.config(); mergeConf(c)
  const l = await bridge.layout(); if (l) layout = l
  bridge.onConfig((c) => { mergeConf(c); syncFish() })
  bridge.onLayout((l) => { layout = l })
  await Promise.all(Object.keys(dims.dim).map((k) => new Promise((r) => { const i = new Image(); i.onload = r; i.onerror = r; i.src = `frames/${k}.webp`; imgCache[k] = i })))
  syncFish()
  last = performance.now(); requestAnimationFrame(loop)
}

// ── 두 마리가 돌아다니다 우연히 '얼굴과 얼굴이 마주치면' 둘 다 꼬리를 크게 펼쳐요 (서로 마주 보고 가까울 때만, 일부러 찾아가진 않아요) ──
let lastMeet = 0
function checkMeet(now) {
  if (fishes.length < 2 || now - lastMeet < 30000) return
  for (let i = 0; i < fishes.length; i++) for (let j = i + 1; j < fishes.length; j++) {
    const a = fishes[i].st, b = fishes[j].st
    if (a.mode !== 'swim' || b.mode !== 'swim') continue
    const [l, r] = a.x <= b.x ? [a, b] : [b, a]
    if (l.face !== 1 || r.face !== -1) continue                            // 서로를 마주 보고 있어야 해요
    const sz = (fishes[i].mySize() + fishes[j].mySize()) / 2
    if (r.x - l.x > 150 * sz || Math.abs(a.y - b.y) > 75 * sz) continue    // 눈과 눈이 150px 안쪽 = 코끼리 서로 닿을 만큼
    fishes[i].flare(true); fishes[j].flare(true); lastMeet = now; return
  }
}

let last = 0
function loop(now) {
  requestAnimationFrame(loop)   // 다음 프레임을 먼저 예약해요: 한 마리에서 오류가 나도 나머지가 멈추지 않게
  const dt = Math.min(0.1, (now - last) / 1000); last = now
  for (const f of fishes) {
    try { f.update(now, dt) }
    catch (e) { console.error('update 오류', f.pre, e); f.st.mode = 'swim'; f.st.wait = 1; f.st.vx = f.st.vy = 0; if (!isFinite(f.st.x) || !isFinite(f.st.y)) { f.st.x = layout.displays[0].x + layout.displays[0].w / 2; f.st.y = layout.displays[0].y + layout.displays[0].h / 2 } }   // 그 한 마리만 헤엄치는 상태로 되돌려요
  }
  try { checkMeet(now) } catch (e) { console.error('meet 오류', e) }
}

// ── 마우스: 물고기 모양(투명하지 않은 부분)에서만 받아요. 그 밖은 클릭이 뒤 창으로 통과 ──
const fishAt = (x, y) => { for (let i = fishes.length - 1; i >= 0; i--) if (fishes[i].overFish(x, y)) return fishes[i]; return null }
let drag = null   // 마우스로 잡은 물고기 { f, sx, sy, moved }
function handleMove(x, y) {
  mouse.x = x; mouse.y = y
  if (drag) {
    if (!drag.moved && Math.hypot(x - drag.sx, y - drag.sy) > 6) { drag.moved = true; drag.f.grab(drag.sx, drag.sy) }   // 조금 움직여야 '옮기기'로 쳐서, 더블클릭은 그대로 돼요
    if (drag.moved) drag.f.dragTo(x, y)
  }
  const over = !!drag || !!fishAt(x, y)
  if (over !== hover) { hover = over; bridge.ignore(!over) }
}
document.addEventListener('mousedown', (e) => { if (e.button !== 0) return; const f = hover ? fishAt(e.clientX, e.clientY) : null; if (f) drag = { f, sx: e.clientX, sy: e.clientY, moved: false } })
function endDrag() { if (!drag) return; const d = drag; drag = null; if (d.moved) d.f.drop(); handleMove(mouse.x, mouse.y) }
document.addEventListener('mouseup', endDrag)
window.addEventListener('blur', endDrag)
document.addEventListener('mousemove', (e) => handleMove(e.clientX, e.clientY))
bridge.onCursor && bridge.onCursor((c) => handleMove(c.x, c.y))   // 윈도우가 알려 주는 마우스 위치 (이벤트가 안 와도 동작)
document.addEventListener('dblclick', (e) => { const f = fishAt(e.clientX, e.clientY); if (f) ((f.pre === 's_' || f.pre === 'r_') ? f.dash() : ACTIVE(f.pre) ? f.turnAround() : f.flare()) })   // 두 번 누르면: 베타는 꼬리를 활짝 펼치고, 니모·구피는 반대 방향으로 돌아요
document.addEventListener('contextmenu', (e) => { if (fishAt(e.clientX, e.clientY)) { e.preventDefault(); bridge.fishMenu && bridge.fishMenu() } })   // 오른쪽 클릭: 타이머 메뉴
window.__fishes = fishes; window.__resetMeet = () => { lastMeet = -1e9 }   // 시험용

init()
