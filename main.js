/* CueDeck 主进程：窗口、文件、网易云接口、全局快捷键、外部程序调用 */
const { app, BrowserWindow, ipcMain, dialog, shell, globalShortcut, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const https = require('https');
const http = require('http');
const { spawn } = require('child_process');

const ROOT = __dirname;
let win = null;
let stageWin = null;   // 独立「屏幕歌词」投屏窗口
let mvWin = null;      // 独立「MV 投屏」窗口
let tray = null;
let closeToTray = false;
let registeredHotkeys = [];
let DATA_DIR = null;   // 便携数据目录（应用目录内 data/），不可写时回退到 userData

const AUDIO_EXT = ['.mp3', '.wav', '.flac', '.ogg', '.m4a', '.aac', '.wma', '.aiff', '.opus', '.mp4'];
const VIDEO_EXT = ['.mp4', '.m4v', '.webm', '.mkv', '.mov', '.avi', '.wmv', '.flv', '.ogv', '.ts'];

app.setAppUserModelId('com.cuedeck.app');
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) { app.quit(); }
else {
  app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });
}

/* ---------- 便携数据目录 ---------- */
function legacyDir() { return path.join(app.getPath('userData'), 'cuedeck'); }
function portableDir() { return path.join(ROOT, 'data'); }
function dataFile() { return path.join(DATA_DIR || portableDir(), 'cuedeck-data.json'); }
function cacheDir() { return path.join(DATA_DIR || portableDir(), 'audio-cache'); }
function musicDir() { return path.join(DATA_DIR || portableDir(), 'music'); }
function coverDir() { return path.join(DATA_DIR || portableDir(), 'covers'); }
function lyricDir() { return path.join(DATA_DIR || portableDir(), 'lyrics'); }
function mvDir() { return path.join(DATA_DIR || portableDir(), 'mv-cache'); }
// 相对路径一律相对应用根目录解析；绝对路径原样返回
function resolveAbs(p) {
  if (!p || typeof p !== 'string') return p;
  if (path.isAbsolute(p) || /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('\\\\') || p.startsWith('file:')) return p;
  return path.join(ROOT, p.replace(/\\/g, '/'));
}
function relToRoot(abs) {
  const rel = path.relative(ROOT, path.resolve(abs));
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return rel.split(path.sep).join('/');
  return null;
}
// 把工程里的绝对路径改写为可随文件夹搬迁的相对路径
function portableizePath(p) {
  if (!p || typeof p !== 'string') return p;
  if (!path.isAbsolute(p) && !/^[A-Za-z]:[\\/]/.test(p)) return p.replace(/\\/g, '/');
  const oldCache = path.join(legacyDir(), 'audio-cache');
  if (path.dirname(path.resolve(p)).toLowerCase() === oldCache.toLowerCase()) {
    return 'data/audio-cache/' + path.basename(p);
  }
  return relToRoot(p) || p;
}
function portableizeJson(d) {
  if (!d || typeof d !== 'object') return d;
  (d.library || []).forEach(t => {
    if (t.path) t.path = portableizePath(t.path);
    if (t.coverPath) t.coverPath = portableizePath(t.coverPath);
    if (t.lyricPath) t.lyricPath = portableizePath(t.lyricPath);
    if (t.mvPath) t.mvPath = portableizePath(t.mvPath);
    if (t.mvCover) t.mvCover = portableizePath(t.mvCover);
  });
  if (d.settings && d.settings.interludePath) d.settings.interludePath = portableizePath(d.settings.interludePath);
  const pathAction = a => a === 'open' || a === 'command';
  (d.events || []).forEach(e => { if (pathAction(e.action) && e.target) e.target = portableizePath(e.target); });
  (d.cues || []).forEach(c => { if (pathAction(c.action) && c.target) c.target = portableizePath(c.target); });
  (d.hotkeys || []).forEach(h => { if (pathAction(h.action) && h.target) h.target = portableizePath(h.target); });
  return d;
}
async function ensureCache() {
  const d = cacheDir();
  await fsp.mkdir(d, { recursive: true });
  return d;
}
// 选定数据目录 + 自动迁移旧版（%APPDATA%/cuedeck）数据
async function setupData() {
  const target = portableDir();
  try {
    await fsp.mkdir(target, { recursive: true });
    await fsp.access(target, fs.constants.W_OK);
    DATA_DIR = target;
  } catch (e) {
    DATA_DIR = legacyDir();   // 只读安装目录时回退
    await fsp.mkdir(DATA_DIR, { recursive: true });
  }
  await ensureCache();
  await fsp.mkdir(musicDir(), { recursive: true });
  await fsp.mkdir(coverDir(), { recursive: true });
  await fsp.mkdir(lyricDir(), { recursive: true });
  await fsp.mkdir(mvDir(), { recursive: true });
  const old = legacyDir();
  const oldJson = path.join(old, 'cuedeck-data.json');
  try {
    if (!fs.existsSync(dataFile()) && fs.existsSync(oldJson)) {
      let txt = await fsp.readFile(oldJson, 'utf8');
      try { txt = JSON.stringify(portableizeJson(JSON.parse(txt)), null, 2); } catch (e) {}
      await fsp.writeFile(dataFile(), txt, 'utf8');
    }
    const oldCache = path.join(old, 'audio-cache');
    if (fs.existsSync(oldCache)) {
      for (const f of await fsp.readdir(oldCache)) {
        const dst = path.join(cacheDir(), f);
        if (!fs.existsSync(dst)) await fsp.copyFile(path.join(oldCache, f), dst);
      }
    }
    // 幂等：已存在的数据文件也做一次路径便携化
    if (fs.existsSync(dataFile())) {
      const d = JSON.parse(await fsp.readFile(dataFile(), 'utf8'));
      await fsp.writeFile(dataFile(), JSON.stringify(portableizeJson(d), null, 2), 'utf8');
    }
  } catch (e) { console.warn('migrate failed:', e.message); }
}

