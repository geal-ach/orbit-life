const { app, BrowserWindow, ipcMain, dialog, screen, Tray, Menu, globalShortcut, Notification, nativeImage } = require('electron');
const path = require('node:path'); const fs = require('node:fs');
let mainWindow; let tray = null; let quitting = false;
const editors = new Map(); const noteSnapshots = new Map();
let state = null; let saveChain = Promise.resolve();
const dataFile = () => path.join(app.getPath('userData'), 'orbit-data.json');
const iconPath = () => path.join(__dirname, '../assets/icon.ico');
function log(s) { try { fs.appendFileSync(path.join(app.getPath('userData'), 'orbit.log'), `${new Date().toISOString()} ${s}\n`); } catch {} }

const defaults = () => ({
  version: 2,
  settings: {
    satIcons: { notes: 'U10', timer: 'U4', stopwatch: 'U1', pomodoro: 'U8' },
    fontScale: 'medium', reduceMotion: false, shootingStars: true, soundOn: true,
    tray: true, autostart: false, alwaysOnTop: true, lang: 'ko',
    hotkeys: { quickMemo: 'Control+Shift+Space', toggle: 'Control+Space' },
    pomodoro: { focus: 25, break: 5 }
  },
  folders: [], notes: [], todos: [], ddays: [], trash: [], alarms: [{ id: 'alarm1', time: '09:00', label: '기상', enabled: false }],
  pomodoroLog: {},
  mainBounds: { width: 340, height: 340, x: undefined, y: undefined }
});
function mergeState(raw) {
  const d = defaults();
  if (!raw || typeof raw !== 'object') return d;
  const rs = raw.settings || {};
  return {
    ...d, ...raw, version: 2,
    settings: {
      ...d.settings, ...rs,
      satIcons: { ...d.settings.satIcons, ...(rs.satIcons || {}) },
      hotkeys: { ...d.settings.hotkeys, ...(rs.hotkeys || {}) },
      pomodoro: { ...d.settings.pomodoro, ...(rs.pomodoro || {}) }
    },
    folders: Array.isArray(raw.folders) ? raw.folders : [],
    notes: (Array.isArray(raw.notes) ? raw.notes : []).map(n => ({ pinned: false, updatedAt: 0, ...n })),
    todos: Array.isArray(raw.todos) ? raw.todos : [],
    ddays: Array.isArray(raw.ddays) ? raw.ddays : [],
    trash: Array.isArray(raw.trash) ? raw.trash : [],
    alarms: Array.isArray(raw.alarms) && raw.alarms.length ? raw.alarms : d.alarms,
    pomodoroLog: raw.pomodoroLog && typeof raw.pomodoroLog === 'object' ? raw.pomodoroLog : {},
    mainBounds: raw.mainBounds || d.mainBounds
  };
}
async function loadState() {
  try { return mergeState(JSON.parse(fs.readFileSync(dataFile(), 'utf8'))); }
  catch (e) {
    if (e.code === 'ENOENT') return defaults();
    log(`data load failed; keeping original file untouched: ${e.stack || e}`);
    return { ...defaults(), storageError: '저장 데이터를 읽지 못했습니다. 기존 파일은 그대로 보존했습니다.' };
  }
}
function safeBounds(b, fallback = { width: 340, height: 340 }, minW = 340, minH = 340) {
  const d = screen.getDisplayMatching({ x: b?.x || 0, y: b?.y || 0, width: b?.width || fallback.width, height: b?.height || fallback.height });
  let x = b?.x ?? d.workArea.x + 80, y = b?.y ?? d.workArea.y + 80;
  let w = Math.min(Math.max(b?.width || fallback.width, minW), d.workArea.width);
  let h = Math.min(Math.max(b?.height || fallback.height, minH), d.workArea.height);
  x = Math.max(d.workArea.x, Math.min(x, d.workArea.x + d.workArea.width - w));
  y = Math.max(d.workArea.y, Math.min(y, d.workArea.y + d.workArea.height - h));
  return { x, y, width: w, height: h };
}
function rotateBackups() {
  try {
    const p = dataFile(); if (!fs.existsSync(p)) return;
    const b = i => `${p}.bak${i}`;
    if (fs.existsSync(b(2))) fs.renameSync(b(2), b(3));
    if (fs.existsSync(b(1))) fs.renameSync(b(1), b(2));
    fs.copyFileSync(p, b(1));
  } catch (e) { log(`backup rotate failed: ${e.message}`); }
}
function persist() {
  if (!state || state.storageError) return saveChain;
  saveChain = saveChain.then(async () => {
    const p = dataFile(), tmp = p + '.tmp';
    await fs.promises.mkdir(path.dirname(p), { recursive: true });
    rotateBackups();
    await fs.promises.writeFile(tmp, JSON.stringify(state, null, 2));
    await fs.promises.rename(tmp, p);
  }).catch(e => log(`save failed: ${e.stack || e}`));
  return saveChain;
}

