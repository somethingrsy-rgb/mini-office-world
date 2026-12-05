// 베타 물고기 바탕화면 펫: 화면 위에 투명한 창을 항상 띄우고 그 안에서 베타가 아주 천천히 헤엄쳐요.
// 물고기가 없는 부분은 클릭이 뒤에 있는 창으로 그대로 통과해서 업무에 방해되지 않아요.
const { app, dialog, Notification, BrowserWindow, Tray, Menu, screen, ipcMain, nativeImage, globalShortcut } = require('electron')
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')

app.disableHardwareAcceleration()   // 원격 데스크톱·가상 PC에서도 투명한 창이 제대로 보여요

const logFile = () => path.join(app.getPath('userData'), 'betta.log')
const log = (m) => { try { fs.appendFileSync(logFile(), `[${new Date().toISOString()}] ${m}\n`) } catch { /* 무시 */ } }
process.on('uncaughtException', (e) => { log('오류: ' + (e && e.stack || e)); try { dialog.showErrorBox('베타 물고기 오류', String(e && e.message || e) + '\n\n기록: ' + logFile()) } catch { /* 무시 */ } })

if (!app.requestSingleInstanceLock()) { app.quit() }
else app.on('second-instance', () => { try { new Notification({ title: '베타는 이미 실행 중이에요', body: '작업표시줄 오른쪽 아래(^ 안쪽)에서 물고기 아이콘을 찾아 보세요.' }).show() } catch { /* 무시 */ } })

const cfgFile = () => path.join(app.getPath('userData'), 'config.json')
// 물고기 종류마다 따로: show 보이기, count 마리 수(1~5), size 크기, speed 속도(1 = 아주 천천히)
const defFish = () => ({ pink: { show: true, count: 2, size: 0.5, speed: 1 }, orange: { show: false, count: 1, size: 0.5, speed: 1 }, purple: { show: false, count: 1, size: 0.5, speed: 1 }, nemo: { show: true, count: 1, size: 0.5, speed: 1 }, guppy: { show: true, count: 5, size: 0.5, speed: 1 }, champagne: { show: true, count: 2, size: 0.5, speed: 1 }, yellow: { show: true, count: 1, size: 0.5, speed: 1 }, shrimp: { show: true, count: 3, size: 0.5, speed: 1 }, cherry: { show: true, count: 3, size: 0.5, speed: 1 } })
let cfg = { hidden: false, behind: true, hourly: true, fish: defFish() }
try {
  const saved = JSON.parse(fs.readFileSync(cfgFile(), 'utf8'))
  cfg = { ...cfg, ...saved, fish: { ...defFish(), ...(saved.fish || {}) } }
  if (!saved.fish && (saved.species || saved.count)) {   // 이전 버전 설정(종류 하나 + 공통 마리 수·크기·속도)을 새 방식으로 옮겨요
    const old = { size: saved.size || 1, speed: saved.speed || 1, count: saved.count || 2 }
    const kinds = saved.species === 'both' ? ['pink', 'orange', 'purple'] : [saved.species || 'pink']
    for (const k of ['pink', 'orange', 'purple']) cfg.fish[k] = { show: kinds.includes(k), count: old.count, size: old.size, speed: old.speed }
  }
} catch { /* 처음 실행 */ }
if (!cfg.guppy2Gone) { delete cfg.fish.guppy2; cfg.fish.guppy.show = true; cfg.fish.guppy.count = 5; cfg.guppy2Gone = true }   // 구피 2는 없어졌고 블루 구피가 기본이에요: 한 번만 블루 구피를 켜고 5마리로 맞춰요
if (!cfg.sizeV2) { for (const k of Object.keys(cfg.fish)) cfg.fish[k].size = 0.5; cfg.sizeV2 = true }   // 예전의 가장 작은 크기(0.5)가 이제 기본 크기예요: 저장된 크기를 한 번만 새 기본으로 맞춰요
const save = () => { try { fs.writeFileSync(cfgFile(), JSON.stringify(cfg)) } catch { /* 무시 */ } }

let win = null, tray = null, bottomProc = null