/* ---------- 窗口 ---------- */
function createWindow() {
  const iconPath = path.join(ROOT, 'assets', 'icon.png');
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 680,
    title: 'CueDeck · 节目切歌台',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#0c1016',
    show: false,
    webPreferences: {
      preload: path.join(ROOT, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false,       // 允许 <audio> 直接读取本地 file:// 音频（本地应用专用）
      backgroundThrottling: false, // 最小化后定时器不被节流，保证定时触发准确
      spellcheck: false
    }
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(ROOT, 'src', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; });
  win.on('close', (e) => {
    if (closeToTray && tray) { e.preventDefault(); win.hide(); }
  });
  // 外部链接用系统浏览器打开
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

function createTray() {
  try {
    const iconPath = path.join(ROOT, 'assets', 'icon.png');
    if (!fs.existsSync(iconPath)) return;
    const img = nativeImage.createFromPath(iconPath);
    tray = new Tray(img.resize({ width: 16, height: 16 }));
    tray.setToolTip('CueDeck · 节目切歌台');
    const menu = Menu.buildFromTemplate([
      { label: '显示主窗口', click: () => { win && win.show(); win && win.focus(); } },
      { label: '隐藏窗口', click: () => win && win.hide() },
      { type: 'separator' },
      { label: '打开屏幕歌词窗口', click: () => { createStageWindow(); if (win && win.webContents) win.webContents.send('stage:opened'); } },
      { label: '打开 MV 投屏窗口', click: () => { createMvWindow(); if (win && win.webContents) win.webContents.send('mvStage:opened'); } },
      { label: '退出 CueDeck', click: () => { closeToTray = false; app.quit(); } }
    ]);
    tray.setContextMenu(menu);
    tray.on('double-click', () => { win && win.show(); });
  } catch (e) { console.warn('tray unavailable:', e.message); }
}

/* ---------- 屏幕歌词投屏窗口 ---------- */
function createStageWindow(opts = {}) {
  if (stageWin && !stageWin.isDestroyed()) { stageWin.show(); stageWin.focus(); return true; }
  stageWin = new BrowserWindow({
    width: opts.width || 1100, height: opts.height || 680,
    minWidth: 640, minHeight: 420,
    title: 'CueDeck · 屏幕歌词',
    backgroundColor: '#05070b',
    show: false,
    webPreferences: {
      preload: path.join(ROOT, 'preload.js'),
      contextIsolation: true, nodeIntegration: false,
      webSecurity: false,       // 允许加载本地缓存封面
      backgroundThrottling: false,
      spellcheck: false
    }
  });
  stageWin.setMenuBarVisibility(false);
  stageWin.loadFile(path.join(ROOT, 'src', 'stage.html'));
  stageWin.webContents.once('did-finish-load', () => {
    if (win && win.webContents) win.webContents.send('stage:ready');
  });
  stageWin.once('ready-to-show', () => {
    stageWin.show();
    if (opts.fullscreen) stageWin.setFullScreen(true);
  });
  stageWin.on('closed', () => {
    stageWin = null;
    if (win && win.webContents) win.webContents.send('stage:closed');
  });
  return true;
}

/* ---------- MV 投屏窗口 ---------- */
function createMvWindow(opts = {}) {
  if (mvWin && !mvWin.isDestroyed()) { mvWin.show(); mvWin.focus(); return true; }
  mvWin = new BrowserWindow({
    width: opts.width || 1000, height: opts.height || 620,
    minWidth: 560, minHeight: 360,
    title: 'CueDeck · MV 投屏',
    backgroundColor: '#000000',
    show: false,
    webPreferences: {
      preload: path.join(ROOT, 'preload.js'),
      contextIsolation: true, nodeIntegration: false,
      webSecurity: false,       // 允许 <video> 加载本地缓存 MV（file://）
      backgroundThrottling: false,
      spellcheck: false
    }
  });
  mvWin.setMenuBarVisibility(false);
  mvWin.loadFile(path.join(ROOT, 'src', 'mv.html'));
  mvWin.webContents.once('did-finish-load', () => {
    if (win && win.webContents) win.webContents.send('mvStage:ready');
  });
  mvWin.once('ready-to-show', () => {
    mvWin.show();
    if (opts.fullscreen) mvWin.setFullScreen(true);
  });
  mvWin.on('closed', () => {
    mvWin = null;
    if (win && win.webContents) win.webContents.send('mvStage:closed');
  });
  return true;
}

app.whenReady().then(async () => {
  setupExternalVideoHeaders();
  await setupData();
  createWindow();
  createTray();
});
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

/* ---------- 通用 HTTP（支持重定向 / 二进制） ---------- */
function request(url, opts = {}, redirects = 0) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch (e) { return reject(new Error('无效 URL: ' + url)); }
    const lib = u.protocol === 'https:' ? https : http;
    const headers = Object.assign({
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
      'Accept': '*/*',
      'Connection': 'close'
    }, opts.headers || {});
    const req = lib.request({
      protocol: u.protocol, hostname: u.hostname, port: u.port || undefined,
      path: u.pathname + u.search, method: opts.method || 'GET', headers, timeout: opts.timeout || 20000
    }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirects < 6) {
        res.resume();
        const next = new URL(res.headers.location, url).toString();
        return resolve(request(next, opts, redirects + 1));
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({
        status: res.statusCode, headers: res.headers,
        body: Buffer.concat(chunks), url
      }));
    });
    req.on('timeout', () => req.destroy(new Error('请求超时')));
    req.on('error', reject);
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

const NE_HEADERS = (cookie) => ({
  'Referer': 'https://music.163.com/',
  'Origin': 'https://music.163.com',
  'Accept': 'application/json, text/plain, */*',
  'Cookie': cookie && cookie.trim() ? cookie.trim() : 'appver=2.0.2; os=pc; NMTID=00OCueDeck0000000000000000000000;'
});

async function neApi(apiPath, cookie) {
  const r = await request('https://music.163.com' + apiPath, { headers: NE_HEADERS(cookie) });
  try { return JSON.parse(r.body.toString('utf8')); }
  catch (e) { throw new Error('网易云返回非 JSON (HTTP ' + r.status + ')'); }
}

function parsePlaylistId(input) {
  const s = String(input || '').trim();
  const m = s.match(/[?&/]id=(\d+)/) || s.match(/^(\d{4,})$/);
  return m ? m[1] : null;
}
function parseSongId(input) {
  const s = String(input || '').trim();
  const m = s.match(/(?:song\?id=|song\/|&id=|^)(\d{4,})/);
  return m ? m[1] : null;
}
function normalizeTrack(t) {
  if (!t) return null;
  return {
    id: String(t.id),
    name: t.name || '未知曲目',
    artists: (t.artists || t.ar || []).map(a => a.name).filter(Boolean).join(' / ') || (t.artist && t.artist.name) || '未知歌手',
    album: (t.album && t.album.name) || (t.al && t.al.name) || '',
    duration: Math.round((t.duration || t.dt || 0) / 1000),
    cover: (t.album && (t.album.picUrl || t.album.blurPicUrl)) || '',
    fee: t.fee || 0
  };
}