function createMain() {
  const saved = state.mainBounds || {};
  const b = safeBounds({ x: saved.x, y: saved.y, width: 340, height: 340 });
  mainWindow = new BrowserWindow({
    ...b, minWidth: 340, minHeight: 340, maxWidth: 340, maxHeight: 340, frame: false, transparent: true, resizable: false,
    alwaysOnTop: !!state.settings.alwaysOnTop, show: false, backgroundColor: '#00000000', icon: iconPath(),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false }
  });
  mainWindow.setMenuBarVisibility(false);
  if (app.isPackaged) mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  else mainWindow.loadURL('http://127.0.0.1:5173');
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.webContents.on('did-fail-load', (_, code, desc) => log(`load failure ${code}: ${desc}`));
  mainWindow.webContents.on('console-message', (_, details) => { if (details.level >= 2) log(`renderer console: ${details.message}`); });
  mainWindow.webContents.on('render-process-gone', (_, details) => log(`renderer gone: ${JSON.stringify(details)}`));
  let boundsTimer;
  const recordBounds = () => { if (mainWindow && !mainWindow.isDestroyed()) { state.mainBounds = mainWindow.getBounds(); clearTimeout(boundsTimer); boundsTimer = setTimeout(persist, 500); } };
  mainWindow.on('resize', recordBounds); mainWindow.on('move', recordBounds);
  mainWindow.on('close', e => {
    clearTimeout(boundsTimer);
    if (mainWindow && !mainWindow.isDestroyed()) state.mainBounds = mainWindow.getBounds();
    persist();
    if (state.settings.tray && !quitting) { e.preventDefault(); mainWindow.hide(); }
  });
}
function showMain() {
  if (!mainWindow || mainWindow.isDestroyed()) { createMain(); return; }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show(); mainWindow.focus();
}
function createEditor(id) {
  if (editors.has(id) && !editors.get(id).isDestroyed()) { editors.get(id).focus(); return; }
  const note = state.notes.find(n => n.id === id); if (!note) return;
  const b = safeBounds(note.bounds, { width: 520, height: 440 }, 360, 300);
  const win = new BrowserWindow({
    ...b, minWidth: 360, minHeight: 300, frame: false, backgroundColor: '#0a0a0a', icon: iconPath(),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false }
  });
  win.setMenuBarVisibility(false);
  editors.set(id, win); const wcId = win.webContents.id;
  if (app.isPackaged) win.loadFile(path.join(__dirname, '../dist/index.html'), { query: { editor: id } });
  else win.loadURL(`http://127.0.0.1:5173/?editor=${encodeURIComponent(id)}`);
  let boundsTimer;
  const keep = () => { const n = state.notes.find(x => x.id === id); if (n && !win.isDestroyed()) { n.bounds = safeBounds(win.getBounds(), { width: 520, height: 440 }, 360, 300); clearTimeout(boundsTimer); boundsTimer = setTimeout(persist, 500); } };
  win.on('resize', keep); win.on('move', keep);
  win.on('close', () => { clearTimeout(boundsTimer); keep(); clearTimeout(boundsTimer); persist(); });
  win.on('closed', () => { editors.delete(id); noteSnapshots.delete(wcId); });
  win.webContents.on('did-fail-load', (_, c, d) => log(`editor load ${c}: ${d}`));
  win.webContents.on('console-message', (_, details) => { if (details.level >= 2) log(`editor console: ${details.message}`); });
  win.webContents.on('render-process-gone', (_, d) => log(`editor gone ${JSON.stringify(d)}`));
}
function openQuickMemo() {
  const qn = state.settings && state.settings.lang === 'en' ? 'Quick Memo' : '빠른 메모';
  if (!state.folders.length) state.folders.push({ id: 'f' + Date.now().toString(36), name: qn });
  const folder = state.folders.find(f => f.name === qn || f.name === '빠른 메모' || f.name === 'Quick Memo') || state.folders[0];
  const note = { id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), folderId: folder.id, title: '', body: '', html: '', pinned: false, updatedAt: Date.now(), bounds: { width: 520, height: 440 } };
  state.notes.push(note); persist();
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('data:changed', state);
  createEditor(note.id);
}
function notify(title, body) {
  try { if (Notification.isSupported()) new Notification({ title, body, icon: iconPath(), silent: true }).show(); }
  catch (e) { log(`notify failed: ${e.message}`); }
}
const FALLBACK_ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAVElEQVR4nO2RwQ4AERBD+/z/P3NBajLZZJdkL3or+tSQ/lDtkiS+hN2XU61et3h8QqzpApbMYia1H3JQXBseDzs9axH3AbaHuA04N4MMlN4YfuFKauIqP/m9EC47AAAAAElFTkSuQmCC';
const trayIconPath = () => path.join(__dirname, '../assets/tray.ico');
function trayImage() {
  try { const img = nativeImage.createFromPath(trayIconPath()); if (!img.isEmpty()) return img; } catch {}
  try { const img = nativeImage.createFromPath(iconPath()); if (!img.isEmpty()) return img.resize({ width: 16, height: 16 }); } catch {}
  try { const f = nativeImage.createFromDataURL(FALLBACK_ICON); if (!f.isEmpty()) return f; } catch {}
  return nativeImage.createEmpty();
}
function trayMenu() {
  const en = state && state.settings && state.settings.lang === 'en';
  return Menu.buildFromTemplate([
    { label: en ? 'Open' : '열기', click: showMain },
    { label: en ? 'Quick memo' : '빠른 메모', click: openQuickMemo },
    { type: 'separator' },
    { label: en ? 'Quit' : '종료', click: () => { quitting = true; app.quit(); } }
  ]);
}
function refreshTray() { try { if (tray) tray.setContextMenu(trayMenu()); } catch {} }
function createTray() {
  try {
    tray = new Tray(trayImage());
    tray.setToolTip('Orbit Life');
    tray.setContextMenu(trayMenu());
    tray.on('click', () => { if (mainWindow && mainWindow.isVisible() && !mainWindow.isMinimized()) mainWindow.hide(); else showMain(); });
  } catch (e) { log(`tray failed: ${e.stack || e}`); }
}
function registerHotkeys() {
  try {
    globalShortcut.unregisterAll();
    const hk = state.settings.hotkeys || {};
    if (hk.toggle) globalShortcut.register(hk.toggle, () => { if (mainWindow && mainWindow.isVisible() && !mainWindow.isMinimized()) mainWindow.hide(); else showMain(); });
    if (hk.quickMemo) globalShortcut.register(hk.quickMemo, openQuickMemo);
  } catch (e) { log(`hotkey failed: ${e.stack || e}`); }
}
function applyLoginItem() { try { app.setLoginItemSettings({ openAtLogin: !!state.settings.autostart }); } catch {} }

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on('second-instance', showMain);
function orbitDebugDump() {
  if (!process.env.ORBIT_DEBUG || !mainWindow || mainWindow.isDestroyed()) return;
  setTimeout(async () => {
    try {
      const result = await mainWindow.webContents.executeJavaScript(`(async () => {
        const d1 = window.__orbitDebug ? window.__orbitDebug() : null;
        await new Promise(r => setTimeout(r, 1600));
        const d2 = window.__orbitDebug ? window.__orbitDebug() : null;
        const imgOk = await new Promise(res => { const i = new Image(); i.onload = () => res('ok'); i.onerror = () => res('error'); i.src = 'assets/starfield.png'; });
        return { d1, d2, imgOk };
      })()`);
      fs.writeFileSync(path.join(app.getPath('userData'), 'orbit-debug.json'), JSON.stringify(result, null, 2));
    } catch (e) { log('debug dump failed: ' + (e.stack || e)); }
    app.quit();
  }, 4500);
}
app.whenReady().then(async () => {
  state = await loadState();
  createMain(); createTray(); registerHotkeys(); applyLoginItem(); orbitDebugDump();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createMain(); });
});
app.on('window-all-closed', () => { if (!state?.settings?.tray && process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => { try { globalShortcut.unregisterAll(); } catch {} });

ipcMain.handle('data:load', event => { noteSnapshots.set(event.sender.id, new Set(state.notes.map(n => n.id))); return state; });
ipcMain.handle('data:save', (event, next, editorId) => {
  if (state.storageError) throw new Error(state.storageError);
  if (editorId) {
    const incoming = next.notes?.find(n => n.id === editorId), current = state.notes.find(n => n.id === editorId);
    if (incoming && current) Object.assign(current, incoming, { bounds: current.bounds, pinned: current.pinned });
  } else {
    const known = noteSnapshots.get(event.sender.id) || new Set(), incoming = next.notes || [];
    const incomingIds = new Set(incoming.map(n => n.id));
    const removed = new Set([...known].filter(id => !incomingIds.has(id)));
    const added = incoming.filter(n => !known.has(n.id) && !state.notes.some(c => c.id === n.id));
    const merged = state.notes.filter(n => !removed.has(n.id)).map(cur => {
      const inc = incoming.find(n => n.id === cur.id);
      return inc ? { ...cur, pinned: !!inc.pinned, folderId: inc.folderId ?? cur.folderId } : cur;
    });
    state = { ...state, ...next, mainBounds: state.mainBounds, notes: [...merged, ...added] };
    noteSnapshots.set(event.sender.id, incomingIds);
    registerHotkeys(); applyLoginItem(); refreshTray();
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setAlwaysOnTop(!!state.settings.alwaysOnTop);
  }
  if (editorId && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('data:changed', state);
  return persist().then(() => true);
});
ipcMain.handle('editor:open', (_, id) => createEditor(id));
ipcMain.on('editor:close', e => { const w = BrowserWindow.fromWebContents(e.sender); if (w) w.close(); });
ipcMain.on('main:close', () => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close(); });
ipcMain.on('main:hide', () => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide(); });
ipcMain.on('win:minimize-self', e => { const w = BrowserWindow.fromWebContents(e.sender); if (w) w.minimize(); });
ipcMain.on('editor:bounds', (e, b) => { const w = BrowserWindow.fromWebContents(e.sender); if (!w) return; const id = [...editors].find(([, v]) => v === w)?.[0]; const n = state.notes.find(x => x.id === id); if (n) { n.bounds = safeBounds(b, { width: 520, height: 440 }, 360, 300); persist(); } });
ipcMain.handle('image:pick', async () => {
  const r = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }] });
  if (r.canceled) return null;
  const f = r.filePaths[0];
  return `data:${({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' })[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream'};base64,${fs.readFileSync(f).toString('base64')}`;
});
ipcMain.handle('export:save', async (_, filename, content) => {
  const r = await dialog.showSaveDialog({ defaultPath: filename });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, content, 'utf8'); return r.filePath;
});
ipcMain.on('notify', (_, title, body) => notify(String(title || ''), String(body || '')));
ipcMain.on('quickmemo:open', () => openQuickMemo());
ipcMain.on('app:quit', () => { quitting = true; app.quit(); });
ipcMain.on('log:error', (_, m) => log(m));