// 열린 창들의 '뒤'에서만 헤엄치기 (윈도우): 베타 창을 계속 맨 뒤(바탕화면 바로 위)로 보내요. 끄면 다시 항상 맨 위에 떠요.
function applyLayer() {
  if (!win || win.isDestroyed()) return
  try { bottomProc && bottomProc.kill() } catch { /* 무시 */ }
  bottomProc = null
  if (cfg.behind && process.platform === 'win32') {
    win.setAlwaysOnTop(false)
    try {
      const hwnd = win.getNativeWindowHandle().readBigUInt64LE(0).toString()
      const script = fs.readFileSync(path.join(__dirname, 'bottom.ps1'), 'utf8').replace('__HWND__', hwnd)
      bottomProc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { windowsHide: true })
      bottomProc.on('error', () => { bottomProc = null; win.setAlwaysOnTop(true, 'floating') })   // 파워셸을 못 쓰면 예전처럼 맨 위에 둬요
    } catch (e) { log('맨 뒤로 보내기 실패: ' + e); win.setAlwaysOnTop(true, 'floating') }
  } else win.setAlwaysOnTop(true, 'floating')
}

// 모든 모니터를 덮는 투명 창 하나를 써요 (베타가 모든 모니터를 돌아다녀요)
function layout() {
  const ds = screen.getAllDisplays()
  const x0 = Math.min(...ds.map((d) => d.bounds.x)), y0 = Math.min(...ds.map((d) => d.bounds.y))
  const x1 = Math.max(...ds.map((d) => d.bounds.x + d.bounds.width)), y1 = Math.max(...ds.map((d) => d.bounds.y + d.bounds.height))
  return {
    origin: { x: x0, y: y0 }, w: x1 - x0, h: y1 - y0,
    displays: ds.map((d) => ({ x: d.bounds.x - x0, y: d.bounds.y - y0, w: d.bounds.width, h: d.bounds.height })),
  }
}
function fit() {
  const l = layout()
  win.setBounds({ x: l.origin.x, y: l.origin.y, width: l.w, height: l.h })
  win.webContents.send('layout', l)
}

let pollStarted = false
function createWindow() {
  win = new BrowserWindow({
    transparent: true, frame: false, resizable: false, movable: false, focusable: false, hasShadow: false,
    alwaysOnTop: true, skipTaskbar: true, fullscreenable: false, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  })
  win.setIgnoreMouseEvents(true)   // forward 옵션은 쓰지 않아요: 윈도우 전역 마우스 훅을 만들어서 빠르게 더블클릭하면 멈추는 원인이 될 수 있어요. 마우스 위치는 아래 50ms 주기로 직접 보내요
  fit()
  win.loadFile('index.html')
  win.once('ready-to-show', () => { if (!cfg.hidden) win.showInactive(); applyLayer() })
  // 마우스 위치는 윈도우 쪽에서 직접 읽어서 보내요 (투명 창이 마우스 이벤트를 무시하는 동안에도 물고기가 알아챌 수 있게)
  if (pollStarted) return
  pollStarted = true
  let lastC = ''
  setInterval(() => {
    if (!win || win.isDestroyed() || !win.isVisible()) return
    const p = screen.getCursorScreenPoint(), o = layout().origin
    const c = `${p.x - o.x},${p.y - o.y}`
    if (c !== lastC) { lastC = c; win.webContents.send('cursor', { x: p.x - o.x, y: p.y - o.y }) }
  }, 50)
  screen.on('display-metrics-changed', () => win && fit())
}