/* ---------- 网易云 MV ---------- */
function parseMvId(input) {
  const s = String(input || '').trim();
  const m = s.match(/(?:mv\?id=|mv\/|[?&]id=|^)(\d{4,})/);
  return m ? m[1] : null;
}
function normalizeMv(m) {
  if (!m) return null;
  return {
    id: String(m.id || m.mvid || ''),
    name: m.name || '未知 MV',
    artist: m.artistName || (m.artists || []).map(a => a.name).filter(Boolean).join(' / ') || '',
    duration: Math.round((m.duration || 0) / 1000),
    cover: m.cover || m.imgurl16v9 || m.coverUrl || '',
    playCount: m.playCount || 0
  };
}
async function neMvSearch(keyword, cookie, limit = 20) {
  const j = await neApi(`/api/search/get?s=${encodeURIComponent(keyword || '')}&type=1004&limit=${limit}&offset=0`, cookie);
  return ((j && j.result && j.result.mvs) || []).map(normalizeMv).filter(m => m.id);
}
async function neMvDetail(mvid, cookie) {
  const j = await neApi(`/api/mv/detail?id=${mvid}`, cookie);
  const d = j && j.data;
  if (!d) return null;
  const brs = [];
  if (d.brs && typeof d.brs === 'object') {
    Object.keys(d.brs).forEach(br => { if (d.brs[br]) brs.push({ br: Number(br), url: String(d.brs[br]) }); });
    brs.sort((a, b) => a.br - b.br);
  }
  return {
    id: String(d.id || mvid), name: d.name || '', artist: d.artistName || '',
    cover: d.cover || '', duration: Math.round((d.duration || 0) / 1000), brs
  };
}
// 取 MV 直链：/api/mv/detail 的 brs 直接给出各清晰度的 mp4 地址（带过期签名），
// 故长期使用应下载缓存；旧 /api/mv/url 已下线，仅作兜底。
async function resolveMvUrl(mvid, cookie, quality) {
  const q = Number(quality) || 720;
  try {
    const d = await neMvDetail(mvid, cookie);
    if (d && d.brs.length) {
      const pick = d.brs.find(b => b.br === q) || d.brs.filter(b => b.br <= q).pop() || d.brs[0];
      if (pick && pick.url) return { url: pick.url.replace(/^http:\/\//, 'https://'), r: pick.br, size: 0 };
    }
  } catch (e) {}
  for (const api of [`/api/mv/url?id=${mvid}&r=${q}`, `/api/mv/url?id=${mvid}`]) {
    try {
      const j = await neApi(api, cookie);
      if (j && j.data && j.data.url) return { url: j.data.url, r: j.data.r || q, size: j.data.size || 0 };
    } catch (e) {}
  }
  return null;
}
async function downloadMv(mvid, name, cookie, quality) {
  const got = await resolveMvUrl(mvid, cookie, quality);
  if (!got) return { ok: false, error: '未取得 MV 直链：该 MV 可能需要登录 Cookie 或已下架，可尝试降低清晰度或改用本地视频文件' };
  try {
    const r = await request(got.url, { headers: NE_HEADERS(cookie), timeout: 90000 });
    const ct = String(r.headers['content-type'] || '');
    const isMp4 = r.body.length > 12 && r.body.slice(4, 8).toString('latin1') === 'ftyp';
    if (r.status !== 200 || r.body.length < 100000 || (!isMp4 && !/video|mp4|octet-stream/i.test(ct))) {
      return { ok: false, error: `MV 直链返回的不是可播放视频 (HTTP ${r.status}, ${(r.body.length / 1024).toFixed(0)} KB)` };
    }
    const dest = path.join(mvDir(), `${safeName(name || mvid)}__${mvid}.mp4`);
    await fsp.writeFile(dest, r.body);
    return { ok: true, path: relToRoot(dest) || dest, size: r.body.length, url: got.url, quality: got.r || quality || '720' };
  } catch (e) { return { ok: false, error: 'MV 下载失败：' + e.message }; }
}

/* ---------- 外链 MV：B 站 / 视频直链 ---------- */
const BILI_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const BILI_HEADERS = (biliCookie) => ({
  'User-Agent': BILI_UA,
  'Referer': 'https://www.bilibili.com/',
  'Origin': 'https://www.bilibili.com',
  'Accept': 'application/json, text/plain, */*',
  'Cookie': (biliCookie && biliCookie.trim()) || ''
});
const BILI_QN = { 240: 16, 480: 32, 720: 64, 1080: 80 };
const QN_LABEL = { 16: '360P', 32: '480P', 64: '720P', 80: '1080P' };

// B 站 CDN 直链有 Referer 防盗链，渲染层 <video> 不能自定义请求头，
// 故在默认 session 上给视频 CDN 请求统一注入 Referer（主窗口与投屏窗口共用）。
function setupExternalVideoHeaders() {
  try {
    const { session } = require('electron');
    session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
      const u = String(details.url || '');
      if (/bilivideo|hdslb\.com|mountaintoys\.cn|\/upgcxcode\//i.test(u)) {
        details.requestHeaders = Object.assign({}, details.requestHeaders, {
          'Referer': 'https://www.bilibili.com/',
          'Origin': 'https://www.bilibili.com'
        });
      }
      callback({ requestHeaders: details.requestHeaders });
    });
  } catch (e) {}
}