// ── 알림 LED: 모니터마다 투명한 창 하나를 맨 위에 띄우고 테두리를 한 장으로 이어서 그려요 (네 변을 따로 만들면 모서리가 끊겨 보였어요). 평소엔 클릭이 뒤 창으로 통과하고, 마우스가 테두리 위에 있을 때만 눌려서 누르면 사라져요 ──
const LED_COLORS = { timer: '#c9a8ff', hour: '#c9a8ff' }   // 타이머 끝·정각 모두 연보라색
let ledWins = [], ledTimeout = 0, ledPoll = 0, timerEnd = 0, timerTimeout = 0, lastHour = new Date().getHours()
function hideLED() {
  clearTimeout(ledTimeout); clearInterval(ledPoll); ledPoll = 0
  ledWins.forEach((l) => { try { l.win.destroy() } catch { /* 무시 */ } }); ledWins = []
}
function showLED(kind) {
  hideLED()
  const T = kind === 'timer' ? 10 : 14, color = LED_COLORS[kind]   // 타이머 LED는 얇게
  for (const d of screen.getAllDisplays()) {
    const { x, y, width, height } = d.bounds
    const lw = new BrowserWindow({ x, y, width, height, transparent: true, frame: false, resizable: false, movable: false, focusable: false, hasShadow: false, skipTaskbar: true, fullscreenable: false, show: false, alwaysOnTop: true, webPreferences: { preload: path.join(__dirname, 'led-preload.js'), contextIsolation: true, nodeIntegration: false } })
    lw.setAlwaysOnTop(true, 'screen-saver')
    lw.setIgnoreMouseEvents(true)
    lw.loadFile('led.html', { query: { c: color, k: kind, t: String(T) } })
    lw.once('ready-to-show', () => lw.showInactive())
    ledWins.push({ win: lw, bounds: d.bounds, T, ignoring: true })
  }
  // 마우스가 테두리 위에 있을 때만 클릭을 받아요
  ledPoll = setInterval(() => {
    const p = screen.getCursorScreenPoint()
    for (const l of ledWins) {
      if (l.win.isDestroyed()) continue
      const { x, y, width, height } = l.bounds, e = l.T + 4
      const inside = p.x >= x && p.x < x + width && p.y >= y && p.y < y + height
      const onEdge = inside && (p.x - x < e || x + width - p.x <= e || p.y - y < e || y + height - p.y <= e)
      if (onEdge === l.ignoring) { l.ignoring = !onEdge; l.win.setIgnoreMouseEvents(l.ignoring) }
    }
  }, 50)
  ledTimeout = setTimeout(hideLED, 10 * 60 * 1000)   // 아무도 안 눌러도 10분 뒤엔 꺼져요
}
// 시간 직접 입력: 작은 입력 창 하나를 띄워서 분(1~999)을 받아요
let promptWin = null
function askTimer() {
  if (promptWin && !promptWin.isDestroyed()) { promptWin.focus(); return }
  promptWin = new BrowserWindow({ width: 320, height: 190, resizable: false, minimizable: false, maximizable: false, alwaysOnTop: true, autoHideMenuBar: true, title: '타이머 시간 입력', webPreferences: { preload: path.join(__dirname, 'prompt-preload.js'), contextIsolation: true, nodeIntegration: false } })
  promptWin.setMenu(null); promptWin.loadFile('prompt.html'); promptWin.on('closed', () => { promptWin = null })
}
ipcMain.on('timer-custom', (_e, v) => { const n = Math.round(Number(v)); if (n >= 1 && n <= 999) startTimer(n); if (promptWin && !promptWin.isDestroyed()) promptWin.close() })
ipcMain.on('timer-custom-cancel', () => { if (promptWin && !promptWin.isDestroyed()) promptWin.close() })
function startTimer(min) {
  clearTimeout(timerTimeout); timerEnd = 0
  if (min > 0) { timerEnd = Date.now() + min * 60000; timerTimeout = setTimeout(() => { timerEnd = 0; showLED('timer'); tray && tray.setContextMenu(buildMenu()) }, min * 60000) }
  if (tray) { tray.setToolTip(min > 0 ? `fish 타이머 ${min}분` : 'fish'); tray.setContextMenu(buildMenu()) }
}
// 정각 알림: 시(hour)가 바뀌는 순간을 알아채요 (컴퓨터가 잠들었다 깨어나도 한 번만)
setInterval(() => { const h = new Date().getHours(); if (h !== lastHour) { lastHour = h; if (cfg.hourly !== false) showLED('hour') } }, 1000)
ipcMain.on('led-click', hideLED)
// 물고기를 오른쪽 클릭하면 타이머 메뉴가 떠요 (운영체제 메뉴라서 열린 창 위에도 보여요)
ipcMain.on('fish-menu', () => {
  if (!win || win.isDestroyed()) return
  const menu = Menu.buildFromTemplate([{ label: timerEnd ? `타이머 (남은 ${Math.max(1, Math.ceil((timerEnd - Date.now()) / 60000))}분)` : '타이머 — 몇 분 뒤에 알려 줄까요?', enabled: false }, { type: 'separator' }, ...timerItems(), { type: 'separator' }, { label: '닫기' }])
  // 트레이 아이콘의 메뉴로 띄워요: 포커스가 없는 투명 창에서 띄운 메뉴는 바깥을 눌러도 안 닫혔는데, 트레이 메뉴는 바깥을 누르거나 Esc를 누르면 닫혀요
  try { if (tray) return tray.popUpContextMenu(menu) } catch (e) { log('트레이 메뉴 실패: ' + e) }
  menu.popup({ window: win })
})
// 트레이 메뉴를 열 때 남은 타이머 시간을 새로 보여 줘요
const sendCfg = () => win && win.webContents.send('config', cfg)
function toggleHidden() { cfg.hidden = !cfg.hidden; save(); cfg.hidden ? win.hide() : (win.showInactive(), applyLayer()); tray && tray.setContextMenu(buildMenu()) }