// 自动识别输入类型：网易云 MV / B 站 / 视频直链 / 未知
function classifyMvInput(input) {
  const s = String(input || '').trim();
  if (!s) return { kind: 'unknown', input: s };
  if (/^https?:\/\//i.test(s)) {
    // 明显的视频文件直链（含 B 站 CDN 分段）优先按直链处理，避免长签名查询串被误判为 BV 号
    if (/\.(mp4|flv|m4v|webm|mov|mkv|m3u8)(\?|$|#)/i.test(s) || /\/upgcxcode\//i.test(s))
      return { kind: 'direct', url: s, input: s };
    if (/bilibili\.com|b23\.tv|(?:^|[\/?=&])BV[0-9A-Za-z]{10}/i.test(s)) return { kind: 'bilibili', input: s };
    if (/music\.163\.com|\/mv\?id=|\/mv\//i.test(s)) return { kind: 'netease', id: parseMvId(s), input: s };
    return { kind: 'direct', url: s, input: s };
  }
  if (/^BV[0-9A-Za-z]{10}$/i.test(s) || /^av\d{2,}$/i.test(s)) return { kind: 'bilibili', input: s };
  if (/^\d{4,}$/.test(s)) return { kind: 'netease', id: parseMvId(s), input: s };
  return { kind: 'unknown', input: s };
}
async function biliKey(input) {
  const s = String(input || '').trim();
  let m = s.match(/(BV[0-9A-Za-z]{10})/i);
  if (m) return { type: 'bvid', val: m[1] };
  m = s.match(/av(\d{2,})/i) || s.match(/[?&]aid=(\d{2,})/i);
  if (m) return { type: 'aid', val: m[1] };
  // b23.tv 短链：跟随重定向后从最终 URL 提取 BV / av
  if (/b23\.tv/i.test(s)) {
    try {
      const url = /^https?:\/\//i.test(s) ? s : 'https://' + s;
      const r = await request(url, { headers: { 'User-Agent': BILI_UA }, timeout: 15000 });
      const final = String(r.url || '');
      const mm = final.match(/(BV[0-9A-Za-z]{10})/i) || final.match(/av(\d{2,})/i);
      if (mm) return { type: /^av/i.test(mm[0]) ? 'aid' : 'bvid', val: /^av/i.test(mm[0]) ? mm[1] : mm[0] };
    } catch (e) {}
    return null;
  }
  return null;
}
async function biliDetail(input, biliCookie) {
  const k = await biliKey(input);
  if (!k) return { ok: false, error: '无法识别 B 站链接，请粘贴 bilibili.com/video/BV… 、av 号或 b23.tv 短链' };
  const q = k.type === 'bvid' ? 'bvid=' + k.val : 'aid=' + k.val;
  try {
    const r = await request('https://api.bilibili.com/x/web-interface/view?' + q, { headers: BILI_HEADERS(biliCookie), timeout: 20000 });
    const j = JSON.parse(r.body.toString('utf8'));
    if (j.code !== 0 || !j.data) return { ok: false, error: 'B 站未查到该视频（' + (j.message || 'code ' + j.code) + '）' };
    const d = j.data;
    return { ok: true, kind: 'bilibili', mv: {
      id: d.bvid || k.val, aid: d.aid, cid: d.cid,
      name: d.title || ('B 站视频 ' + k.val),
      artist: (d.owner && d.owner.name) || 'B 站 UP 主',
      cover: String(d.pic || '').replace(/^http:\/\//, 'https://'),
      duration: d.duration || 0,
      pages: (d.pages || []).length,
      source: 'bilibili'
    } };
  } catch (e) { return { ok: false, error: 'B 站视频信息获取失败：' + e.message }; }
}
async function biliPlayUrl(input, quality, biliCookie) {
  const d = await biliDetail(input, biliCookie);
  if (!d.ok) return d;
  const mv = d.mv;
  const qn = BILI_QN[Number(quality)] || 64;
  const api = `https://api.bilibili.com/x/player/playurl?bvid=${encodeURIComponent(mv.id)}&cid=${mv.cid}&qn=${qn}&fnval=0&fnver=0&fourk=0`;
  try {
    const r = await request(api, { headers: BILI_HEADERS(biliCookie), timeout: 20000 });
    const j = JSON.parse(r.body.toString('utf8'));
    if (j.code !== 0 || !j.data) return { ok: false, error: 'B 站播放地址获取失败（' + (j.message || 'code ' + j.code) + '）' };
    const du = j.data.durl || [];
    if (!du.length || !du[0].url) return { ok: false, error: 'B 站未返回可播放地址，可能需要登录 Cookie 或该视频受版权限制' };
    if (du.length > 1) return { ok: false, error: `该 B 站视频为 ${du.length} 段流，暂不支持完整缓存，请换单段视频或改用本地文件` };
    const got = Number(j.data.quality) || qn;
    return { ok: true, kind: 'bilibili', url: du[0].url, quality: got,
      qualityLabel: QN_LABEL[got] || (got + 'P'), size: du[0].size || 0,
      format: j.data.format || '', mv };
  } catch (e) { return { ok: false, error: 'B 站播放地址获取失败：' + e.message }; }
}
async function downloadExternalMv(kind, input, name, cookie, quality, biliCookie) {
  if (kind === 'netease') return await downloadMv(String(input), name, cookie, quality);
  let got;
  if (kind === 'bilibili') {
    got = await biliPlayUrl(input, quality, biliCookie);
    if (!got.ok) return got;
  } else if (kind === 'direct') {
    const u = String(input || '').trim();
    if (!/^https?:\/\//i.test(u)) return { ok: false, error: '无效的视频直链地址' };
    got = { ok: true, kind: 'direct', url: u, quality: '直链', size: 0 };
  } else return { ok: false, error: '不支持的外链类型' };
  try {
    // 直接粘贴 B 站 CDN 直链时同样需要 Referer，否则 403
    const isBiliCdn = /bilivideo|hdslb\.com|mountaintoys\.cn|\/upgcxcode\//i.test(got.url);
    const headers = (kind === 'bilibili' || isBiliCdn) ? BILI_HEADERS(biliCookie) : { 'User-Agent': BILI_UA };
    const r = await request(got.url, { headers, timeout: 180000 });
    const ct = String(r.headers['content-type'] || '');
    const isMp4 = r.body.length > 12 && r.body.slice(4, 8).toString('latin1') === 'ftyp';
    if (r.status !== 200 || r.body.length < 100000 || (!isMp4 && !/video|mp4|octet-stream|flv/i.test(ct))) {
      return { ok: false, error: `外链返回的不是可播放视频 (HTTP ${r.status}, ${(r.body.length / 1024).toFixed(0)} KB)，可能被防盗链拦截，请改用本地视频文件` };
    }
    const key = kind === 'bilibili' ? String(got.mv && got.mv.id || 'bili') : 'external';
    const dest = path.join(mvDir(), `${safeName(name || key)}__${kind}-${safeName(key)}.mp4`);
    await fsp.writeFile(dest, r.body);
    return { ok: true, path: relToRoot(dest) || dest, size: r.body.length,
      url: got.url, quality: got.qualityLabel || got.quality || quality, kind };
  } catch (e) { return { ok: false, error: '外链 MV 缓存失败：' + e.message }; }
}

/* 尝试取得可下载直链 */
async function resolveSongUrl(id, cookie, level) {
  const lv = level || 'standard';
  const sources = [];
  try {
    const j = await neApi(`/api/song/enhance/player/url/v1?ids=[${id}]&level=${lv}&encodeType=mp3`, cookie);
    if (j && j.data && j.data[0] && j.data[0].url) sources.push(j.data[0].url);
  } catch (e) {}
  if (!sources.length) {
    try {
      const j2 = await neApi(`/api/song/url?id=${id}&br=128000`, cookie);
      if (j2 && j2.data && j2.data[0] && j2.data[0].url) sources.push(j2.data[0].url);
    } catch (e) {}
  }
  sources.push(`https://music.163.com/song/media/outer/url?id=${id}.mp3`);
  for (const url of sources) {
    try {
      const r = await request(url, { headers: NE_HEADERS(cookie), timeout: 25000 });
      const ct = String(r.headers['content-type'] || '');
      const head = r.body.slice(0, 3).toString('latin1');
      const isAudio = /audio|mpeg|octet-stream|flac|mp4/i.test(ct) || head === 'ID3' || (r.body[0] === 0xff && (r.body[1] & 0xe0) === 0xe0);
      if (r.status === 200 && r.body.length > 20000 && isAudio && !/404|text\/html/.test(ct)) {
        return { url: r.url || url, body: r.body, via: url };
      }
    } catch (e) {}
  }
  return null;
}

/* ---------- IPC：数据 ---------- */
ipcMain.handle('data:load', async () => {
  try { return JSON.parse(await fsp.readFile(dataFile(), 'utf8')); }
  catch (e) { return null; }
});
ipcMain.handle('data:save', async (_, data) => {
  const f = dataFile();
  const tmp = f + '.tmp';
  await fsp.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await fsp.rename(tmp, f);
  return true;
});
ipcMain.handle('data:path', () => dataFile());
ipcMain.handle('data:export', async (_, json) => {
  const r = await dialog.showSaveDialog(win, {
    title: '导出节目工程', defaultPath: 'CueDeck-节目工程.json',
    filters: [{ name: 'JSON 工程文件', extensions: ['json'] }]
  });
  if (r.canceled || !r.filePath) return null;
  await fsp.writeFile(r.filePath, json, 'utf8');
  return r.filePath;
});
ipcMain.handle('data:import', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: '导入节目工程', properties: ['openFile'],
    filters: [{ name: 'JSON 工程文件', extensions: ['json'] }]
  });
  if (r.canceled || !r.filePaths[0]) return null;
  return await fsp.readFile(r.filePaths[0], 'utf8');
});

/* ---------- IPC：文件对话框 / 文件系统 ---------- */
ipcMain.handle('dialog:audio', async (_, multi = true) => {
  const r = await dialog.showOpenDialog(win, {
    title: '选择音频文件', properties: multi ? ['openFile', 'multiSelections'] : ['openFile'],
    filters: [
      { name: '音频文件', extensions: AUDIO_EXT.map(e => e.slice(1)) },
      { name: '所有文件', extensions: ['*'] }
    ]
  });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('dialog:any', async (_, multi = false) => {
  const r = await dialog.showOpenDialog(win, {
    title: '选择文件 / 快捷方式', properties: multi ? ['openFile', 'multiSelections'] : ['openFile'],
    filters: [{ name: '所有文件', extensions: ['*'] }]
  });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('dialog:folder', async () => {
  const r = await dialog.showOpenDialog(win, { title: '选择文件夹', properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('fs:scanAudio', async (_, dir) => {
  const out = [];
  dir = resolveAbs(dir);
  async function walk(d, depth) {
    if (depth > 3) return;
    let items = [];
    try { items = await fsp.readdir(d, { withFileTypes: true }); } catch (e) { return; }
    for (const it of items) {
      const p = path.join(d, it.name);
      if (it.isDirectory()) await walk(p, depth + 1);
      else if (AUDIO_EXT.includes(path.extname(it.name).toLowerCase())) {
        try { const st = await fsp.stat(p); out.push({ path: p, name: path.basename(p, path.extname(p)), size: st.size }); }
        catch (e) {}
      }
    }
  }
  await walk(dir, 0);
  return out;
});
ipcMain.handle('fs:exists', (_, p) => fs.existsSync(resolveAbs(p)));
// 读取已缓存音频的实际码率/大小（用于曲库显示"已下载音质"）
ipcMain.handle('audio:info', async (_, p) => {
  try {
    const abs = resolveAbs(p);
    const st = await fsp.stat(abs);
    const len = Math.min(220000, st.size);
    const fd = await fsp.open(abs, 'r');
    const buf = Buffer.alloc(len);
    await fd.read(buf, 0, len, 0);
    await fd.close();
    return { ok: true, bitrate: mp3Bitrate(buf), size: st.size };
  } catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('fs:info', async (_, p) => {
  try { const s = await fsp.stat(resolveAbs(p)); return { size: s.size, mtime: s.mtimeMs }; } catch (e) { return null; }
});
ipcMain.handle('app:paths', () => ({
  dataDir: DATA_DIR, userData: DATA_DIR, cache: cacheDir(), music: musicDir(),
  covers: coverDir(), lyrics: lyricDir(), mvs: mvDir(), app: ROOT, legacy: legacyDir()
}));

/* ---------- 封面 / 歌词缓存 ---------- */
function safeName(s) { return (String(s == null ? '' : s).replace(/[\\/:*?"<>|]/g, '_')).slice(0, 80); }
// 从 MP3 帧头读取实际码率（kbps），用于曲库显示已缓存音频的真实音质
function mp3Bitrate(buf) {
  let off = 0;
  if (buf.length > 10 && buf.toString('latin1', 0, 3) === 'ID3') {
    off = 10 + (((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f));
  }
  const V1L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
  const V2L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
  const end = Math.min(buf.length - 4, off + 200000);
  for (let i = off; i < end; i++) {
    if (buf[i] !== 0xff || (buf[i + 1] & 0xe0) !== 0xe0) continue;
    const h = buf.readUInt32BE(i);
    const ver = (h >>> 19) & 3, layer = (h >>> 17) & 3;
    const brIdx = (h >>> 12) & 0xf, srIdx = (h >>> 10) & 3;
    if (ver === 1 || layer !== 1 || brIdx === 0 || brIdx === 15 || srIdx === 3) continue;
    const br = ver === 3 ? V1L3[brIdx] : (ver === 2 ? V2L3[brIdx] : 0);
    if (br) return br;
  }
  return 0;
}
function qualityInfo(body, level) {
  return { quality: level || 'standard', bitrate: mp3Bitrate(body), size: body.length };
}
function imageExt(b) {
  if (b[0] === 0xff && b[1] === 0xd8) return '.jpg';
  if (b.slice(0, 4).toString('latin1') === '\x89PNG') return '.png';
  if (b.slice(0, 4).toString('latin1') === 'RIFF') return '.webp';
  return '';
}
// 取封面地址：优先用曲库里已有的 picUrl，否则查歌曲详情
// 搜索/歌单接口只返回 album.picId，不带封面 URL；用批量详情接口补全 picUrl，供搜索列表显示缩略图
async function fillCoverUrls(list, cookie) {
  const need = (list || []).filter(t => !t.cover).map(t => t.id);
  if (!need.length) return list;
  try {
    const j = await neApi(`/api/song/detail?ids=[${need.join(',')}]`, cookie);
    const map = new Map(((j && j.songs) || []).map(s => [String(s.id), (s.album && (s.album.picUrl || s.album.blurPicUrl)) || '']));
    (list || []).forEach(t => { if (!t.cover) t.cover = String(map.get(String(t.id)) || '').replace(/^http:\/\//, 'https://'); });
  } catch (e) {}
  return list;
}
async function coverUrlOf(id, cookie, hint) {
  let u = String(hint || '');
  if (!u) {
    try {
      const j = await neApi(`/api/song/detail?ids=[${id}]`, cookie);
      const s = j && j.songs && j.songs[0];
      u = (s && s.album && (s.album.picUrl || s.album.blurPicUrl)) || '';
    } catch (e) {}
  }
  return u ? u.replace(/^http:\/\//, 'https://') : '';
}
async function saveCover(id, name, cookie, hint) {
  const url = await coverUrlOf(id, cookie, hint);
  if (!url) return null;
  const finalUrl = /\?/.test(url) ? url : url + '?param=600y600';
  try {
    const r = await request(finalUrl, {
      headers: Object.assign({}, NE_HEADERS(cookie), { 'Accept': 'image/avif,image/webp,image/*,*/*' }),
      timeout: 20000
    });
    const b = r.body, ext = imageExt(b);
    if (r.status !== 200 || b.length < 1000 || !ext) return null;
    const dest = path.join(coverDir(), `${safeName(name || id)}__${id}${ext}`);
    await fsp.writeFile(dest, b);
    return { path: relToRoot(dest) || dest, size: b.length, url: finalUrl };
  } catch (e) { return null; }
}
async function saveLyric(id, cookie) {
  try {
    const j = await neApi(`/api/song/lyric?id=${id}&lv=1&kv=1&tv=-1`, cookie);
    const lrc = (j && j.lrc && j.lrc.lyric) || '';
    const tlyric = (j && j.tlyric && j.tlyric.lyric) || '';
    if (!lrc.trim()) return null;
    const dest = path.join(lyricDir(), `${id}.json`);
    await fsp.writeFile(dest, JSON.stringify({ id, lrc, tlyric }), 'utf8');
    return { path: relToRoot(dest) || dest, lrc, tlyric };
  } catch (e) { return null; }
}

/* ---------- IPC：网易云 ---------- */
ipcMain.handle('ne:search', async (_, { keyword, limit = 30, offset = 0, cookie } = {}) => {
  const j = await neApi(`/api/search/get?s=${encodeURIComponent(keyword || '')}&type=1&limit=${limit}&offset=${offset}`, cookie);
  const songs = (j && j.result && j.result.songs) || [];
  return await fillCoverUrls(songs.map(normalizeTrack).filter(Boolean), cookie);
});
ipcMain.handle('ne:playlist', async (_, { input, cookie } = {}) => {
  const id = parsePlaylistId(input);
  if (!id) throw new Error('无法识别歌单 ID，请粘贴歌单链接或纯数字 ID');
  let j = await neApi(`/api/playlist/detail?id=${id}`, cookie);
  let result = j && j.result;
  if (!result || !result.tracks) {
    j = await neApi(`/api/v6/playlist/detail?id=${id}&n=1000`, cookie);
    result = j && j.result;
  }
  if (!result || !result.tracks) throw new Error('歌单获取失败（可能不存在、私密或需要登录 Cookie）');
  return {
    id,
    name: result.name || ('网易云歌单 ' + id),
    cover: result.coverImgUrl || '',
    creator: (result.creator && result.creator.nickname) || '',
    count: result.trackCount || result.tracks.length,
    tracks: await fillCoverUrls(result.tracks.map(normalizeTrack).filter(Boolean), cookie)
  };
});
ipcMain.handle('ne:songs', async (_, { ids, cookie } = {}) => {
  const list = (ids || []).join(',');
  const j = await neApi(`/api/song/detail?ids=[${list}]`, cookie);
  return ((j && j.songs) || []).map(normalizeTrack).filter(Boolean);
});
ipcMain.handle('ne:download', async (_, { id, name, cookie, level, withCover, coverUrl, withLyric, fee } = {}) => {
  const got = await resolveSongUrl(id, cookie, level);
  if (!got) {
    const vip = (Number(fee) === 1 || Number(fee) === 4) && !String(cookie || '').trim();
    return { ok: false, reason: vip ? 'vip' : 'restricted',
      error: vip ? '该曲为网易云会员专属，尚未登录账号，无法缓存。请到「设置 → 网易云接入」填入 Cookie，或绑定一个本地音频文件。'
                 : '未取得可用直链：该曲可能受版权/VIP 限制，请在设置中填入网易云 Cookie，或改用「绑定本地文件」' };
  }
  const dir = await ensureCache();
  const dest = path.join(dir, `${safeName(name || id)}__${id}.mp3`);
  await fsp.writeFile(dest, got.body);
  const out = Object.assign({ ok: true, path: relToRoot(dest) || dest, via: got.via }, qualityInfo(got.body, level));
  if (withCover) { const c = await saveCover(id, name, cookie, coverUrl); if (c) out.cover = c.path; }
  if (withLyric) { const l = await saveLyric(id, cookie); if (l) out.lyric = l.path; }
  return out;
});
ipcMain.handle('ne:batchDownload', async (ev, { items, cookie, level, withCover, withLyric } = {}) => {
  const results = [];
  for (let i = 0; i < (items || []).length; i++) {
    const it = items[i];
    const lv = it.level || level;               // 支持每首曲目单独指定音质
    try {
      const got = await resolveSongUrl(it.id, cookie, lv);
      if (got) {
        const dir = await ensureCache();
        const dest = path.join(dir, `${safeName(it.name || it.id)}__${it.id}.mp3`);
        await fsp.writeFile(dest, got.body);
        const r = Object.assign({ id: it.id, ok: true, path: relToRoot(dest) || dest }, qualityInfo(got.body, lv));
        if (withCover) { const c = await saveCover(it.id, it.name, cookie, it.coverUrl); if (c) r.cover = c.path; }
        if (withLyric) { const l = await saveLyric(it.id, cookie); if (l) r.lyric = l.path; }
        results.push(r);
      } else {
        const vip = (Number(it.fee) === 1 || Number(it.fee) === 4) && !String(cookie || '').trim();
        results.push({ id: it.id, ok: false, reason: vip ? 'vip' : 'restricted' });
      }
    } catch (e) { results.push({ id: it.id, ok: false, error: e.message }); }
    ev.sender.send('ne:progress', { done: i + 1, total: items.length, name: it.name });
  }
  return results;
});
// 单独补封面 / 取歌词（不下载音频）
ipcMain.handle('ne:cover', async (_, { id, name, cookie, coverUrl } = {}) => {
  const c = await saveCover(id, name, cookie, coverUrl);
  return c ? { ok: true, path: c.path, size: c.size } : { ok: false, error: '未取得封面（该曲可能没有专辑图或网络不通）' };
});
ipcMain.handle('ne:lyric', async (_, { id, cookie } = {}) => {
  const l = await saveLyric(id, cookie);
  return l ? { ok: true, path: l.path, lrc: l.lrc, tlyric: l.tlyric } : { ok: false, error: '该曲暂无歌词或网络不通' };
});
ipcMain.handle('lyric:read', async (_, p) => {
  try {
    const abs = resolveAbs(p), txt = await fsp.readFile(abs, 'utf8');
    if (/\.json$/i.test(abs)) { const j = JSON.parse(txt); return { lrc: j.lrc || '', tlyric: j.tlyric || '' }; }
    return { lrc: txt, tlyric: '' };
  } catch (e) { return null; }
});
ipcMain.handle('lyric:find', (_, audioPath) => {
  const abs = resolveAbs(audioPath);
  if (!abs) return null;
  const base = path.join(path.dirname(abs), path.basename(abs, path.extname(abs)) + '.lrc');
  if (fs.existsSync(base)) return relToRoot(base) || base;
  return null;
});
ipcMain.handle('lyric:saveCustom', async (_, { name, text } = {}) => {
  const dest = path.join(lyricDir(), `${safeName(name || 'custom')}__${Date.now().toString(36)}.lrc`);
  await fsp.writeFile(dest, String(text || ''), 'utf8');
  return relToRoot(dest) || dest;
});
ipcMain.handle('dialog:lyric', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: '选择 LRC 歌词文件', properties: ['openFile'],
    filters: [{ name: '歌词文件', extensions: ['lrc', 'txt'] }, { name: '所有文件', extensions: ['*'] }]
  });
  if (r.canceled || !r.filePaths[0]) return null;
  return { path: r.filePaths[0], text: await fsp.readFile(r.filePaths[0], 'utf8') };
});
ipcMain.handle('dialog:image', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: '选择封面图片', properties: ['openFile'],
    filters: [{ name: '图片文件', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp'] }]
  });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('dialog:video', async (_, multi = false) => {
  const r = await dialog.showOpenDialog(win, {
    title: '选择 MV 视频文件', properties: multi ? ['openFile', 'multiSelections'] : ['openFile'],
    filters: [
      { name: '视频文件', extensions: VIDEO_EXT.map(e => e.slice(1)) },
      { name: '所有文件', extensions: ['*'] }
    ]
  });
  return r.canceled ? [] : r.filePaths;
});

/* ---------- IPC：全局快捷键 ---------- */
ipcMain.handle('hotkey:register', (_, list) => {
  globalShortcut.unregisterAll();
  registeredHotkeys = [];
  const results = [];
  for (const h of (list || [])) {
    if (!h || !h.acc || !h.enabled) { results.push({ acc: h && h.acc, ok: false, reason: '未启用' }); continue; }
    let ok = false;
    try {
      ok = globalShortcut.register(h.acc, () => {
        if (win && win.webContents) win.webContents.send('hotkey:fired', { id: h.id, acc: h.acc });
      });
    } catch (e) { ok = false; }
    results.push({ acc: h.acc, ok, reason: ok ? '' : '被占用或格式无效' });
    if (ok) registeredHotkeys.push(h.acc);
  }
  return results;
});
ipcMain.handle('hotkey:check', (_, acc) => {
  try { return globalShortcut.isRegistered(acc); } catch (e) { return false; }
});
ipcMain.handle('hotkey:clear', () => { globalShortcut.unregisterAll(); registeredHotkeys = []; return true; });

/* ---------- IPC：执行外部内容 ---------- */
ipcMain.handle('sys:run', async (_, { type, target, args, cwd } = {}) => {
  if (!target) throw new Error('未设置目标');
  let p = String(target);
  if (type === 'file' || type === 'shortcut') p = resolveAbs(p);
  else if (type === 'command' && /^(data|assets|src)[\\/]/i.test(p)) p = resolveAbs(p);
  try {
    if (type === 'url') { await shell.openExternal(p); return { ok: true }; }
    if (type === 'file' || type === 'shortcut') {
      const err = await shell.openPath(p);
      if (err) throw new Error(err);
      return { ok: true };
    }
    // 命令行（args 会拼接到命令末尾）
    const cmd = args ? `${p} ${args}` : p;
    const child = spawn(cmd, { shell: true, detached: true, stdio: 'ignore', cwd: cwd ? resolveAbs(cwd) : undefined });
    child.unref();
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
});

/* ---------- IPC：窗口 / 应用 ---------- */
ipcMain.handle('win:setCloseToTray', (_, v) => { closeToTray = !!v; return closeToTray; });
ipcMain.handle('win:hide', () => { if (win) win.hide(); return true; });
ipcMain.handle('win:alwaysOnTop', (_, v) => { if (win) win.setAlwaysOnTop(!!v); return !!v; });
ipcMain.handle('win:minimize', () => { if (win) win.minimize(); return true; });
ipcMain.handle('app:info', () => ({ version: app.getVersion(), electron: process.versions.electron, platform: process.platform }));

/* ---------- IPC：屏幕歌词窗口 ---------- */
ipcMain.handle('stage:open', (_, opts) => createStageWindow(opts || {}));
ipcMain.handle('stage:close', () => { if (stageWin && !stageWin.isDestroyed()) stageWin.close(); return true; });
ipcMain.handle('stage:isOpen', () => !!(stageWin && !stageWin.isDestroyed()));
ipcMain.handle('stage:update', (_, data) => {
  if (stageWin && !stageWin.isDestroyed()) stageWin.webContents.send('stage:data', data);
  return true;
});
ipcMain.handle('stage:tick', (_, data) => {
  if (stageWin && !stageWin.isDestroyed()) stageWin.webContents.send('stage:tick', data);
  return true;
});
ipcMain.handle('stage:fullscreen', (_, v) => {
  if (stageWin && !stageWin.isDestroyed()) { stageWin.setFullScreen(!!v); return stageWin.isFullScreen(); }
  return false;
});
ipcMain.handle('stage:alwaysOnTop', (_, v) => {
  if (stageWin && !stageWin.isDestroyed()) { stageWin.setAlwaysOnTop(!!v); return !!v; }
  return false;
});

/* ---------- IPC：网易云 MV / MV 缓存 ---------- */
ipcMain.handle('ne:mvSearch', async (_, { keyword, cookie, limit } = {}) => {
  return await neMvSearch(keyword, cookie, limit || 20);
});
ipcMain.handle('ne:mvDetail', async (_, { id, cookie } = {}) => {
  const mvid = parseMvId(id);
  if (!mvid) return { ok: false, error: '无法识别 MV ID，请粘贴 MV 链接或纯数字 ID' };
  const d = await neMvDetail(mvid, cookie);
  return d ? { ok: true, mv: d } : { ok: false, error: '未查到该 MV（ID 可能不存在或需要 Cookie）' };
});
// 仅解析直链（不下载），用于「仅绑定」模式
ipcMain.handle('mv:resolve', async (_, { id, cookie, quality } = {}) => {
  const got = await resolveMvUrl(String(id), cookie, quality);
  return got ? { ok: true, url: got.url, quality: got.r, size: got.size }
             : { ok: false, error: '未取得 MV 直链，可尝试降低清晰度或填入 Cookie' };
});
ipcMain.handle('mv:download', async (_, { id, name, cookie, quality } = {}) => {
  return await downloadMv(String(id), name, cookie, quality);
});

/* ---------- IPC：外链 MV（自动识别 B 站 / 视频直链 / 网易云） ---------- */
ipcMain.handle('mv:externalDetail', async (_, { input, cookie, biliCookie } = {}) => {
  const c = classifyMvInput(input);
  if (c.kind === 'unknown') return { ok: false, error: '无法识别该链接，请粘贴网易云 MV、B 站视频或视频直链（http(s)://…）' };
  if (c.kind === 'netease') {
    if (!c.id) return { ok: false, error: '无法识别网易云 MV ID' };
    const d = await neMvDetail(c.id, cookie);
    return d ? { ok: true, kind: 'netease', mv: Object.assign({ source: 'netease' }, d) }
             : { ok: false, error: '未查到该网易云 MV（ID 可能不存在或需要 Cookie）' };
  }
  if (c.kind === 'bilibili') return await biliDetail(c.input, biliCookie);
  // 直接视频文件 URL
  const u = c.url;
  let base = '';
  try { base = decodeURIComponent(new URL(u).pathname.split('/').pop() || ''); } catch (e) {}
  return { ok: true, kind: 'direct', mv: {
    id: 'direct', name: base || '外链视频', artist: '视频直链', cover: '', duration: 0,
    url: u, source: 'direct'
  } };
});
ipcMain.handle('mv:externalResolve', async (_, { input, cookie, quality, biliCookie } = {}) => {
  const c = classifyMvInput(input);
  if (c.kind === 'netease') {
    const got = await resolveMvUrl(String(c.id), cookie, quality);
    return got ? { ok: true, kind: 'netease', url: got.url, quality: got.r, size: got.size }
               : { ok: false, error: '未取得网易云 MV 直链，可尝试降低清晰度或填入 Cookie' };
  }
  if (c.kind === 'bilibili') {
    const got = await biliPlayUrl(c.input, quality, biliCookie);
    return got.ok ? { ok: true, kind: 'bilibili', url: got.url, quality: got.qualityLabel,
      size: got.size, format: got.format, name: got.mv && got.mv.name } : got;
  }
  if (c.kind === 'direct') return { ok: true, kind: 'direct', url: c.url, quality: '直链', size: 0 };
  return { ok: false, error: '无法识别该链接' };
});
ipcMain.handle('mv:externalDownload', async (_, { input, name, cookie, quality, biliCookie } = {}) => {
  const c = classifyMvInput(input);
  return await downloadExternalMv(c.kind, c.kind === 'netease' ? c.id : c.input, name, cookie, quality, biliCookie);
});
ipcMain.handle('mv:batchDownload', async (ev, { items, cookie, quality, biliCookie } = {}) => {
  const results = [];
  for (let i = 0; i < (items || []).length; i++) {
    const it = items[i];
    try {
      const kind = it.kind || 'netease';
      const input = it.input || it.id;
      const r = await downloadExternalMv(kind, kind === 'netease' ? String(input) : input,
        it.name, cookie, it.quality || quality, biliCookie);
      results.push(Object.assign({ trackId: it.trackId, mvId: it.id }, r));
    } catch (e) { results.push({ trackId: it.trackId, mvId: it.id, ok: false, error: e.message }); }
    ev.sender.send('mv:progress', { done: i + 1, total: items.length, name: it.name });
  }
  return results;
});
ipcMain.handle('mv:info', async (_, p) => {
  try { const s = await fsp.stat(resolveAbs(p)); return { ok: true, size: s.size }; }
  catch (e) { return { ok: false, error: e.message }; }
});

/* ---------- IPC：MV 投屏窗口 ---------- */
ipcMain.handle('mvStage:open', (_, opts) => createMvWindow(opts || {}));
ipcMain.handle('mvStage:close', () => { if (mvWin && !mvWin.isDestroyed()) mvWin.close(); return true; });
ipcMain.handle('mvStage:isOpen', () => !!(mvWin && !mvWin.isDestroyed()));
ipcMain.handle('mvStage:update', (_, data) => {
  if (mvWin && !mvWin.isDestroyed()) mvWin.webContents.send('mvStage:data', data);
  return true;
});
ipcMain.handle('mvStage:tick', (_, data) => {
  if (mvWin && !mvWin.isDestroyed()) mvWin.webContents.send('mvStage:tick', data);
  return true;
});
ipcMain.handle('mvStage:fullscreen', (_, v) => {
  if (mvWin && !mvWin.isDestroyed()) { mvWin.setFullScreen(!!v); return mvWin.isFullScreen(); }
  return false;
});
ipcMain.handle('mvStage:alwaysOnTop', (_, v) => {
  if (mvWin && !mvWin.isDestroyed()) { mvWin.setAlwaysOnTop(!!v); return !!v; }
  return false;
});
// 投屏窗口点「切换音源」→ 转发给主窗口统一处理（主音频在主窗口）
ipcMain.on('mvStage:toggleAudioSource', () => {
  if (win && win.webContents) win.webContents.send('mv:toggleAudioSource');
});