const timerItems = () => [5, 10, 15, 20, 25, 30, 60].map((n) => ({ label: `${n}분`, click: () => startTimer(n) })).concat([{ type: 'separator' }, { label: '타이머 취소', enabled: !!timerEnd, click: () => startTimer(0) }, { type: 'separator' }, { label: '시간 직접 입력…', click: askTimer }])
const KINDS = [['pink', '블루 베타'], ['orange', '주황 베타'], ['purple', '퍼플 베타'], ['nemo', '니모'], ['guppy', '블루 구피'], ['champagne', '샴페인 구피'], ['yellow', '옐로우 베타'], ['shrimp', '레드킹콩 새우'], ['cherry', '체리 새우']]
const SIZES = [['가장 작게', 0.2], ['아주 작게', 0.3], ['작게', 0.4], ['보통 (기본)', 0.5], ['조금 크게', 0.7], ['크게', 1], ['아주 크게', 1.5], ['가장 크게', 2]]
function buildMenu() {
  const setFish = (k, key, v) => () => { cfg.fish[k][key] = v; save(); sendCfg(); tray.setContextMenu(buildMenu()) }
  return Menu.buildFromTemplate([
    { label: (cfg.hidden ? '전체 보이기' : '전체 숨기기') + ' (Ctrl+Alt+B)', click: toggleHidden },
    { type: 'separator' },
    ...KINDS.map(([k, name]) => ({ label: `${cfg.fish[k].show ? '☑' : '☐'} ${name}`, submenu: [
      { label: '보이기', type: 'checkbox', checked: !!cfg.fish[k].show, click: () => { cfg.fish[k].show = !cfg.fish[k].show; save(); sendCfg(); tray.setContextMenu(buildMenu()) } },
      { type: 'separator' },
      { label: '마리 수', submenu: [1, 2, 3, 4, 5, 6, 8, 10].map((n) => ({ label: `${n}마리`, type: 'radio', checked: cfg.fish[k].count === n, click: setFish(k, 'count', n) })) },
      { label: '크기 (모두 같게)', submenu: SIZES.map(([l, v]) => ({ label: l, type: 'radio', checked: !(cfg.fish[k].sizes || []).length && cfg.fish[k].size === v, click: () => { cfg.fish[k].size = v; delete cfg.fish[k].sizes; save(); sendCfg(); tray.setContextMenu(buildMenu()) } })) },
      { label: '크기 (마리마다 따로)', submenu: Array.from({ length: cfg.fish[k].count }, (_, n) => ({ label: `${n + 1}번째`, submenu: SIZES.map(([l, v]) => ({ label: l, type: 'radio', checked: ((cfg.fish[k].sizes || [])[n] ?? cfg.fish[k].size) === v, click: () => { const ss = cfg.fish[k].sizes || []; for (let q = 0; q < cfg.fish[k].count; q++) if (ss[q] == null) ss[q] = cfg.fish[k].size; ss[n] = v; cfg.fish[k].sizes = ss; save(); sendCfg(); tray.setContextMenu(buildMenu()) } })) })) },
      { label: '헤엄 속도', submenu: [['아주 천천히', 1], ['조금 느리게', 1.7], ['보통', 3]].map(([l, v]) => ({ label: l, type: 'radio', checked: cfg.fish[k].speed === v, click: setFish(k, 'speed', v) })) },
    ] })),
    { type: 'separator' },
    { label: timerEnd ? `타이머 (남은 ${Math.max(1, Math.ceil((timerEnd - Date.now()) / 60000))}분)` : '타이머', submenu: timerItems() },
    { label: '정각 알림 (연보라 LED)', type: 'checkbox', checked: cfg.hourly !== false, click: (m) => { cfg.hourly = m.checked; save() } },
    { type: 'separator' },
    { label: '열린 창 뒤에서만 헤엄치기 (바탕화면에만 보여요)', type: 'checkbox', checked: cfg.behind !== false, click: (m) => { cfg.behind = m.checked; save(); applyLayer() } },
    { label: '시작할 때 자동 실행', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: (m) => app.setLoginItemSettings({ openAtLogin: m.checked }) },
    { type: 'separator' },
    { label: '종료', click: () => app.quit() },
  ])
}

// 창 이벤트 연결: 화면 프로세스가 죽으면 앱이 꺼지지 않고 다시 불러와요 (원인은 기록 파일에 남겨요)
function hookWin() {
  const w = win, wc = w.webContents
  wc.on('did-fail-load', (_e, c, d) => log('화면 불러오기 실패: ' + c + ' ' + d))
  wc.on('render-process-gone', (_e, d) => { log('화면 프로세스 종료: ' + JSON.stringify(d)); try { if (!w.isDestroyed()) w.reload() } catch (e) { log('다시 불러오기 실패: ' + e) } })
  wc.on('unresponsive', () => log('화면이 응답하지 않아요'))
  wc.on('responsive', () => log('화면이 다시 응답해요'))
  wc.on('console-message', (_e, lv, msg) => { if (lv >= 2) log('화면 오류: ' + msg) })
  w.on('closed', () => log('창이 닫혔어요'))
}

app.whenReady().then(() => {
  log('시작: ' + app.getVersion() + ' / ' + process.platform + ' / 화면 ' + screen.getAllDisplays().length + '개')
  createWindow(); hookWin()
  try { new Notification({ title: '베타가 시작됐어요 🐟', body: '화면을 천천히 헤엄쳐요. 베타를 두 번 누르면 꼬리를 활짝 펼쳐요. 설정은 작업표시줄 오른쪽 아래 물고기 아이콘에서 해요.' }).show() } catch { /* 무시 */ }
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 32 }))
  tray.setToolTip('fish')
  tray.setContextMenu(buildMenu())
  tray.on('click', () => { tray.setContextMenu(buildMenu()); tray.popUpContextMenu() })
  globalShortcut.register('CommandOrControl+Alt+B', toggleHidden)
})

// 물고기 위에서는 마우스를 받고(더블클릭), 그 밖에서는 클릭이 뒤 창으로 통과해요
ipcMain.on('ignore', (_e, ignore) => { win && win.setIgnoreMouseEvents(!!ignore) })
ipcMain.handle('config', () => cfg)
ipcMain.handle('layout', () => layout())
let quitting = false
app.on('before-quit', () => { quitting = true })
app.on('window-all-closed', () => {
  if (quitting) return app.quit()
  log('창이 닫혀서 다시 만들어요'); try { createWindow(); hookWin() } catch (e) { log('창 다시 만들기 실패: ' + e); app.quit() }
})
app.on('will-quit', () => { globalShortcut.unregisterAll(); try { bottomProc && bottomProc.kill() } catch { /* 무시 */ } })
