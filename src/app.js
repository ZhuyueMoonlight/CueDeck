/* ================= CueDeck 核心逻辑 ================= */
'use strict';
const A = window.api;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- 时间工具 ---------- */
const pad = n => String(n).padStart(2, '0');
function toSec(t) {
  const m = String(t || '').trim().match(/^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/);
  return m ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3] || 0) : 0;
}
function secToStr(s, withHour = true) {
  s = Math.max(0, Math.round(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
  return withHour ? `${pad(h)}:${pad(m)}:${pad(ss)}` : (h ? `${h}:${pad(m)}:${pad(ss)}` : `${pad(m)}:${pad(ss)}`);
}
function mmss(s) { return secToStr(s, false); }
function nowSec() { const d = new Date(); return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds(); }
function todayKey() { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }
function nowFull() { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; }
const isRelative = t => String(t || '').trim().startsWith('+');
function absSecOfEvent(t) {
  return isRelative(t) ? toSec(state.showStartTime) + toSec(String(t).slice(1)) : toSec(t);
}

/* ---------- 动作定义 ---------- */
const ACTIONS = {
  play:       { label: '播放 / 继续', needs: 'none',   hint: '继续播放当前曲目' },
  playTrack:  { label: '播放指定歌曲', needs: 'track', hint: '从曲库选择一首歌立即播放' },
  setCue:     { label: '跳转并播放 Cue', needs: 'cue', hint: '跳到时间表的某一条并执行' },
  next:       { label: '下一首 Cue',   needs: 'none',   hint: '' },
  prev:       { label: '上一首 Cue',   needs: 'none',   hint: '' },
  toggle:     { label: '播放 / 暂停切换', needs: 'none', hint: '' },
  pause:      { label: '暂停音乐',     needs: 'none',   hint: '' },
  stop:       { label: '停止音乐',     needs: 'none',   hint: '' },
  fadeStop:   { label: '淡出并停止',   needs: 'none',   hint: '' },
  interlude:  { label: '切入默认间奏', needs: 'none',   hint: '循环播放间奏库中标记为「默认」的那首 BGM' },
  interludeStop: { label: '结束间奏并恢复', needs: 'none', hint: '停止 BGM，恢复主音乐' },
  volume:     { label: '设置主音量',   needs: 'number', hint: '0 - 100' },
  open:       { label: '打开文件/快捷方式', needs: 'file', hint: '支持 .lnk 快捷方式、exe、视频、文档等' },
  command:    { label: '运行命令',     needs: 'text',   hint: '例如 notepad.exe 或 python script.py' },
  url:        { label: '打开网址',     needs: 'text',   hint: '' },
  notify:     { label: '显示提示',     needs: 'text',   hint: '' },
  stageOpen:  { label: '打开屏幕歌词窗口', needs: 'none', hint: '弹出/显示投屏歌词窗口' },
  stageClose: { label: '关闭屏幕歌词窗口', needs: 'none', hint: '' }
};

/* ---------- 歌词投屏展示样式 ---------- */
const STAGE_STYLES = [
  { id: 'classic', name: '经典 · 左封面右滚动', desc: '左侧封面与曲目信息，右侧逐行滚动高亮（默认）' },
  { id: 'focus',   name: '聚焦 · 居中大字',     desc: '全屏居中大字，当前行发光放大，其余行淡出' },
  { id: 'karaoke', name: '卡拉OK · 底部双行',   desc: '底部字幕式三行，当前行高亮，适合舞台大屏' },
  { id: 'cinema',  name: '影院 · 宽幅字幕条',   desc: '底部半透明黑底字幕条，适合叠加在视频画面上' },
  { id: 'minimal', name: '极简 · 纯文字',       desc: '无封面无背景，纯文字居中，适合干净背景' }
];
const STAGE_ACCENTS = [
  { id: 'amber', name: '琥珀橙', color: '#ffb03a' },
  { id: 'cyan',  name: '青蓝',   color: '#4dd0e1' },
  { id: 'rose',  name: '玫红',   color: '#ff6b9d' },
  { id: 'mint',  name: '薄荷绿', color: '#38d9a9' },
  { id: 'white', name: '纯白',   color: '#f2f6fc' }
];
const stageAccentColor = () => (STAGE_ACCENTS.find(a => a.id === state.settings.stageAccent) || STAGE_ACCENTS[0]).color;
const stageStyleId = () => (STAGE_STYLES.some(s => s.id === state.settings.stageStyle) ? state.settings.stageStyle : 'classic');
function applyStageStyleUI() {
  const st = stageStyleId(), acc = stageAccentColor();
  const el = $('#setStageStyle'); if (el) el.value = st;
  const ea = $('#setStageAccent'); if (ea) ea.value = state.settings.stageAccent || 'amber';
  const hint = $('#stageStyleHint');
  if (hint) hint.textContent = (STAGE_STYLES.find(x => x.id === st) || STAGE_STYLES[0]).desc;
  const pv = $('.stage-preview');
  if (pv) { pv.className = 'card stage-preview sp-style-' + st; pv.style.setProperty('--accent', acc); }
}
function setStageStyle(v) {
  state.settings.stageStyle = STAGE_STYLES.some(s => s.id === v) ? v : 'classic';
  save(); applyStageStyleUI(); pushStage();
  toast('歌词样式：' + STAGE_STYLES.find(s => s.id === state.settings.stageStyle).name, 'ok');
}
function setStageAccent(v) {
  state.settings.stageAccent = STAGE_ACCENTS.some(a => a.id === v) ? v : 'amber';
  save(); applyStageStyleUI(); pushStage();
}

/* ---------- 默认数据 ---------- */
const DEFAULT_SETTINGS = {
  interludePath: '', interludeSec: 60, interludeVol: 45, mainVol: 80,
  fade: 2, autoNext: false, timelineMode: false, autoInterlude: true,
  interludeMainBehavior: 'pause', interludeEndAction: 'next',
  interludeLoopStart: 0, interludeLoopEnd: 0,
  importQuality: 'default', unplayableAction: 'notify',
  cookie: '', quality: 'standard',
  theme: 'dark', closeToTray: true, alwaysOnTop: false,
  downloadCover: true, showCover: true,
  lyricEnabled: true, lyricSize: 42, lyricOffset: 0, lyricTrans: true,
  autoLyric: true, stageShowCover: true, stageFullscreen: false, stageOnTop: false,
  stageStyle: 'classic', stageAccent: 'amber',
  showMv: true, mvMute: true, mvAudioSource: 'music', mvLoop: true, mvQuality: '720', mvWindowAuto: false,
  mvCloseOnCue: false, mvStageFullscreen: false, mvStageOnTop: false
};
function blankState() {
  return {
    version: 1, projectName: '未命名节目', showStartTime: '19:00:00',
    library: [], cues: [], events: [], hotkeys: [], logs: [], interludes: [],
    settings: Object.assign({}, DEFAULT_SETTINGS),
    eventsMaster: true, currentCueId: null
  };
}
let state = blankState();
let saveTimer = null, lastCheckSec = -1, intStopTimer = null, fadeTimer = null;
let cueAdvanceTimer = null, cueAdvanceFor = null;              // Cue「延续时间」到点自动切下一条
let cueAdvanceAt = 0, cueAdvanceRemaining = 0;                // 暂停期间冻结 Cue 延续计时
let cueAdvanceFrozen = false;                                 // 播放时钟是否冻结（暂停/淡出/间奏暂停期间不推进节目）
let intStopAt = 0, intStopRemaining = 0;                      // 暂停期间冻结间奏结束计时
let intPausedByUser = false;                                 // 间奏是否被「暂停键」暂停
let intActive = false, intMainWasPlaying = false;   // 间奏是否进行中 / 切入前主音乐是否在播
let intCurrent = null;                               // 当前正在播放的间奏库条目（含裁切区间）
let livePhase = { kind: 'idle', label: '', detail: '' };   // 现场控制台当前展示的状态：曲目 / 间奏 / 事件
let livePhaseUntil = 0;                              // 临时事件提示的过期时间（0=常驻直到下次状态变化）
let APP_ROOT = '';   // 应用根目录，相对路径一律相对它解析（便携版关键）
let lyricLines = [], lyricIndex = -1, lyricTrackId = null;   // 当前曲目的歌词状态
let libSelected = new Set(), cueSelected = new Set();        // 曲库 / 时间表多选
let unplayableStreak = 0, lastUnplayableAt = 0;              // 无法播放时自动切歌的防抖
let mvCueOverride = null;                                    // 时间表 Cue 对本场 MV 展示的覆盖：null=跟随 / true=展示 / false=隐藏
let mvWindowOpen = false;
let mvWindowCheckAt = 0;                                     // 定时核对投屏窗口真实状态，防止归属判断用旧值
let mvSuppressAutoOpenUntil = 0;                             // 切歌自动关窗后的一段时间内抑制「自动开窗口」，避免两个选项互相抖动
let stoppedTrackId = null;                                   // 「停止」前的曲目，供点 ▶ 重新开始时恢复界面与 MV

/* ---------- 音质 / 会员 ---------- */
const QUALITIES = { standard: '标准', higher: '较高', exhigh: '极高', lossless: '无损' };
const qualityName = q => QUALITIES[q] || q || '标准';
function isVip(t) { return !!t && t.source === 'netease' && (Number(t.fee) === 1 || Number(t.fee) === 4); }
function hasAccount() { return !!String(state.settings.cookie || '').trim(); }
function effectiveQuality(t) { return (t && t.quality) || state.settings.quality || 'standard'; }
function importLevel() { const q = state.settings.importQuality; return q && q !== 'default' ? q : state.settings.quality; }
function qualityTag(t) {
  if (!t.path) return '<span class="tag gray">—</span>';
  if (t.bitrate) return `<span class="tag quality">${t.bitrate}K</span>`;
  if (t.quality) return `<span class="tag quality">${esc(qualityName(t.quality))}</span>`;
  return '<span class="tag gray">—</span>';
}
function vipTag(t) { return isVip(t) ? '<span class="tag vip" title="网易云会员专属">VIP</span>' : ''; }

function save(now = false) {
  clearTimeout(saveTimer);
  if (now) return A.save(JSON.parse(JSON.stringify(state)));
  saveTimer = setTimeout(() => A.save(JSON.parse(JSON.stringify(state))), 350);
}
function addLog(type, msg) {
  state.logs.unshift({ t: nowFull(), type, msg });
  if (state.logs.length > 300) state.logs.length = 300;
  if ($('#view-log').classList.contains('active')) renderLog();
  $('#navBadgeLog').textContent = state.logs.length;
  save();
}
function toast(msg, kind = '') {
  const d = document.createElement('div');
  d.className = 'toast ' + kind;
  d.textContent = msg;
  $('#toastWrap').appendChild(d);
  setTimeout(() => { d.style.opacity = '0'; d.style.transform = 'translateX(18px)'; setTimeout(() => d.remove(), 250); }, 3200);
}
function status(msg) { $('#statusMsg').textContent = msg; }

/* ---------- 现场控制台状态显示 ---------- */
// kind: track | interlude | event | idle。间奏/事件期间「现在播放」卡片显示对应状态而不是空白或残留曲目
function setLivePhase(kind, label = '', detail = '', holdMs = 0) {
  if (kind === 'event' && intActive && livePhase.kind === 'interlude') return;   // 间奏不被临时事件提示覆盖
  livePhase = { kind, label, detail };
  livePhaseUntil = holdMs ? Date.now() + holdMs : 0;
  renderLiveBits();
  pushStage();
}
function renderNowCard() {
  const card = $('#nowCard'), ph = livePhase;
  if (card) {
    card.classList.toggle('phase-interlude', ph.kind === 'interlude');
    card.classList.toggle('phase-event', ph.kind === 'event');
  }
  const labelEl = $('#nowLabel');
  if (ph.kind === 'interlude') {
    if (labelEl) labelEl.textContent = '现场状态 / INTERLUDE';
    $('#nowTitle').textContent = '🎙 ' + (ph.label || '间奏 BGM');
    $('#nowSub').textContent = `${ph.detail || '整首循环'} · 主持人讲话 BGM ${intPausedByUser ? '已暂停' : '循环播放中'}`;
    $('#nowLyric').hidden = true;
    updateNowCover(null);
    return;
  }
  if (ph.kind === 'event') {
    if (labelEl) labelEl.textContent = '现场状态 / EVENT';
    $('#nowTitle').textContent = '⚡ ' + (ph.label || '正在执行事件');
    $('#nowSub').textContent = ph.detail || '事件已触发';
    $('#nowLyric').hidden = true;
    updateNowCover(null);
    return;
  }
  if (labelEl) labelEl.textContent = '正在播放 / NOW PLAYING';
  const t = currentTrack();
  if (!mainAudio.src || !t) {
    $('#nowTitle').textContent = '未播放任何曲目';
    $('#nowSub').textContent = '从曲库添加歌曲，或从时间表选择一条 Cue 开始';
    $('#timeCur').textContent = '00:00'; $('#timeDur').textContent = '00:00';
    $('#progressFill').style.width = '0%';
    updateNowCover(null);
  } else {
    $('#nowTitle').textContent = t.name;
    $('#nowSub').textContent = (t.artist || '未知歌手') + (t.album ? ' · ' + t.album : '') + ' · ' + (t.source === 'netease' ? '网易云' : '本地文件');
    updateNowCover(t);
    renderLyricUI();
  }
}

/* ================= 播放引擎 ================= */
const mainAudio = $('#mainAudio');
const intAudio = $('#intAudio');
let currentTrackId = null;

function resolvePath(p) {
  p = String(p || '').replace(/\\/g, '/');
  if (/^[A-Za-z]:\//.test(p) || p.startsWith('//') || p.startsWith('file:')) return p;
  const root = APP_ROOT.replace(/\\/g, '/').replace(/\/$/, '');
  return root ? root + '/' + p : p;
}
function savePath(p) {
  p = String(p || '').replace(/\\/g, '/');
  const root = APP_ROOT.replace(/\\/g, '/').replace(/\/$/, '');
  if (root && p.toLowerCase().startsWith(root.toLowerCase() + '/')) return p.slice(root.length + 1);
  return p;   // 不在应用目录内，保留绝对路径（用户自行保证目标设备路径一致）
}
function fileUrl(p) { return encodeURI('file:///' + resolvePath(p)); }

/* ================= 封面与歌词 ================= */
function currentTrack() { return state.library.find(t => t.id === currentTrackId) || null; }
// 优先用本地缓存封面，其次网易云远程 URL
function coverSrc(t) {
  if (!t || !state.settings.showCover && !state.settings.stageShowCover) return '';
  if (t.coverPath) return fileUrl(t.coverPath);
  if (t.cover) return String(t.cover).replace(/^http:\/\//, 'https://');
  return '';
}
function coverUrlAttr(src) { return String(src || '').replace(/"/g, '%22'); }
const META_LINE = /^(作词|作曲|编曲|制作人|和声|和声编写|混音|录音|吉他|贝斯|鼓|弦乐|监制|出品|发行|统筹|OP|SP|Lyricist|Composer|Arranger|Producer|Mixing|Mastering)\s*[:：]/i;
// 解析 LRC（含多时间戳、翻译歌词）；返回按时间排序的 [{time,text,sub}]
function parseLrc(text, transText) {
  const re = /\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
  const collect = (src, filterMeta) => {
    const map = new Map();
    for (const raw of String(src || '').split(/\r?\n/)) {
      re.lastIndex = 0;
      const tags = [];
      let m;
      while ((m = re.exec(raw))) {
        const frac = String(m[3] || '0').padEnd(3, '0').slice(0, 3);
        tags.push(+m[1] * 60 + (+m[2]) + (+frac) / 1000);
      }
      const content = raw.replace(re, '').trim();
      if (!tags.length || !content) continue;
      if (filterMeta && META_LINE.test(content)) continue;
      tags.forEach(tm => { const a = map.get(tm) || []; a.push(content); map.set(tm, a); });
    }
    return map;
  };
  const main = collect(text, true), trans = collect(transText, false);
  const out = [];
  [...main.keys()].sort((a, b) => a - b).forEach(tm => {
    const tr = trans.get(tm) || [];
    out.push({ time: tm, text: main.get(tm).join(' / '), sub: tr.join(' / ') });
  });
  return out;
}
function lyricIndexAt(t) {
  if (!lyricLines.length) return -1;
  let lo = 0, hi = lyricLines.length - 1, ans = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (lyricLines[mid].time <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
  return ans;
}
// 读歌词：已缓存 → 音频同目录同名 .lrc → 网易云在线获取
async function loadLyricFor(t, opts = {}) {
  lyricTrackId = t ? t.id : null;
  lyricLines = []; lyricIndex = -1;
  if (!t || !state.settings.lyricEnabled) { renderLyricUI(); pushStage(); return; }
  let data = null;
  if (!opts.online) {
    if (t.lyricPath) data = await A.readLyric(t.lyricPath);
    if (!data && t.path) {
      const found = await A.findLyric(t.path);
      if (found) { t.lyricPath = found; save(); data = await A.readLyric(found); }
    }
  }
  if (!data && t.source === 'netease' && state.settings.autoLyric) {
    const r = await A.neLyric({ id: t.neId || t.id, cookie: state.settings.cookie });
    if (r.ok) { t.lyricPath = r.path; save(); data = { lrc: r.lrc, tlyric: r.tlyric }; }
    else if (opts.online) toast(r.error || '获取歌词失败', 'err');
  }
  if (data) lyricLines = parseLrc(data.lrc, data.tlyric);
  lyricIndex = lyricIndexAt((mainAudio.currentTime || 0) + (+state.settings.lyricOffset || 0));
  renderLyricUI(); pushStage();
  if (opts.online) toast(lyricLines.length ? `已获取 ${lyricLines.length} 行歌词` : '该曲暂无可用歌词', lyricLines.length ? 'ok' : 'info');
}
function updateNowCover(t) {
  const src = state.settings.showCover ? coverSrc(t) : '';
  const set = (img, withBg) => {
    if (!img) return;
    img.onerror = () => { img.classList.remove('show'); if (withBg) $('#spBg').style.backgroundImage = 'none'; };
    if (src) { img.src = src; img.classList.add('show'); }
    else { img.removeAttribute('src'); img.classList.remove('show'); }
  };
  set($('#nowCoverImg'), false); set($('#spCover'), true);
  $('#spBg').style.backgroundImage = (src && state.settings.stageShowCover) ? `url("${coverUrlAttr(src)}")` : 'none';
  $('#spTitle').textContent = t ? t.name : '未播放任何曲目';
  $('#spArtist').textContent = t ? (t.artist || '未知歌手') + (t.album ? ' · ' + t.album : '') : '—';
}
// 主界面上的歌词小预览 + 屏幕歌词页的三行预览
function renderLyricUI() {
  const l = lyricLines[lyricIndex];
  const nl = $('#nowLyric');
  if (l && state.settings.lyricEnabled) {
    nl.hidden = false;
    nl.innerHTML = `${esc(l.text)}${state.settings.lyricTrans && l.sub ? `<span class="nl-sub">${esc(l.sub)}</span>` : ''}`;
  } else { nl.hidden = true; nl.innerHTML = ''; }
  const box = $('#spLyric');
  if (!lyricLines.length) {
    box.innerHTML = `<div class="sp-line dim">${state.settings.lyricEnabled ? '暂无歌词 — 播放网易云曲目自动获取，或为本地曲目放置同名 .lrc' : '屏幕歌词已关闭'}</div>`;
  } else {
    const at = (i) => {
      const x = lyricLines[i];
      if (!x) return '';
      const sub = state.settings.lyricTrans && x.sub ? `<span class="tr">${esc(x.sub)}</span>` : '';
      return `<div class="sp-line ${i === lyricIndex ? 'active' : 'dim'}">${esc(x.text)}${i === lyricIndex ? sub : ''}</div>`;
    };
    box.innerHTML = at(lyricIndex - 1) + at(lyricIndex) + at(lyricIndex + 1) || '<div class="sp-line dim">♪</div>';
  }
  $('#spLyricInfo').textContent = lyricLines.length ? `歌词 ${lyricLines.length} 行 · 第 ${Math.max(0, lyricIndex + 1)} 行` : '歌词未加载';
  $('#spTime').textContent = `${mmss(mainAudio.currentTime || 0)} / ${mainAudio.duration && isFinite(mainAudio.duration) ? mmss(mainAudio.duration) : '00:00'}`;
}
// 推送整份歌词数据到投屏窗口（切歌 / 设置变化时调用）
function pushStage() {
  if (!state.settings.lyricEnabled) return;
  const t = currentTrack(), ph = livePhase;
  const special = ph.kind === 'interlude' || ph.kind === 'event';
  A.stageUpdate({
    title: special ? (ph.kind === 'interlude' ? '🎙 ' + (ph.label || '间奏 BGM') : '⚡ ' + (ph.label || '事件执行中')) : (t ? t.name : '未播放任何曲目'),
    artist: special ? (ph.detail || (ph.kind === 'interlude' ? '主持人讲话 BGM · 循环' : '事件已触发'))
      : (t ? (t.artist || '') + (t.album ? ' · ' + t.album : '') : '—'),
    cover: special ? '' : (state.settings.stageShowCover ? coverSrc(t) : ''),
    lines: special ? [] : lyricLines.map(l => ({ time: l.time, text: l.text, sub: l.sub || '' })),
    index: special ? -1 : lyricIndex,
    fontSize: +state.settings.lyricSize || 42,
    showCover: !!state.settings.stageShowCover,
    showTranslation: !!state.settings.lyricTrans,
    style: stageStyleId(), accent: stageAccentColor(),
    duration: (mainAudio.duration && isFinite(mainAudio.duration)) ? mainAudio.duration : 0,
    currentTime: mainAudio.currentTime || 0
  });
}
/* ---------- 会员提示 / 无法播放容错 ---------- */
function goSettings(focusId) {
  const b = $$('.nav-item').find(x => x.dataset.view === 'settings');
  if (b) b.click();
  if (focusId) setTimeout(() => { const e = $('#' + focusId); if (e) { e.focus(); e.select && e.select(); } }, 150);
}
function vipModal(t) {
  if (!t) return;
  modal('需要网易云会员',
    `<div class="modal-desc">曲目「<b>${esc(t.name)}</b>」是网易云会员专属内容，当前<b>未登录网易云账号</b>，无法缓存或播放。</div>
     <div class="note-box slim">两种解决方式：<br>① 到「设置 → 网易云接入」填入 Cookie（形如 MUSIC_U=…），会员歌曲即可正常缓存；<br>② 或点「绑定本地文件」，用你已有的音频文件替代，之后不再依赖账号。</div>`,
    [{ text: '取消', fn: closeModal },
     { text: '绑定本地文件', fn: () => { closeModal(); bindFile(t.id); } },
     { text: '打开设置', cls: 'primary', fn: () => { closeModal(); goSettings('setCookie'); } }]);
}
async function handleUnplayable(t, reason, opts = {}) {
  const name = t ? t.name : '当前曲目';
  addLog('warn', `无法播放：${name} — ${reason}`);
  const act = state.settings.unplayableAction || 'notify';
  if (opts.vip) { if (!opts.quiet) vipModal(t); }
  else if (act !== 'silent' && !opts.quiet) toast(`${name}：${reason}`, 'err');
  if (act === 'autoNext') {
    if (Date.now() - lastUnplayableAt < 1500 || unplayableStreak >= 5) return;
    lastUnplayableAt = Date.now(); unplayableStreak++;
    setTimeout(() => nextCue(), 350);
  } else if (act === 'interlude') {
    if (Date.now() - lastUnplayableAt < 1500) return;
    lastUnplayableAt = Date.now();
    setTimeout(() => startInterlude(), 350);
  }
}

// 下载/缓存返回封面与歌词路径时写回曲库条目
function applyExtras(t, r) {
  let changed = false;
  if (r && r.cover) { t.coverPath = r.cover; changed = true; }
  if (r && r.lyric) { t.lyricPath = r.lyric; changed = true; }
  if (r && r.quality) { t.quality = r.quality; changed = true; }
  if (r && r.bitrate) { t.bitrate = r.bitrate; changed = true; }
  if (r && r.size) { t.size = r.size; changed = true; }
  return changed;
}
function dlOpts(t) {
  return { id: t.neId || t.id, name: t.name, cookie: state.settings.cookie, level: effectiveQuality(t),
    fee: t.fee || 0, withCover: !!state.settings.downloadCover, withLyric: !!state.settings.autoLyric,
    coverUrl: t.cover || '' };
}
/* 音源：'music'=原音乐出声（视频静音） / 'video'=MV 视频出声（主音频静音但继续播放以驱动进度同步）
   曲目可用 mvAudioMode 单独指定 'music' / 'video'；'default' 或未设置则跟随全局。 */
function globalMvAudioSource() { return state.settings.mvAudioSource === 'video' ? 'video' : 'music'; }
function mvAudioSource(t = currentTrack()) {
  const m = t && t.mvAudioMode;
  return (m === 'video' || m === 'music') ? m : globalMvAudioSource();
}
function mvAudioModeOf(t) { return (t && (t.mvAudioMode === 'video' || t.mvAudioMode === 'music')) ? t.mvAudioMode : 'default'; }
function videoHasSound() { return mvAudioSource() === 'video' && !!mvCurrentSrc && mvShowAllowed(); }
// 「视频出声」时全局只允许一个视频元素发声：投屏窗口打开则由投屏窗口出声，否则由控制台预览出声。
// 两个 video 同时播放同一 MV（各自校正进度、各自 loop）会造成明显的多重声音重叠。
function mvVideoSoundOwner() {
  if (!videoHasSound()) return 'none';
  return mvWindowOpen ? 'stage' : 'console';
}
function mainAudioTargetVolume() { return videoHasSound() ? 0 : state.settings.mainVol / 100; }
function applyVolume(v) {
  state.settings.mainVol = Math.max(0, Math.min(100, +v || 0));
  mainAudio.volume = mainAudioTargetVolume();
  $('#volMain').value = state.settings.mainVol; $('#volMainVal').textContent = state.settings.mainVol;
  $('#setMainVol').value = state.settings.mainVol; $('#setMainVolVal').textContent = state.settings.mainVol;
  save();
}
function applyIntVolume(v) {
  state.settings.interludeVol = Math.max(0, Math.min(100, +v || 0));
  intAudio.volume = state.settings.interludeVol / 100;
  $('#volInt').value = state.settings.interludeVol; $('#volIntVal').textContent = state.settings.interludeVol;
  $('#setInterludeVol').value = state.settings.interludeVol; $('#setInterludeVolVal').textContent = state.settings.interludeVol;
  save();
}
function clearFade() { if (fadeTimer) { clearInterval(fadeTimer); fadeTimer = null; } }
function fadeTo(target, seconds, cb) {
  clearFade();
  const start = mainAudio.volume, end = Math.max(0, Math.min(1, target));
  const n = Math.max(1, Math.round((seconds || 0) * 10));
  if (n <= 1 || !seconds) { mainAudio.volume = end; fadeTimer = null; cb && cb(); return; }
  let i = 0;
  fadeTimer = setInterval(() => {
    i++;
    mainAudio.volume = start + (end - start) * (i / n);
    if (i >= n) { clearInterval(fadeTimer); fadeTimer = null; cb && cb(); }
  }, 100);
}

async function ensurePlayable(track) {
  if (track.path && await A.exists(track.path)) return true;
  if (track.source === 'netease') {
    // 未登录账号时，会员曲目直接给出明确指引，不做注定失败的请求
    if (isVip(track) && !hasAccount() && !track.path) {
      await handleUnplayable(track, '会员专属曲目，尚未登录网易云账号', { vip: true });
      return false;
    }
    toast('正在缓存：' + track.name, 'info');
    const r = await A.neDownload(dlOpts(track));
    if (r.ok) {
      track.path = r.path; applyExtras(track, r); save(true);
      addLog('ok', `缓存成功：${track.name} (${(r.size / 1048576).toFixed(1)} MB${r.bitrate ? ' · ' + r.bitrate + 'K' : ''})`);
      return true;
    }
    await handleUnplayable(track, r.error || '无法获取播放地址，请绑定本地文件', { vip: r.reason === 'vip' });
    return false;
  }
  await handleUnplayable(track, '文件不存在，请重新绑定本地文件');
  return false;
}

async function playTrackById(id, fromCue = false) {
  const t = state.library.find(x => x.id === id);
  if (!t) { toast('曲库中找不到该曲目', 'err'); return; }
  if (!await ensurePlayable(t)) return;
  clearFade();
  mainAudio.src = fileUrl(t.path);
  mainAudio.volume = 0;
  try { await mainAudio.play(); } catch (e) { await handleUnplayable(t, '播放失败：' + e.message); return; }
  unplayableStreak = 0;
  currentTrackId = t.id;
  stoppedTrackId = null;
  fadeTo(mainAudioTargetVolume(), state.settings.fade);
  setLivePhase('track');
  $('#statusAudio').textContent = t.name;
  $('#statusMsg').textContent = '正在播放';
  addLog('play', `播放 ${t.name} — ${t.artist}`);
  updateNowCover(t);
  loadLyricFor(t);
  if (!t.duration && isFinite(mainAudio.duration) && mainAudio.duration > 0) {
    t.duration = Math.round(mainAudio.duration); save(); renderLibrary(); renderCues();
  }
  if (!fromCue) { clearCueAdvance(); state.currentCueId = null; mvCueOverride = null; autoCloseMvOnCue('直接播放曲目'); }
  setRunState('playing');
  applyMv(true);
  renderLiveBits(); renderCues();
}

function pauseMusic() {
  if (intActive) { if (!intAudio.paused) toggleInterludePause(); return; }
  // 无论主音频是否正在播，暂停动作都冻结节目推进时钟（事件 Cue 计时期间可能没有音频）
  pauseCueAdvance();
  if (!mainAudio.paused) {
    if (livePhase.kind !== 'interlude') setLivePhase('track');
    mainAudio.pause();
    setRunState('standby'); $('#statusMsg').textContent = '已暂停';
    addLog('info', '暂停音乐'); syncMvPlayback(); pushMvStage();
  }
}
// 从「暂停 / 停止 / 播放结束」恢复播放：一并恢复曲目界面、封面歌词与 MV 画面
function resumePlayback() {
  if (intActive) { if (intAudio.paused) toggleInterludePause(); return; }
  if (!mainAudio.src) { nextCue(); return; }
  clearFade();
  // 只有音频真正开始播放才解冻节目时钟，避免 play() 被拦截时计时器空转
  mainAudio.play().then(() => {
    if (!currentTrackId && stoppedTrackId) {
      const t = state.library.find(x => x.id === stoppedTrackId);
      currentTrackId = stoppedTrackId;
      stoppedTrackId = null;
      if (t) { $('#statusAudio').textContent = t.name; updateNowCover(t); loadLyricFor(t); }
    }
    fadeTo(mainAudioTargetVolume(), Math.min(0.6, state.settings.fade || 0.5));
    resumeCueAdvance();
    setRunState('playing'); $('#statusMsg').textContent = '正在播放';
    if (livePhase.kind !== 'interlude') setLivePhase('track');
    addLog('info', '继续播放');
    applyMv(true);          // 关键：停止时清空过 MV 源，这里重新载入画面
    renderLiveBits(); syncMvPlayback(); pushMvStage();
  }).catch(() => {
    setRunState('standby'); $('#statusMsg').textContent = '播放被阻止，未恢复';
  });
}
function toggleMusic() {
  // 间奏期间「播放/暂停」只作用于间奏本身，绝不恢复主音乐，否则会出现间奏与原音乐同时出声
  if (intActive) { toggleInterludePause(); return; }
  if (mainAudio.paused) resumePlayback();
  else pauseMusic();
}
function toggleInterludePause() {
  if (intAudio.paused) {
    intAudio.play().catch(() => {});
    // duck 模式：暂停时一并停过主音乐，恢复间奏时按原音量继续低音量播放
    if (state.settings.interludeMainBehavior === 'duck' && intMainWasPlaying && mainAudio.paused)
      mainAudio.play().then(() => fadeTo(0.12, 0.3)).catch(() => {});
    intPausedByUser = false;
    thawInterludeTimers();
    setRunState('interlude'); $('#statusMsg').textContent = '间奏播放中';
    setLivePhase('interlude', intCurrent ? intCurrent.name : '间奏 BGM', intTrimLabel(intCurrent));
    addLog('info', '继续播放间奏');
  } else {
    intAudio.pause();
    if (!mainAudio.paused) mainAudio.pause();       // duck 模式也确保主音乐不出声
    intPausedByUser = true;
    freezeInterludeTimers();
    setRunState('standby'); $('#statusMsg').textContent = '间奏已暂停';
    setLivePhase('interlude', (intCurrent ? intCurrent.name : '间奏 BGM') + '（已暂停）', intTrimLabel(intCurrent));
    addLog('info', '暂停间奏（主音乐保持静音，计时同步冻结）');
  }
  syncMvPlayback(); pushMvStage(); renderLiveBits();
}
function stopMusic(fade = false) {
  // 停止意图一旦产生就冻结节目推进，避免淡出期间「延续时间」到点又自动切歌
  pauseCueAdvance();
  const done = () => {
    if (currentTrackId) stoppedTrackId = currentTrackId;
    mainAudio.pause(); mainAudio.currentTime = 0; currentTrackId = null;
    // 停止就是停止：清掉 Cue 延续定时器，避免过一会儿自动切播下一首
    clearCueAdvance();
    if (intActive) stopInterlude(false);
    setRunState('standby'); $('#statusMsg').textContent = '已停止'; addLog('info', '停止音乐');
    setLivePhase('idle');
    updateNowCover(null); loadLyricFor(null); mvCueOverride = null; applyMv(true); renderLiveBits();
  };
  if (fade && state.settings.fade > 0) { fadeTo(0, state.settings.fade, done); addLog('info', '淡出停止'); }
  else { clearFade(); done(); }
}
function setRunState(s) {
  const el = $('#runState');
  el.className = 'run-state ' + (s === 'playing' ? 'playing' : s === 'interlude' ? 'interlude' : '');
  el.querySelector('span').textContent = s === 'playing' ? '播放中' : s === 'interlude' ? '间奏中' : '待机';
}

/* ---------- 间奏 ---------- */
// 语义：间奏期间 BGM 恒定循环（短音频也能填满设定时长），由「间奏结束后」决定何时收尾。
//  interludeEndAction: loop   = 一直循环，不自动结束（忽略时长，靠手动切歌结束）
//                      next   = 到点自动切下一条 Cue（节目继续走，默认）
//                      resume = 到点恢复主音乐继续播放
//                      idle   = 到点仅停止间奏，保持待机
/* ---------- 间奏库：多首 + 各自裁切区间 + 标记默认 ---------- */
function interludeById(id) { return state.interludes.find(x => x.id === id) || null; }
function defaultInterlude() { return state.interludes.find(x => x.default) || state.interludes[0] || null; }
function intTrim(item = intCurrent) {
  const a = Math.max(0, Number(item && item.trimStart) || 0);
  const b = Math.max(0, Number(item && item.trimEnd) || 0);
  return { a, b: b > a ? b : 0 };
}
function intTrimLabel(item) {
  const { a, b } = intTrim(item);
  return b ? `裁切 ${a}s–${b}s` : (a ? `从 ${a}s 开始循环` : '整首循环');
}
// 旧工程用 settings.interludePath / interludeLoopStart / interludeLoopEnd 表示单个默认间奏，迁移成间奏库条目
function ensureInterludes() {
  if (!Array.isArray(state.interludes)) state.interludes = [];
  const legacy = state.settings.interludePath;
  if (legacy && !state.interludes.some(x => x.path === legacy)) {
    state.interludes.push({ id: uid(), name: String(legacy).split(/[\\/]/).pop(), path: legacy,
      trimStart: Math.max(0, Number(state.settings.interludeLoopStart) || 0),
      trimEnd: Math.max(0, Number(state.settings.interludeLoopEnd) || 0), default: true });
  }
  let seen = false;
  state.interludes.forEach(x => { if (x.default && !seen) seen = true; else x.default = false; });
  if (!seen && state.interludes.length) state.interludes[0].default = true;
  const d = defaultInterlude();
  state.settings.interludePath = d ? d.path : '';    // 兼容旧字段
}
function addInterludeItems(items) {
  const first = !state.interludes.length;
  items.forEach(x => state.interludes.push(Object.assign({ id: uid(), name: '', path: '', trimStart: 0, trimEnd: 0, default: false }, x)));
  ensureInterludes();
  if (first) { const d = defaultInterlude(); if (d) state.settings.interludePath = d.path; }
  save(); renderInterludeLibrary(); renderStats();
  toast(`已添加 ${items.length} 首间奏`, 'ok');
}
function addInterludesFromLibrary() {
  if (!state.library.length) { toast('曲库为空，请先导入音乐', 'err'); return; }
  modal('从曲库添加间奏（可多选）',
    `<div class="modal-desc">勾选一首或多首加入间奏库，之后可为每首单独设置裁切起止时间，并把其中一首标为「默认」。未缓存的网易云曲目需先缓存。</div>
     <div class="picker-list">${state.library.map(t => `<label class="picker-item"><input type="checkbox" class="pi-check" value="${t.id}"><span class="pi-name">${esc(t.name)}</span><span class="pi-artist">${esc(t.artist)}</span><span class="pi-dur">${t.path ? '就绪' : '<b style="color:var(--danger)">未缓存</b>'}</span></label>`).join('')}</div>`,
    [{ text: '取消', fn: closeModal }, { text: '全选', fn: () => $$('.pi-check').forEach(c => { c.checked = true; c.closest('.picker-item').classList.add('checked'); }) },
     { text: '加入间奏库', cls: 'primary', fn: () => {
       const ids = $$('.pi-check:checked').map(c => c.value);
       if (!ids.length) { toast('请先勾选至少一首', 'err'); return; }
       const bad = ids.map(id => state.library.find(t => t.id === id)).filter(t => t && !t.path);
       if (bad.length) { closeModal(); toast(`「${bad[0].name}」尚未缓存，请先批量缓存或绑定本地文件`, 'err'); return; }
       const items = ids.map(id => state.library.find(t => t.id === id)).filter(Boolean)
         .map(t => ({ name: t.name, path: t.path }));
       closeModal(); addInterludeItems(items);
     }}]);
  $$('.pi-check').forEach(c => c.onchange = () => c.closest('.picker-item').classList.toggle('checked', c.checked));
}
async function addInterludesFromFiles() {
  const ps = await A.pickAudio(true); if (!ps || !ps.length) return;
  addInterludeItems(ps.map(p => ({ name: String(p).split(/[\\/]/).pop(), path: savePath(p) })));
}
function setDefaultInterlude(id) {
  state.interludes.forEach(x => { x.default = x.id === id; });
  const d = defaultInterlude();
  state.settings.interludePath = d ? d.path : '';
  save(); renderInterludeLibrary(); renderStats();
  toast(`默认间奏已设为「${d ? d.name : '—'}」`, 'ok');
}
function removeInterlude(id) {
  const x = interludeById(id); if (!x) return;
  state.interludes = state.interludes.filter(i => i.id !== id);
  ensureInterludes();
  const d = defaultInterlude(); state.settings.interludePath = d ? d.path : '';
  save(); renderInterludeLibrary(); renderStats();
  toast(`已从间奏库移除「${x.name}」`, 'info');
}
/* ---------- 一键删除所有间奏 ---------- */
// scope: 'all'（设置页：库 + Cue + 自动插入） / 'cues'（时间表页：只删间奏 Cue）
function clearAllInterludesModal(scope = 'all') {
  const nLib = state.interludes.length;
  const nCue = state.cues.filter(c => c.type === 'interlude').length;
  if (!nLib && !nCue && !state.settings.autoInterlude) { toast('当前没有间奏可删除', 'info'); return; }
  const cueOnly = scope === 'cues';
  modal('删除所有间奏',
    `<div class="modal-desc">选择要清除的间奏数据。曲库歌曲、事件、快捷键和已缓存的音频文件都不会被删除。</div>
     <label class="clr-opt ${cueOnly ? 'is-off' : ''}"><input type="checkbox" id="clrIntLib" ${cueOnly ? 'disabled' : 'checked'}><span>清空间奏库 <b>${nLib} 首</b>（含每首的裁切时间与默认标记）${cueOnly ? ' · 需在「设置 → 间奏库」执行' : ''}</span></label>
     <label class="clr-opt"><input type="checkbox" id="clrIntCues" checked><span>删除时间表中的间奏 Cue <b>${nCue} 条</b>（其它类型 Cue 保留）</span></label>
     <label class="clr-opt"><input type="checkbox" id="clrIntAuto" checked><span>同时关闭「每两首之间自动插入」<b>${state.settings.autoInterlude ? '（当前开启）' : '（当前已关闭）'}</b>，避免之后自动补回间奏</span></label>
     <div class="modal-desc" style="color:var(--muted)">正在播放的间奏会立即停止；定时事件 / 快捷动作里预设的「切入默认间奏」动作不在清除范围内。此操作不可撤销。</div>`,
    [{ text: '取消', fn: closeModal },
     { text: '🗑 确认删除', cls: 'danger-solid', fn: () => {
       const o = {
         lib: !cueOnly && !!$('#clrIntLib') && $('#clrIntLib').checked,
         cues: !!$('#clrIntCues') && $('#clrIntCues').checked,
         auto: !!$('#clrIntAuto') && $('#clrIntAuto').checked
       };
       closeModal(); clearAllInterludes(o);
     }}]);
}
function clearAllInterludes(opts = {}) {
  const { lib = true, cues = true, auto = true } = opts;
  let nLib = 0, nCue = 0;
  if (intActive) stopInterlude(false);
  if (lib) {
    nLib = state.interludes.length;
    state.interludes = [];
    // 兼容字段一并清空，避免下次启动 ensureInterludes() 把旧默认间奏重新迁移回间奏库
    state.settings.interludePath = '';
    state.settings.interludeLoopStart = 0;
    state.settings.interludeLoopEnd = 0;
  }
  if (cues) {
    const removed = state.cues.filter(c => c.type === 'interlude').map(c => c.id);
    nCue = removed.length;
    state.cues = state.cues.filter(c => c.type !== 'interlude');
    removed.forEach(id => cueSelected.delete(id));
    if (state.currentCueId && removed.includes(state.currentCueId)) {
      state.currentCueId = null; clearCueAdvance();
    }
    // 保持时间表开始时间连续（不弹「已自动排程」提示，避免覆盖本次操作反馈）
    let s = toSec(state.showStartTime);
    state.cues.forEach(c => { c.time = secToStr(s); s += (+c.duration || 0); });
  }
  if (auto) state.settings.autoInterlude = false;
  save(); renderAll();
  addLog('info', `一键删除间奏：间奏库 ${nLib} 首 · 时间表 ${nCue} 条${auto ? ' · 已关闭自动插入' : ''}`);
  if (!nLib && !nCue && !auto) toast('未删除任何间奏', 'info');
  else toast(`已删除所有间奏：库 ${nLib} 首 · Cue ${nCue} 条${auto ? ' · 已关闭自动插入' : ''}`, 'ok');
}
function renderInterludeLibrary() {
  const box = $('#intLibList'); if (!box) return;
  if (!state.interludes.length) {
    box.innerHTML = '<div class="empty" style="padding:26px;text-align:center">间奏库为空 —— 点上方按钮从曲库多选添加，或浏览本地音频文件</div>';
    return;
  }
  box.innerHTML = state.interludes.map(x => `
    <div class="intlib-item ${x.default ? 'is-default' : ''}" data-int="${x.id}">
      <div class="intlib-head">
        <label class="switch-lbl int-default" title="标为默认间奏"><input type="radio" name="intDefault" data-intdefault="${x.id}" ${x.default ? 'checked' : ''}> 默认</label>
        <div class="intlib-name">${esc(x.name)}</div>
        <span class="hint intlib-path" title="${esc(x.path)}">${esc(String(x.path).split(/[\\/]/).pop())}</span>
        <div class="row-acts">
          <button class="mini-btn go" data-intplay="${x.id}" title="试播这首间奏">▶</button>
          <button class="mini-btn" data-intcue="${x.id}" title="用这首间奏生成一条时间表 Cue">＋ Cue</button>
          <button class="mini-btn del" data-intdel="${x.id}" title="从间奏库移除">✕</button>
        </div>
      </div>
      <div class="intlib-trim">
        <span class="hint">裁切</span><span class="hint">从</span>
        <input class="inp num" type="number" min="0" step="0.5" data-intstart="${x.id}" value="${+x.trimStart || 0}">
        <span class="hint">秒 到</span>
        <input class="inp num" type="number" min="0" step="0.5" data-intend="${x.id}" value="${+x.trimEnd || 0}">
        <span class="hint">秒 · ${esc(intTrimLabel(x))}</span>
      </div>
    </div>`).join('');
  $$('[data-intdefault]').forEach(el => el.onchange = () => setDefaultInterlude(el.dataset.intdefault));
  $$('[data-intplay]').forEach(b => b.onclick = () => startInterlude(b.dataset.intplay));
  $$('[data-intcue]').forEach(b => b.onclick = () => {
    const x = interludeById(b.dataset.intcue); if (!x) return;
    state.cues.push(makeInterludeCue(x)); reschedule();
    toast(`已添加间奏 Cue「${x.name}」`, 'ok');
  });
  $$('[data-intdel]').forEach(b => b.onclick = () => removeInterlude(b.dataset.intdel));
  $$('[data-intstart]').forEach(el => el.onchange = () => {
    const x = interludeById(el.dataset.intstart); if (!x) return;
    x.trimStart = Math.max(0, Number(el.value) || 0); save(); renderInterludeLibrary();
  });
  $$('[data-intend]').forEach(el => el.onchange = () => {
    const x = interludeById(el.dataset.intend); if (!x) return;
    x.trimEnd = Math.max(0, Number(el.value) || 0); save(); renderInterludeLibrary();
  });
}
// 暂停间奏时冻结「间奏结束」与「Cue 延续」两个定时器，恢复时按剩余时间继续
function freezeInterludeTimers() {
  if (intStopTimer) {
    clearTimeout(intStopTimer); intStopTimer = null;
    intStopRemaining = Math.max(0, intStopAt - Date.now());
  }
  pauseCueAdvance();
}
function thawInterludeTimers() {
  if (intStopRemaining > 0) {
    const ms = intStopRemaining; intStopRemaining = 0;
    intStopAt = Date.now() + ms;
    intStopTimer = setTimeout(endInterludeByTimer, ms);
  }
  resumeCueAdvance();
}
function startInterlude(spec, opts = {}) {
  const item = (typeof spec === 'string' ? interludeById(spec) : spec) || defaultInterlude();
  if (!item) { toast('间奏库为空，请先到「设置 → 间奏库」添加', 'err'); return; }
  // 由时间表间奏 Cue 触发时，即使间奏文件缺失/起播失败，也要让节目按延续时间继续往下走
  const cue = opts.cue || (opts.fromCue && state.currentCueId ? state.cues.find(x => x.id === state.currentCueId) : null);
  const cueTimed = !!(cue && cue.type === 'interlude' && +cue.duration > 0);
  // 控制台按钮 / 定时事件 / 试播手动切入间奏时冻结节目推进，结束间奏后按剩余时间恢复，
  // 避免间奏期间 Cue 延续计时器到点把间奏打断
  if (!opts.fromCue) pauseCueAdvance();
  const p = item.path;
  A.exists(p).then(async ok => {
    if (!ok) {
      toast('间奏文件不存在：' + String(p).split(/[\\/]/).pop(), 'err');
      if (cueTimed) armCueAdvance(cue);
      return;
    }
    // 记录切入前主音乐状态，供结束后恢复
    intMainWasPlaying = !!mainAudio.src && !mainAudio.paused;
    if (!intAudio.paused) intAudio.pause();
    intCurrent = item;
    intAudio.src = fileUrl(p);
    intAudio.currentTime = 0;
    intAudio.loop = true;                       // 关键：间奏期间始终循环
    intAudio.volume = state.settings.interludeVol / 100;
    try { await intAudio.play(); } catch (e) {
      intCurrent = null; toast('间奏播放失败：' + e.message, 'err');
      if (cueTimed) armCueAdvance(cue);
      return;
    }
    const { a } = intTrim(item);
    if (a > 0) { try { intAudio.currentTime = a; } catch (e) {} }
    intActive = true;
    const mode = state.settings.interludeMainBehavior;
    if (mode === 'pause') mainAudio.pause();
    else if (mode === 'fade') fadeTo(0, state.settings.fade || 2, () => mainAudio.pause());
    else if (mode === 'duck') fadeTo(0.12, 0.6);
    clearTimeout(intStopTimer); intStopTimer = null;
    intStopAt = 0; intStopRemaining = 0; intPausedByUser = false;
    // 时间表的间奏 Cue 自带「延续时间」时，由该 Cue 的推进时钟统一计时（此刻才启动，避免下载/校验耗时被算进时长）；
    // 设置页的「默认间奏时长」只用于控制台切入 / 快捷动作 / 新建 Cue 的初始值，避免双重计时冲突。
    let secs = 0, act = state.settings.interludeEndAction || 'next', source = '到手动切歌';
    if (cueTimed) {
      armCueAdvance(cue);
      source = `按本条 Cue 延续 ${+cue.duration}s 自动切下一条`;
    } else {
      secs = Math.max(0, Number(state.settings.interludeSec) || 0);
      if (secs > 0 && act !== 'loop') {
        intStopAt = Date.now() + secs * 1000;
        intStopTimer = setTimeout(endInterludeByTimer, secs * 1000);
        source = secs + 's 后' + ({ next: '切下一条 Cue', resume: '恢复主音乐', idle: '停止' }[act] || '');
      }
    }
    setRunState('interlude');
    $('#statusAudio').textContent = '间奏 · ' + item.name;
    setLivePhase('interlude', item.name, intTrimLabel(item));
    addLog('play', `切入间奏「${item.name}」（${intTrimLabel(item)} · 循环 · ${source}）`);
    syncMvPlayback(); pushMvStage();
    renderLiveBits();
  });
}
// 定时到点：按设置继续节目流程，绝不留下"什么都不播"的状态
function endInterludeByTimer() {
  if (!intActive) return;
  const act = state.settings.interludeEndAction || 'next';
  if (act === 'loop') return;
  if (act === 'idle') { stopInterlude(false); return; }
  if (act === 'next') {
    stopInterlude(false);
    const i = state.currentCueId ? state.cues.findIndex(c => c.id === state.currentCueId) : -1;
    if (i >= 0 && i + 1 < state.cues.length) { playCue(state.cues[i + 1].id); return; }
    // 没有后续 Cue 时回退为恢复主音乐
    resumeMainAfterInterlude();
    return;
  }
  stopInterlude(true);
}
function resumeMainAfterInterlude() {
  const mode = state.settings.interludeMainBehavior;
  if (mode === 'duck' || mode === 'fade') fadeTo(mainAudioTargetVolume(), 0.5);
  else mainAudio.volume = mainAudioTargetVolume();
  if (intMainWasPlaying && mainAudio.src) {
    mainAudio.play().then(() => { setRunState('playing'); syncMvPlayback(); pushMvStage(); renderLiveBits(); })
      .catch(() => setRunState('standby'));
    setRunState('playing');
  } else {
    setRunState(mainAudio.paused ? 'standby' : 'playing');
  }
}
function stopInterlude(restore = true) {
  clearTimeout(intStopTimer); intStopTimer = null;
  intStopAt = 0; intStopRemaining = 0; intPausedByUser = false;
  intActive = false; intCurrent = null;
  intAudio.pause(); intAudio.currentTime = 0; intAudio.loop = false;
  // 手动结束间奏时，若节目推进时钟曾被间奏暂停冻结，按剩余时间恢复
  if (restore) resumeCueAdvance();
  if (restore) resumeMainAfterInterlude();
  else setRunState(mainAudio.paused ? 'standby' : 'playing');
  setLivePhase(mainAudio.src && !mainAudio.paused ? 'track' : 'idle');
  const ct = currentTrack();
  $('#statusAudio').textContent = mainAudio.paused ? '无音频输出' : (ct ? ct.name : '');
  addLog('info', restore ? '结束间奏并恢复主音乐' : '结束间奏');
  syncMvPlayback(); pushMvStage();
  renderLiveBits();
}

mainAudio.addEventListener('timeupdate', () => {
  const d = mainAudio.duration || 0, c = mainAudio.currentTime || 0;
  $('#progressFill').style.width = (d ? (c / d * 100) : 0) + '%';
  $('#timeCur').textContent = mmss(c);
  $('#timeDur').textContent = d && isFinite(d) ? mmss(d) : ($('#timeDur').textContent || '--:--');
  const idx = lyricIndexAt(c + (+state.settings.lyricOffset || 0));
  if (idx !== lyricIndex) { lyricIndex = idx; renderLyricUI(); }
  A.stageTick({ index: lyricIndex, currentTime: c, duration: d && isFinite(d) ? d : 0 });
  if (mvCurrentSrc) {
    // 视频比音频短时靠 loop 自循环；漂移过大时校正到主音频进度。
    // 但音频进度已超出视频时长、或视频刚 loop 回开头时，不强行拉回，避免画面反复抖动。
    const md = mvVideo.duration, mc = mvVideo.currentTime || 0;
    const canSync = isFinite(md) && c < md - 1.5 && !(mc < 1.2 && c > 3);
    if (canSync && Math.abs(mc - c) > 2.5) {
      try { mvVideo.currentTime = c; } catch (e) {}
    }
    A.mvStageTick({ playing: !mainAudio.paused && !intActive, currentTime: c });
  }
});
mainAudio.addEventListener('ended', () => {
  addLog('info', '曲目播放结束');
  syncMvPlayback(); pushMvStage();
  // duck 模式下主音乐在间奏期间仍在后台播，它自然结束不应打断间奏、更不应切歌
  if (intActive) { setRunState('interlude'); renderLiveBits(); return; }
  // 曲目 Cue 的唯一推进来源：音频真正播完（autoNext 关闭时保持待机）
  if (state.settings.autoNext) nextCue();
  else { setRunState('standby'); renderLiveBits(); }
});
mainAudio.addEventListener('error', () => {
  if (mainAudio.src && mainAudio.error) handleUnplayable(currentTrack(), '音频文件损坏或格式不支持');
});
// 间奏 A-B 循环：每首间奏可有自己的裁切起止；「到」需小于音频总长才生效，否则整首循环
intAudio.addEventListener('timeupdate', () => {
  if (!intActive) return;
  const { a, b } = intTrim();
  const dur = intAudio.duration;
  const end = (b > a && (!isFinite(dur) || b < dur)) ? b : (isFinite(dur) ? dur - 0.08 : 0);
  if (a > 0 && intAudio.currentTime < a - 0.3) { try { intAudio.currentTime = a; } catch (e) {} }
  else if (end > a && intAudio.currentTime >= end - 0.08) { try { intAudio.currentTime = a; } catch (e) {} }
  // 现场控制台处于间奏态时，进度条显示本首间奏的裁切范围
  if (livePhase.kind === 'interlude') {
    const c = intAudio.currentTime || 0;
    $('#progressFill').style.width = (end > a ? Math.min(100, (c - a) / (end - a) * 100) : 0) + '%';
    $('#timeCur').textContent = mmss(Math.max(0, c - a));
    $('#timeDur').textContent = end > a ? mmss(end - a) : '00:00';
  }
});
// loop=true 时 ended 不会触发；这里只作兜底：万一只播了一遍，仍在间奏中就从头重播，
// 绝不因为音频自然结束而把整场静默停掉。
intAudio.addEventListener('ended', () => {
  if (intActive) {
    intAudio.currentTime = intTrim().a; intAudio.play().catch(() => {});
  }
  else stopInterlude(false);
});
$('#progress').addEventListener('click', (e) => {
  if (isFinite(mainAudio.duration) && mainAudio.duration > 0) {
    const r = $('#progress').getBoundingClientRect();
    mainAudio.currentTime = (e.clientX - r.left) / r.width * mainAudio.duration;
    if (mvCurrentSrc) {
      try { mvVideo.currentTime = mainAudio.currentTime; } catch (er) {}
      pushMvStage();
    }
  }
});

/* ================= Cue / 动作执行 ================= */
const EVENT_PHASE_ACTIONS = ['open', 'command', 'url', 'notify', 'stageOpen', 'stageClose'];
function executeAction(act, note = '') {
  const a = act.action, t = act.target;
  // 执行外部/提示类事件时，现场控制台也短暂显示该事件（10 秒后自动回到当前曲目）
  if (EVENT_PHASE_ACTIONS.includes(a)) {
    setLivePhase('event', ACTIONS[a]?.label || '事件', (act.note || note || String(t || '已触发')).replace(/^定时触发.*?\]\s*/, ''), 10000);
  }
  switch (a) {
    case 'play': resumePlayback(); break;
    case 'playTrack': playTrackById(t); break;
    case 'setCue': playCue(t); break;
    case 'next': nextCue(); break;
    case 'prev': prevCue(); break;
    case 'toggle': toggleMusic(); break;
    case 'pause': pauseMusic(); break;
    case 'stop': stopMusic(); break;
    case 'fadeStop': stopMusic(true); break;
    case 'interlude': startInterlude(); break;
    case 'interludeStop': stopInterlude(true); break;
    case 'volume': applyVolume(t); break;
    case 'notify': toast(String(t || '提示'), 'info'); addLog('info', '提示：' + t); break;
    case 'stageOpen': openStage(); break;
    case 'stageClose': closeStage(); break;
    case 'open': case 'command': case 'url': {
      const type = a === 'open' ? (String(t).toLowerCase().endsWith('.lnk') ? 'shortcut' : 'file') : (a === 'url' ? 'url' : 'command');
      A.run({ type, target: String(t || ''), args: act.args || '' }).then(r => {
        if (r.ok) { addLog('event', `外部调用成功 [${a}] ${t}`); toast('已执行：' + t, 'ok'); }
        else { addLog('warn', `外部调用失败：${r.error}`); toast('执行失败：' + r.error, 'err'); }
      });
      break;
    }
    default: addLog('warn', '未知动作：' + a);
  }
  if (note) addLog('info', note);
}

/* ---------- 节目推进时钟 ----------
   统一规则：
   · 曲目 Cue 由音频 ended 事件推进（配合「自动续播」），其 duration 只用于时间表排程与显示；
   · 间奏 / 事件 Cue 由唯一的 cueAdvanceTimer 按「延续时间」推进；
   · cueAdvanceFrozen 表示播放被暂停（主音乐暂停、间奏暂停、淡出停止），此时计时器停走，
     只保留剩余时间，恢复播放后按剩余时间继续 —— 暂停时长绝不算进节目进度。 */
function clearCueAdvance() {
  if (cueAdvanceTimer) { clearTimeout(cueAdvanceTimer); cueAdvanceTimer = null; }
  cueAdvanceFor = null; cueAdvanceAt = 0; cueAdvanceRemaining = 0; cueAdvanceFrozen = false;
}
// 启动当前 Cue 的延续计时（仅非曲目 Cue）；冻结状态下只登记剩余时间
function armCueAdvance(c) {
  if (!c || c.type === 'track') return;
  if (Math.max(0, +c.duration || 0) <= 0) return;
  // 已处于冻结且登记过同一条 Cue 的剩余时间时，保留剩余，不重置成完整时长
  if (cueAdvanceFrozen && cueAdvanceFor === c.id && cueAdvanceRemaining > 0) return;
  scheduleCueAdvance(c);
}
function fireCueAdvance(c, secs) {
  cueAdvanceTimer = null; cueAdvanceAt = 0;
  if (state.currentCueId !== c.id) return;      // 期间已手动切走，不再自动跳
  const i = state.cues.findIndex(x => x.id === c.id);
  if (i >= 0 && i + 1 < state.cues.length) {
    addLog('event', `延续 ${secs}s 到点 · 自动切换下一项「${state.cues[i + 1].name}」`);
    playCue(state.cues[i + 1].id);
  } else {
    addLog('info', `「${c.name}」延续 ${secs}s 到点，已是时间表最后一项`);
    clearCueAdvance();
  }
}
// resumeMs > 0 时按暂停时刻的剩余时间恢复计时
function scheduleCueAdvance(c, resumeMs = 0) {
  const frozen = cueAdvanceFrozen;
  clearCueAdvance();
  const secs = Math.max(0, +c.duration || 0);
  if (!secs) return;
  cueAdvanceFor = c.id;
  const ms = resumeMs > 0 ? resumeMs : secs * 1000;
  if (frozen) { cueAdvanceFrozen = true; cueAdvanceRemaining = ms; return; }
  cueAdvanceAt = Date.now() + ms;
  cueAdvanceTimer = setTimeout(() => fireCueAdvance(c, secs), ms);
}
function pauseCueAdvance() {
  cueAdvanceFrozen = true;
  if (!cueAdvanceTimer) return;
  clearTimeout(cueAdvanceTimer); cueAdvanceTimer = null;
  cueAdvanceRemaining = Math.max(0, cueAdvanceAt - Date.now());
  cueAdvanceAt = 0;
}
function resumeCueAdvance() {
  cueAdvanceFrozen = false;
  if (!cueAdvanceRemaining || !cueAdvanceFor) { cueAdvanceRemaining = 0; return; }
  const c = state.cues.find(x => x.id === cueAdvanceFor);
  const ms = cueAdvanceRemaining; cueAdvanceRemaining = 0;
  if (c && state.currentCueId === c.id) scheduleCueAdvance(c, ms);
  else clearCueAdvance();
}
function playCue(id) {
  const c = state.cues.find(x => x.id === id);
  if (!c) { toast('Cue 不存在', 'err'); return; }
  autoCloseMvOnCue('切播 Cue');
  state.currentCueId = c.id;
  clearCueAdvance();                 // 切条目时统一清掉上一条的推进计时，绝不双重计时
  mvCueOverride = c.mvMode === 'show' ? true : c.mvMode === 'hide' ? false : null;
  if (intActive && c.type !== 'interlude') stopInterlude(false);   // 切到非间奏 Cue 时先结束间奏
  if (c.type === 'track') {
    playTrackById(c.trackId, true);      // 曲目播完由 ended 事件推进，不按元数据时长提前切歌
  } else if (c.type === 'interlude') {
    startInterlude(c.interludeId, { fromCue: true, cue: c });   // 间奏真正起播后才启动延续计时
  } else if (c.type === 'event') {
    executeAction({ action: c.action || 'notify', target: c.target || '', args: c.args || '' }, `执行 Cue：${c.name}`);
    setLivePhase('event', c.name, (ACTIONS[c.action]?.label || '动作') + (c.target ? ' · ' + String(c.target).split(/[\\/]/).pop() : '') + (c.duration ? ` · 延续 ${c.duration}s` : ''));
    armCueAdvance(c);                  // 动作执行完毕后再按「延续时间」推进到下一条
  }
  addLog('play', `切播 Cue #${state.cues.indexOf(c)+1} · ${c.name}`);
  renderCues(); renderLiveBits(); save();
}
function nextCue() {
  if (!state.cues.length) { toast('时间表为空', 'err'); return; }
  const i = state.cues.findIndex(c => c.id === state.currentCueId);
  const n = i + 1;
  if (n >= state.cues.length) { toast('已到时间表末尾'); return; }
  playCue(state.cues[n].id);
}
function prevCue() {
  if (!state.cues.length) return;
  const i = state.cues.findIndex(c => c.id === state.currentCueId);
  const n = (i <= 0 ? 0 : i - 1);
  playCue(state.cues[n].id);
}

function reschedule() {
  let s = toSec(state.showStartTime);
  state.cues.forEach(c => { c.time = secToStr(s); s += (+c.duration || 0); });
  const cur = state.cues.find(c => c.id === state.currentCueId);
  // 仅当当前 Cue 本来就在做「延续计时」时按新时长重排；曲目 Cue 由音频结束推进，不受排程影响
  if (cur && cur.type !== 'track' && cueAdvanceFor === cur.id) scheduleCueAdvance(cur);
  save(); renderCues(); renderUpcoming();
  toast('已按曲目时长自动排程', 'ok');
}
function buildCueFromTrack(t) {
  return { id: uid(), type: 'track', trackId: t.id, name: t.name, artist: t.artist,
    duration: t.duration || 0, time: state.showStartTime, trigger: 'manual' };
}
function addTracksToCues(ids) {
  let n = 0;
  ids.forEach(id => {
    const t = state.library.find(x => x.id === id);
    if (!t) return;
    if (state.settings.autoInterlude && state.cues.length) {
      const last = state.cues[state.cues.length - 1];
      if (last.type === 'track') state.cues.push(makeInterludeCue());
    }
    state.cues.push(buildCueFromTrack(t)); n++;
  });
  if (n) { reschedule(); addLog('info', `添加 ${n} 首曲目到时间表`); toast(`已添加 ${n} 首曲目`, 'ok'); }
}
function makeInterludeCue(item) {
  const d = item || defaultInterlude();
  return { id: uid(), type: 'interlude', name: d ? `间奏 · ${d.name}` : '默认间奏（主持人 BGM）', artist: '',
    duration: +state.settings.interludeSec || 0, time: state.showStartTime, trigger: 'manual',
    interludeId: d ? d.id : '' };
}
function generateInterludes() {
  const out = []; let n = 0;
  state.cues.forEach((c, i) => {
    out.push(c);
    if (c.type === 'track' && state.cues[i+1] && state.cues[i+1].type === 'track') { out.push(makeInterludeCue()); n++; }
  });
  state.cues = out; reschedule();
  toast(n ? `已在 ${n} 组相邻曲目间插入间奏` : '没有需要插入间奏的相邻曲目', n ? 'ok' : 'info');
  addLog('info', `生成默认间奏 ${n} 条`);
}
function moveCue(id, dir) {
  const i = state.cues.findIndex(c => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= state.cues.length) return;
  [state.cues[i], state.cues[j]] = [state.cues[j], state.cues[i]];
  reschedule();
}

/* ================= 定时引擎 ================= */
function tick() {
  const d = new Date(), s = nowSec();
  $('#clock').textContent = nowFull();
  $('#clockDate').textContent = `${d.getFullYear()}/${pad(d.getMonth()+1)}/${pad(d.getDate())} ${['周日','周一','周二','周三','周四','周五','周六'][d.getDay()]}`;
  $('#statusClock').textContent = nowFull();
  if (s !== lastCheckSec) {
    if (lastCheckSec >= 0 && s >= lastCheckSec) checkTriggers(s);
    lastCheckSec = s;
  }
  updateCountdown();
  // 临时事件提示到期后回到当前曲目（间奏期间不打断）
  if (livePhaseUntil && Date.now() > livePhaseUntil) {
    livePhaseUntil = 0;
    if (!intActive) setLivePhase(mainAudio.src && !mainAudio.paused ? 'track' : 'idle');
  }
  // 每 2 秒核对一次 MV 投屏窗口是否真的存在，避免窗口被外部关闭后出声源归属判断滞后
  if (Date.now() - mvWindowCheckAt > 2000) {
    mvWindowCheckAt = Date.now();
    A.mvStageIsOpen().then(open => { if (!!open !== mvWindowOpen) setMvWindowUI(!!open); }).catch(() => {});
  }
}
function checkTriggers(s) {
  const key = todayKey();
  if (state.eventsMaster) {
    state.events.forEach(ev => {
      if (!ev.enabled) return;
      const target = absSecOfEvent(ev.time);
      const fk = key + '|' + target + '|' + ev.id;
      if (s >= target && s - target < 4 && ev._fired !== fk) {
        ev._fired = fk; ev.lastFired = nowFull() + ' · ' + key;
        executeAction(ev, `定时触发 [${ev.time}] ${ACTIONS[ev.action]?.label || ev.action} ${ev.target || ''}`);
        if (ev.repeat === 'once') addLog('ok', `一次性事件 ${ev.time} 已完成`);
        save(); renderEvents();
      }
    });
  }
  // 时间轴自动模式按墙钟到点触发；但播放时钟冻结时（用户暂停 / 淡出停止 / 手动间奏）不推进节目，
  // 否则暂停期间到点仍会强制切歌。待机（未冻结）时依然可以「到点自动开始节目」。
  if (state.settings.timelineMode && !cueAdvanceFrozen) {
    state.cues.forEach(c => {
      if (c.trigger !== 'auto') return;
      const target = toSec(c.time);
      const fk = key + '|' + target + '|' + c.id;
      if (s >= target && s - target < 4 && c._fired !== fk) {
        c._fired = fk;
        addLog('event', `时间表自动触发 Cue：${c.name}`);
        playCue(c.id);
      }
    });
  }
}
function updateCountdown() {
  const s = nowSec();
  let best = null;
  if (state.eventsMaster) state.events.filter(e => e.enabled).forEach(e => {
    const t = absSecOfEvent(e.time);
    if (t > s && (!best || t < best.t)) best = { t, label: `${e.time} · ${ACTIONS[e.action]?.label || e.action}` };
  });
  if (best) {
    $('#countdown').textContent = secToStr(best.t - s);
    $('#countdownLabel').textContent = best.label;
  } else {
    $('#countdown').textContent = '--:--';
    $('#countdownLabel').textContent = state.events.length ? '今日无待触发事件' : '暂无已启用的定时事件';
  }
}

/* ================= 本地 / 网易云导入 ================= */
function probeDuration(p) {
  return new Promise(resolve => {
    const a = document.createElement('audio');
    let done = false;
    const fin = v => { if (!done) { done = true; a.src = ''; resolve(v); } };
    const to = setTimeout(() => fin(0), 3500);
    a.preload = 'metadata';
    a.onloadedmetadata = () => { clearTimeout(to); fin(isFinite(a.duration) ? Math.round(a.duration) : 0); };
    a.onerror = () => { clearTimeout(to); fin(0); };
    a.src = fileUrl(p);
  });
}
async function importLocalFiles(paths) {
  if (!paths || !paths.length) return;
  let added = 0;
  for (const p of paths) {
    const rel = savePath(p);
    if (state.library.some(t => t.path === rel)) continue;
    const name = p.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
    const dur = await probeDuration(p);
    state.library.push({ id: uid(), name, artist: '本地文件', album: '', duration: dur, source: 'local', path: rel, neId: '', cover: '', fee: 0 });
    added++;
  }
  save(true); renderAll();
  toast(`已导入 ${added} 个音频文件`, 'ok');
  addLog('ok', `本地导入 ${added} 个音频文件`);
}
async function scanAudioDir(dir, label) {
  status(`正在扫描${label}…`);
  const files = await A.scanAudio(dir);
  if (!files.length) { toast(`${label}下没有找到音频文件`, 'err'); status('就绪'); return; }
  let added = 0, matched = 0;
  for (const f of files) {
    const rel = savePath(f.path);
    if (state.library.some(t => t.path === rel)) continue;
    const dur = await probeDuration(f.path);
    state.library.push({ id: uid(), name: f.name, artist: '本地文件', album: '', duration: dur, source: 'local', path: rel });
    added++;
  }
  // 自动把扫描到的文件绑定到同名网易云曲目
  state.library.filter(t => t.source === 'netease' && !t.path).forEach(t => {
    const norm = x => String(x).toLowerCase().replace(/[\s\-_·、,，.。()（）\[\]【】]/g, '');
    const hit = files.find(f => norm(f.name).includes(norm(t.name)) || norm(t.name).includes(norm(f.name)));
    if (hit) { t.path = savePath(hit.path); matched++; }
  });
  save(true); renderAll(); refreshNeCovers(); status('就绪');
  toast(`${label}：新增 ${added} 首，自动匹配 ${matched} 首网易云曲目`, 'ok');
  addLog('ok', `扫描 ${label}：新增 ${added}，匹配 ${matched}`);
}
async function scanFolder() {
  const dir = await A.pickFolder();
  if (dir) await scanAudioDir(dir, '所选文件夹');
}
async function scanBuiltinMusic() {
  await scanAudioDir('data/music', '内置音乐目录');
}
function addNeTracks(tracks, quality) {
  const q = quality && quality !== 'default' ? quality : importLevel();
  let n = 0;
  tracks.forEach(t => {
    if (state.library.some(x => x.source === 'netease' && String(x.neId) === String(t.id))) return;
    state.library.push({ id: uid(), name: t.name, artist: t.artists, album: t.album || '',
      duration: t.duration || 0, source: 'netease', path: '', neId: String(t.id), cover: t.cover || '',
      fee: t.fee || 0, quality: q, bitrate: 0, size: 0 });
    n++;
  });
  save(true); renderAll();
  return n;
}
async function doNeSearch() {
  const kw = $('#neKeyword').value.trim();
  if (!kw) return;
  status('正在搜索网易云…');
  try {
    const list = await A.neSearch({ keyword: kw, limit: 30, cookie: state.settings.cookie });
    renderNeResults('搜索结果', list);
    status('就绪');
    if (!list.length) toast('未找到相关歌曲');
  } catch (e) { status('就绪'); toast('搜索失败：' + e.message, 'err'); }
}
async function doNePlaylist() {
  const v = $('#nePlaylistInput').value.trim();
  if (!v) return;
  status('正在解析歌单…');
  try {
    const pl = await A.nePlaylist({ input: v, cookie: state.settings.cookie });
    const n = addNeTracks(pl.tracks);
    renderNeResults(`歌单「${pl.name}」· ${pl.tracks.length} 首`, pl.tracks);
    toast(`歌单导入完成：新增 ${n} 首`, 'ok');
    addLog('ok', `导入网易云歌单「${pl.name}」共 ${pl.tracks.length} 首，新增 ${n} 首`);
    status('就绪');
  } catch (e) { status('就绪'); toast('歌单导入失败：' + e.message, 'err'); addLog('warn', '歌单导入失败：' + e.message); }
}
// 搜索 / 歌单结果里的封面：优先曲库里已缓存的本地封面，其次网易云远程图片
function neCoverSrc(t) {
  if (!state.settings.showCover) return '';
  const inLib = state.library.find(x => x.source === 'netease' && String(x.neId) === String(t.id));
  if (inLib && inLib.coverPath) return fileUrl(inLib.coverPath);
  const u = (inLib && inLib.cover) || t.cover || '';
  return String(u).replace(/^http:\/\//, 'https://');
}
function renderNeResults(title, list) {
  const box = $('#neResults');
  box.hidden = false;
  window._neResults = list;
  const vipCount = list.filter(t => Number(t.fee) === 1 || Number(t.fee) === 4).length;
  box.innerHTML = `<div class="ne-res-head"><b>${esc(title)}</b><span class="ne-res-hints"><span class="hint" id="neQualityHint">导入音质：${esc(qualityName(importLevel()))}</span>${vipCount ? `<span class="hint">· 其中 ${vipCount} 首为会员专属${hasAccount() ? '' : '（未登录账号，需绑定本地文件）'}</span>` : ''}</span><span><button class="btn" id="btnNeAddAll">全部加入曲库</button> <button class="btn ghost" id="btnNeAddAllCues">加入曲库并排入时间表</button></span></div>
    <div class="ne-res-list">${list.map((t, i) => {
      const cs = neCoverSrc(t);
      const thumb = cs ? `<img class="ne-cover" src="${esc(cs)}" alt="" onerror="this.style.opacity='.2'">` : '<span class="ne-cover ne-cover-empty">♫</span>';
      return `<div class="ne-res-item">${thumb}
      <span class="nr-name">${i+1}. ${esc(t.name)} ${(Number(t.fee) === 1 || Number(t.fee) === 4) ? '<span class="tag vip">VIP</span>' : ''}</span>
      <span class="nr-artist">${esc(t.artists)}</span>
      <span class="nr-dur">${mmss(t.duration)}</span>
      <button class="mini-btn go" data-ne-add="${i}">＋曲库</button></div>`;
    }).join('') || '<div class="empty">无结果</div>'}</div>`;
  $('#btnNeAddAll').onclick = () => { const n = addNeTracks(list); toast(`已加入 ${n} 首`, 'ok'); };
  $('#btnNeAddAllCues').onclick = () => {
    const before = state.library.length; const n = addNeTracks(list);
    const added = state.library.slice(before).map(t => t.id);
    addTracksToCues(added); toast(`已加入 ${n} 首并排入时间表`, 'ok');
  };
  $$('[data-ne-add]', box).forEach(b => b.onclick = () => { addNeTracks([list[+b.dataset.neAdd]]); toast('已加入曲库', 'ok'); });
}
// 补完封面 / 切换显示开关后，原地刷新搜索结果里的缩略图
function refreshNeCovers() {
  $$('#neResults .ne-res-item').forEach((el, i) => {
    const t = (window._neResults || [])[i];
    const old = el.querySelector('.ne-cover');
    if (!t || !old) return;
    const cs = neCoverSrc(t);
    if (cs) {
      if (old.tagName === 'IMG') { old.src = cs; old.style.opacity = ''; }
      else { const img = document.createElement('img'); img.className = 'ne-cover'; img.alt = ''; img.onerror = () => { img.style.opacity = '.2'; }; img.src = cs; old.replaceWith(img); }
    } else if (old.tagName === 'IMG') {
      const sp = document.createElement('span'); sp.className = 'ne-cover ne-cover-empty'; sp.textContent = '♫'; old.replaceWith(sp);
    }
  });
}
async function batchCache(only) {
  const items = Array.isArray(only) ? only.filter(t => t.source === 'netease')
    : state.library.filter(t => t.source === 'netease' && !t.path);
  if (!items.length) { toast('没有需要缓存的曲目'); return; }
  toast(`开始缓存 ${items.length} 首，请稍候…`, 'info');
  status('正在批量缓存…');
  const res = await A.neBatchDownload({ items: items.map(t => ({ id: t.neId, name: t.name,
    coverUrl: t.cover || '', level: effectiveQuality(t), fee: t.fee || 0 })),
    cookie: state.settings.cookie, level: state.settings.quality,
    withCover: !!state.settings.downloadCover, withLyric: !!state.settings.autoLyric });
  let ok = 0, covers = 0, lyrics = 0, vip = 0, restricted = 0;
  res.forEach(r => {
    const t = items.find(x => x.neId === String(r.id));
    if (r.ok && t) { t.path = r.path; ok++; applyExtras(t, r);
      if (r.cover) { t.coverPath = r.cover; covers++; }
      if (r.lyric) { t.lyricPath = r.lyric; lyrics++; } }
    else if (r.reason === 'vip') vip++;
    else restricted++;
  });
  save(true); renderAll(); refreshNeCovers(); status('就绪');
  let extra = '';
  if (vip) extra = `，其中 ${vip} 首为会员专属${hasAccount() ? '' : '· 未登录账号'}`;
  else if (restricted) extra = '（受限曲目请在设置填 Cookie 或绑定本地文件）';
  toast(`缓存完成：成功 ${ok} / ${items.length}${state.settings.downloadCover ? `，封面 ${covers}` : ''}${state.settings.autoLyric ? `，歌词 ${lyrics}` : ''}${extra}`, ok ? 'ok' : 'err');
  addLog('ok', `批量缓存 ${ok}/${items.length} 成功，封面 ${covers}，歌词 ${lyrics}，VIP 受限 ${vip}`);
}
A.onNeProgress(p => status(`缓存中 ${p.done}/${p.total}：${p.name}`));
// 旧工程没有记录码率：启动时异步补算已缓存音频的真实音质
async function probeCachedQuality() {
  const list = state.library.filter(t => t.path && !t.bitrate);
  if (!list.length) return;
  let n = 0;
  for (const t of list) {
    const r = await A.audioInfo(t.path);
    if (r.ok && r.bitrate) { t.bitrate = r.bitrate; t.size = r.size; n++; }
  }
  if (n) { save(true); renderLibrary(); }
}

/* ---------- 批量补封面 / 补歌词 ---------- */
async function batchCovers(only) {
  const items = Array.isArray(only) ? only.filter(t => t.source === 'netease')
    : state.library.filter(t => t.source === 'netease' && !t.coverPath);
  if (!items.length) { toast('没有需要补封面的曲目'); return; }
  let ok = 0;
  for (let i = 0; i < items.length; i++) {
    const t = items[i];
    status(`补充封面 ${i+1}/${items.length}：${t.name}`);
    const r = await A.neCover({ id: t.neId || t.id, name: t.name, cookie: state.settings.cookie, coverUrl: t.cover || '' });
    if (r.ok) { t.coverPath = r.path; ok++; }
    updateNowCover(currentTrack());
  }
  save(true); renderAll(); refreshNeCovers(); status('就绪');
  toast(`封面补充完成：${ok} / ${items.length}`, ok ? 'ok' : 'err');
  addLog('ok', `批量补封面 ${ok}/${items.length}`);
  refreshNeCovers();
  if (currentTrack() && ok) pushStage();
}
async function batchLyrics(only) {
  const items = Array.isArray(only) ? only.filter(t => t.source === 'netease')
    : state.library.filter(t => t.source === 'netease' && !t.lyricPath);
  if (!items.length) { toast('没有需要补歌词的曲目'); return; }
  let ok = 0;
  for (let i = 0; i < items.length; i++) {
    const t = items[i];
    status(`补充歌词 ${i+1}/${items.length}：${t.name}`);
    const r = await A.neLyric({ id: t.neId || t.id, cookie: state.settings.cookie });
    if (r.ok) { t.lyricPath = r.path; ok++; }
  }
  save(true); status('就绪');
  toast(`歌词补充完成：${ok} / ${items.length}`, ok ? 'ok' : 'err');
  addLog('ok', `批量补歌词 ${ok}/${items.length}`);
  if (currentTrack()) loadLyricFor(currentTrack());
}
async function fetchCoverForCurrent() {
  const t = currentTrack();
  if (!t) { toast('当前没有播放曲目', 'err'); return; }
  if (t.source !== 'netease') { toast('本地曲目请用「指定图片」选择封面', 'info'); return; }
  toast('正在获取封面…', 'info');
  const r = await A.neCover({ id: t.neId || t.id, name: t.name, cookie: state.settings.cookie, coverUrl: t.cover || '' });
  if (!r.ok) { toast(r.error || '获取封面失败', 'err'); return; }
  t.coverPath = r.path; save(true); renderLibrary(); updateNowCover(t); pushStage();
  toast('封面已缓存到 data/covers', 'ok');
}
async function pickCoverForCurrent() {
  const t = currentTrack();
  if (!t) { toast('当前没有播放曲目', 'err'); return; }
  const p = await A.pickImage();
  if (!p) return;
  t.coverPath = savePath(p); save(true); renderLibrary(); updateNowCover(t); pushStage();
  toast('已设置封面', 'ok');
}
async function importLyricForCurrent() {
  const t = currentTrack();
  if (!t) { toast('当前没有播放曲目', 'err'); return; }
  const r = await A.pickLyric();
  if (!r) return;
  const p = await A.saveCustomLyric({ name: t.name, text: r.text });
  t.lyricPath = p; save(true);
  await loadLyricFor(t);
  toast(lyricLines.length ? `已导入 ${lyricLines.length} 行歌词` : '歌词文件没有可用时间轴', lyricLines.length ? 'ok' : 'err');
}
async function refetchLyricForCurrent() {
  const t = currentTrack();
  if (!t) { toast('当前没有播放曲目', 'err'); return; }
  await loadLyricFor(t, { online: true });
}
function clearLyricForCurrent() {
  const t = currentTrack();
  if (!t) return;
  t.lyricPath = ''; save(true);
  loadLyricFor(t);
}

/* ---------- 屏幕歌词窗口控制 ---------- */
let stageOpenState = false;
function setStageOpenUI(v) {
  stageOpenState = !!v;
  $('#stagePill').textContent = v ? '投屏窗口已打开' : '窗口未打开';
  $('#stagePill').className = 'pill' + (v ? ' live' : '');
  $('#btnStageOpen').textContent = v ? '🖥 显示窗口' : '🖥 打开屏幕窗口';
  $('#navBadgeStage').textContent = v ? '●' : '';
  $('#spState').textContent = v ? '投屏中' : (mainAudio.paused ? '待机' : '播放中');
}
async function openStage() {
  await A.stageOpen({ fullscreen: !!state.settings.stageFullscreen });
  if (state.settings.stageOnTop) await A.stageAlwaysOnTop(true);
  setStageOpenUI(true);
  pushStage();
  addLog('info', '打开屏幕歌词窗口');
}
async function closeStage() {
  await A.stageClose();
  setStageOpenUI(false);
}
A.onStageReady(() => pushStage());
A.onStageClosed(() => setStageOpenUI(false));
A.onStageOpened(() => setStageOpenUI(true));

/* ================= MV 播放 ================= */
const mvVideo = $('#mvVideo');               // 现场控制台里的 MV 画面
let mvCurrentSrc = '', mvAutoOpening = false;
let mainMutedByVideo = false;                 // 主音频是否正因「视频出声」而被静音

// 节目级开关 + 时间表 Cue 覆盖
function mvShowAllowed() { return mvCueOverride === null ? !!state.settings.showMv : !!mvCueOverride; }
function mvBound(t) { return !!(t && (t.mvPath || t.mvUrl)); }
// 可提前缓存的 MV 来源：网易云 / B 站 / 视频直链（本地文件本身已可播放，无需缓存）
function isCacheableMv(t) {
  return !!t && (t.mvType === 'netease' ? !!t.mvId
    : ['bilibili', 'direct', 'url'].includes(t.mvType) ? !!t.mvInput : false);
}
function mvKindLabel(t) {
  if (!t) return '在线直链';
  return t.mvType === 'local' ? '本地视频' : t.mvType === 'netease' ? '网易云 MV'
    : t.mvType === 'bilibili' ? 'B 站视频' : (t.mvType === 'direct' || t.mvType === 'url') ? '视频直链' : '在线直链';
}
function mvSrcOf(t) { return t.mvPath ? fileUrl(t.mvPath) : (t.mvUrl || ''); }
function mvStatus(t) {
  if (!t || !mvBound(t)) return { label: '未设置', cls: 'gray' };
  if (t.mvPath) return { label: t.mvType === 'local' ? '本地文件' : '已缓存', cls: 'local' };
  return { label: '仅在线直链', cls: 'accent' };
}
function renderMvLive() {
  const t = currentTrack(), has = !!mvCurrentSrc;
  $('#mvLiveFrame').classList.toggle('has-mv', has);
  mvVideo.classList.toggle('show', has);
  $('#mvLiveHint').textContent = has ? (t.mvPath ? (t.mvType === 'local' ? '本地视频' : '已缓存') : mvKindLabel(t))
    : (!mvBound(t) ? '未设置' : '节目已隐藏 MV');
  $('#mvLiveName').textContent = has ? (t.mvName || (t.name + ' MV')) : '—';
}
function syncMvPlayback() {
  const want = !!mvCurrentSrc && !mainAudio.paused && !intActive && mvShowAllowed();
  if (want && mvVideo.paused) mvVideo.play().catch(() => {});
  else if (!want && !mvVideo.paused) mvVideo.pause();
}
function pushMvStage() {
  const t = currentTrack();
  A.mvStageUpdate({
    src: mvShowAllowed() ? mvCurrentSrc : '',
    playing: !!mvCurrentSrc && !mainAudio.paused && !intActive,
    currentTime: mainAudio.currentTime || 0,
    muted: mvVideoSoundOwner() !== 'stage',
    audioSource: mvAudioSource(),
    soundOwner: mvVideoSoundOwner(),
    loop: state.settings.mvLoop !== false,
    title: t ? t.name : '未播放任何曲目',
    artist: t ? (t.artist || '') + (t.album ? ' · ' + t.album : '') : '—',
    mvName: t && mvBound(t) ? (t.mvName || 'MV') : ''
  });
}
function applyMv(reset = false) {
  const t = currentTrack();
  const src = (mvShowAllowed() && mvBound(t)) ? mvSrcOf(t) : '';
  if (src !== mvCurrentSrc || reset) {
    mvCurrentSrc = src;
    if (src) { mvVideo.src = src; try { mvVideo.currentTime = 0; } catch (e) {} }
    else { mvVideo.pause(); mvVideo.removeAttribute('src'); mvVideo.load(); }
  }
  mvVideo.muted = mvVideoSoundOwner() !== 'console';
  mvVideo.loop = state.settings.mvLoop !== false;
  renderMvLive(); renderMvAudioUI(); syncMainAudioMute(); syncMvPlayback(); syncMvSoundOwners(); renderMvStats();
  $('#btnToggleMv').textContent = '🎬 节目 MV：' + (state.settings.showMv ? '开' : '关');
  if (Date.now() < mvSuppressAutoOpenUntil) { /* 刚因切歌自动关窗，本次不自动打开 */ }
  else if (state.settings.mvWindowAuto && mvCurrentSrc && !mvWindowOpen && !mainAudio.paused && !mvAutoOpening) {
    mvAutoOpening = true;
    openMvStage().finally(() => { mvAutoOpening = false; });
  }
}
mvVideo.addEventListener('error', () => {
  if (mvCurrentSrc) addLog('warn', 'MV 视频无法播放（文件损坏或编码不支持）');
});
/* 音源切换：三处入口（控制台按钮 / MV 页下拉 / 设置页下拉 / 投屏窗口按钮）共用同一状态 */
// 切换到「视频出声」时静音主音频（但保持播放以驱动进度），切回时淡入恢复；切到无 MV 的曲目也自动恢复
function syncMainAudioMute() {
  if (videoHasSound()) {
    if (!mainMutedByVideo) { clearFade(); mainAudio.volume = 0; mainMutedByVideo = true; }
  } else if (mainMutedByVideo) {
    mainMutedByVideo = false;
    clearFade();
    fadeTo(mainAudioTargetVolume(), Math.min(0.6, state.settings.fade || 0.5));
  }
}
// 所有可能改变「谁在出声」的入口都收敛到这里，保证同一时刻最多只有一个视频出声
let lastMvSoundOwner = 'none';
function syncMvSoundOwners() {
  const owner = mvVideoSoundOwner();
  mvVideo.muted = owner !== 'console';
  if (owner !== lastMvSoundOwner) {
    lastMvSoundOwner = owner;
    if (owner !== 'none') addLog('info', `视频声音输出：${owner === 'stage' ? 'MV 投屏窗口' : '主窗口预览'}（另一路静音）`);
  }
  renderMvAudioUI();
  pushMvStage();
}
function renderMvAudioUI() {
  const video = mvAudioSource() === 'video';       // 当前曲目生效的音源（可能被单曲覆盖）
  const t = currentTrack(), own = mvAudioModeOf(t) !== 'default';
  const b = $('#btnMvAudioSource');
  if (b) {
    b.textContent = video ? '🎬 视频声音' : '🔊 原音乐';
    b.classList.toggle('on', video);
    b.title = (video
      ? (mvVideoSoundOwner() === 'stage'
          ? '当前由「MV 投屏窗口」的视频出声（原音乐静音）'
          : '当前由「主窗口预览」的视频出声（原音乐静音）')
      : '当前由原音乐出声（MV 静音）')
      + (own ? ` · 本曲单独设置，其他曲目跟随全局「${globalMvAudioSource() === 'video' ? '视频声音' : '歌曲声音'}」` : ' · 跟随全局设置')
      + ' · 点击切换';
  }
  // 两处下拉始终表示「全局默认音源」
  ['#setMvAudioSource', '#setMvAudioSourceSettings'].forEach(s => { const el = $(s); if (el) el.value = globalMvAudioSource() === 'video' ? 'video' : 'music'; });
}
function setMvAudioSource(v, opts = {}) {
  const next = v === 'video' ? 'video' : 'music';
  const t = opts.global ? null : currentTrack();
  if (t && !opts.global) {
    const mode = next === globalMvAudioSource() ? 'default' : next;   // 与全局一致时清掉单曲覆盖
    if (mvAudioModeOf(t) === mode && !opts.force) return;
    t.mvAudioMode = mode;
    addLog('info', `「${t.name}」MV 音源：${next === 'video' ? '视频声音' : '歌曲声音'}${mode === 'default' ? '（跟随全局）' : '（本曲单独设置）'}`);
  } else {
    if (next === globalMvAudioSource() && !opts.force) return;
    state.settings.mvAudioSource = next;
    state.settings.mvMute = next !== 'video';      // 兼容旧数据字段
    addLog('info', next === 'video' ? '全局默认音源：MV 视频出声（原音乐静音）' : '全局默认音源：原音乐出声');
  }
  save();
  clearFade();
  // applyMv 内部统一处理：唯一出声源、主音频静音/淡入恢复、投屏窗口状态推送
  applyMv();
  renderSettings(); renderMvAudioUI(); renderMv(); renderMvStats();
  if (!opts.quiet) toast(next === 'video' ? '已切换为 MV 视频声音（原音乐静音）' : '已切换回歌曲声音', 'ok');
}
// 为某首曲目单独设置 MV 音源（MV 页表格下拉）
function setTrackMvAudioMode(id, mode) {
  const t = state.library.find(x => x.id === id); if (!t) return;
  t.mvAudioMode = (mode === 'video' || mode === 'music') ? mode : 'default';
  save();
  if (t.id === currentTrackId) applyMv();
  renderMvAudioUI(); renderMvStats(); renderMv();
  toast(`「${t.name}」MV 音源：${ { default: '跟随全局', music: '歌曲声音', video: '视频声音' }[t.mvAudioMode] }`, 'ok');
}
function setShowMv(v) {
  state.settings.showMv = !!v;
  save(); renderSettings(); syncMainAudioMute(); applyMv(true);
  toast(state.settings.showMv ? '本场节目将展示 MV' : '本场节目已隐藏 MV', 'info');
  addLog('info', state.settings.showMv ? '开启节目 MV 展示' : '关闭节目 MV 展示');
}

/* ---------- MV 投屏窗口 ---------- */
function setMvWindowUI(v) {
  mvWindowOpen = !!v;
  $('#mvPill').textContent = v ? '投屏窗口已打开' : '投屏窗口未打开';
  $('#mvPill').className = 'pill' + (v ? ' live' : '');
  $('#btnMvStageOpen').textContent = v ? '🖥 显示窗口' : '🖥 打开窗口';
  $('#navBadgeMv').textContent = v ? '●' : '';
  // 投屏窗口开/关会改变「由谁出声」，必须立刻重新收敛，避免两路视频同时出声
  syncMvSoundOwners();
}
async function openMvStage() {
  await A.mvStageOpen({ fullscreen: !!state.settings.mvStageFullscreen });
  if (state.settings.mvStageOnTop) await A.mvStageAlwaysOnTop(true);
  setMvWindowUI(true);
  pushMvStage();
  addLog('info', '打开 MV 投屏窗口');
}
async function closeMvStage() { await A.mvStageClose(); setMvWindowUI(false); }
// 切歌时自动关闭 MV 投屏窗口（不含屏幕歌词窗口）。返回是否真的执行了关闭。
function autoCloseMvOnCue(reason) {
  if (!state.settings.mvCloseOnCue || !mvWindowOpen) return false;
  mvSuppressAutoOpenUntil = Date.now() + 1500;
  closeMvStage();
  addLog('info', `切歌：自动关闭 MV 投屏窗口（${reason}）`);
  return true;
}
A.onMvStageReady(() => pushMvStage());
A.onMvStageOpened(() => setMvWindowUI(true));
A.onMvStageClosed(() => setMvWindowUI(false));

/* ---------- MV 缓存 ---------- */
async function cacheMvFor(t, quiet = false) {
  if (!isCacheableMv(t)) { if (!quiet) toast('该曲目没有可缓存的在线 MV（本地视频无需缓存）', 'err'); return null; }
  if (t.mvPath && await A.exists(t.mvPath)) { if (!quiet) toast('该 MV 已缓存到本地', 'info'); return { ok: true, path: t.mvPath, cached: true }; }
  if (!quiet) { toast('正在缓存 MV：' + (t.mvName || t.name), 'info'); status('正在缓存 MV…'); }
  const r = t.mvType === 'netease'
    ? await A.mvDownload({ id: t.mvId, name: t.mvName || t.name, cookie: state.settings.cookie, quality: state.settings.mvQuality })
    : await A.mvExternalDownload({ input: t.mvInput, name: t.mvName || t.name, cookie: state.settings.cookie, quality: state.settings.mvQuality });
  if (!quiet) status('就绪');
  if (r.ok) {
    t.mvPath = r.path; t.mvUrl = r.url || ''; t.mvSize = r.size; t.mvQuality = r.quality;
    save(true); renderMv(); renderLibrary();
    if (currentTrack() && currentTrack().id === t.id) applyMv(true);
    if (!quiet) toast(`MV 缓存成功（${(r.size / 1048576).toFixed(1)} MB）`, 'ok');
    addLog('ok', `MV 缓存成功：${t.name} · ${t.mvName || ''} (${(r.size / 1048576).toFixed(1)} MB)`);
  } else if (!quiet) { toast(r.error || 'MV 缓存失败', 'err'); addLog('warn', `MV 缓存失败：${t.name} — ${r.error || ''}`); }
  return r;
}
async function batchMvCache() {
  const items = state.library.filter(t => isCacheableMv(t) && !t.mvPath);
  if (!items.length) { toast('没有需要缓存的 MV（可先为歌曲绑定网易云 / B 站 / 视频直链）', 'info'); return; }
  toast(`开始提前缓存 ${items.length} 个 MV，请稍候…`, 'info');
  status('正在批量缓存 MV…');
  const res = await A.mvBatchDownload({
    items: items.map(t => ({ trackId: t.id, id: t.mvId || t.mvInput,
      kind: t.mvType === 'netease' ? 'netease' : (t.mvType === 'url' ? 'direct' : t.mvType),
      input: t.mvType === 'netease' ? t.mvId : t.mvInput,
      name: t.mvName || t.name })),
    cookie: state.settings.cookie, quality: state.settings.mvQuality
  });
  let ok = 0, fail = 0;
  res.forEach(r => {
    const t = state.library.find(x => x.id === r.trackId);
    if (r.ok && t) { t.mvPath = r.path; t.mvUrl = r.url || ''; t.mvSize = r.size; t.mvQuality = r.quality; ok++; }
    else fail++;
  });
  save(true); renderMv(); renderLibrary(); status('就绪');
  toast(`MV 缓存完成：成功 ${ok} / ${items.length}${fail ? `，失败 ${fail}（可尝试降低清晰度或填 Cookie）` : ''}`, ok ? 'ok' : 'err');
  addLog('ok', `批量缓存 MV ${ok}/${items.length}，失败 ${fail}`);
  if (currentTrack()) applyMv(true);
}
A.onMvProgress(p => status(`缓存 MV ${p.done}/${p.total}：${p.name}`));

/* ---------- 为歌曲选择 MV ---------- */
function pickMvModal(trackId) {
  const t = state.library.find(x => x.id === trackId);
  if (!t) return;
  let mvResults = [], selected = null, tab = 'search';
  const cur = mvBound(t)
    ? `<div class="modal-desc">当前 MV：<b>${esc(t.mvName || '未命名')}</b> · ${mvStatus(t).label}${t.mvPath ? ' · ' + esc(t.mvPath.split(/[\\/]/).pop()) : ''}</div>` : '';
  const pane = () => {
    if (tab === 'search') return `<div class="mv-pick-row"><input class="inp grow" id="mvPickKw" placeholder="搜索 MV 名 / 歌手，回车搜索" value="${esc((t.name + ' ' + (t.artist || '')).trim())}"><button class="btn" id="btnMvPickSearch">搜索</button></div>
      <div class="mv-pick-list" id="mvPickList"><div class="empty" style="padding:24px">输入关键词后点「搜索」</div></div>`;
    if (tab === 'id') return `<div class="mv-pick-row"><input class="inp grow" id="mvPickId" placeholder="粘贴网易云 MV / B 站视频 / 视频直链，回车自动识别"><button class="btn" id="btnMvPickId">识别</button></div>
      <div class="mv-pick-note" id="mvPickDetail">自动识别：网易云 MV 链接或纯数字 ID、B 站 BV/av 号与 bilibili.com、b23.tv 短链、以及 .mp4 等视频文件直链。B 站与直链建议用「绑定并缓存」，演出时不依赖网络和防盗链。</div>`;
    return `<div class="mv-pick-row"><button class="btn primary" id="btnMvPickFile">📁 选择本地视频文件</button><span class="hint" id="mvPickFileInfo">尚未选择文件</span></div>
      <div class="mv-pick-note">支持 mp4 / webm / mov / mkv 等常见视频；放在应用 data 目录内会保存为相对路径，可随整包搬迁。本地 MV 无需缓存，直接播放。</div>`;
  };
  const showTab = () => {
    $('#mvPickPane').innerHTML = pane();
    $$('.mv-pick-tab').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    const note = $('#mvPickNote'); if (note) note.textContent = selected ? '已选择：' + selected.name : '';
    if (tab === 'search') {
      $('#btnMvPickSearch').onclick = doSearch;
      $('#mvPickKw').onkeydown = e => { if (e.key === 'Enter') doSearch(); };
      renderList();
    } else if (tab === 'id') {
      $('#btnMvPickId').onclick = doQuery;
      $('#mvPickId').onkeydown = e => { if (e.key === 'Enter') doQuery(); };
    } else {
      $('#btnMvPickFile').onclick = async () => {
        const p = await A.pickVideo(false);
        if (!p || !p[0]) return;
        selected = { type: 'local', path: savePath(p[0]), name: p[0].split(/[\\/]/).pop().replace(/\.[^.]+$/, '') };
        $('#mvPickFileInfo').textContent = selected.name;
        const n = $('#mvPickNote'); if (n) n.textContent = '已选择本地文件：' + selected.name;
      };
    }
  };
  const kindText = () => ({ netease: '网易云 MV', bilibili: 'B 站视频', direct: '视频直链', local: '本地视频' })[selected && selected.type] || '外链';
  const note = () => { const n = $('#mvPickNote'); if (n && selected) n.textContent = '已选择：' + selected.name + '（' + kindText() + '）'; };
  const renderList = () => {
    const box = $('#mvPickList'); if (!box) return;
    box.innerHTML = mvResults.map((m, i) => `<div class="mv-pick-item" data-mv="${i}">
      ${m.cover ? `<img src="${esc(String(m.cover).replace(/^http:\/\//, 'https://'))}" alt="" onerror="this.style.opacity='.2'">` : '<span style="width:56px;height:34px;flex:none"></span>'}
      <span class="mp-name">${esc(m.name)}</span><span class="mp-artist">${esc(m.artist || '')}</span><span class="mp-dur">${m.duration ? mmss(m.duration) : '—'}</span></div>`).join('')
      || '<div class="empty" style="padding:24px">没有搜到 MV，可换个关键词</div>';
    $$('[data-mv]', box).forEach(el => el.onclick = () => {
      $$('[data-mv]', box).forEach(x => x.classList.remove('checked'));
      el.classList.add('checked');
      const m = mvResults[+el.dataset.mv];
      selected = { type: 'netease', id: m.id, name: m.name, artist: m.artist, cover: m.cover, duration: m.duration };
      note();
    });
  };
  const doSearch = async () => {
    const kw = $('#mvPickKw').value.trim(); if (!kw) return;
    status('正在搜索 MV…');
    try {
      mvResults = await A.mvSearch({ keyword: kw, limit: 20, cookie: state.settings.cookie });
      selected = null; renderList(); status('就绪');
      if (!mvResults.length) toast('没有搜到 MV，可试试更短的关键词', 'info');
    } catch (e) { status('就绪'); toast('MV 搜索失败：' + e.message, 'err'); }
  };
  const doQuery = async () => {
    const v = $('#mvPickId').value.trim(); if (!v) return;
    status('正在识别外链…');
    try {
      const r = await A.mvExternalDetail({ input: v, cookie: state.settings.cookie });
      status('就绪');
      if (!r.ok) { $('#mvPickDetail').textContent = r.error || '识别失败'; return; }
      const m = r.mv, kind = r.kind;
      selected = {
        type: kind, input: v,
        id: kind === 'direct' ? 'direct' : String(m.id || ''),
        name: m.name || ('外链视频'),
        artist: m.artist || '', cover: m.cover || '', duration: m.duration || 0
      };
      let extra = '';
      if (kind === 'netease') extra = `（ID ${esc(selected.id)}）${m.brs && m.brs.length ? ' · 可用清晰度 ' + m.brs.map(b => b.br).join('/') : ''}`;
      else if (kind === 'bilibili') extra = `（${esc(selected.id)}${m.pages > 1 ? ' · 共 ' + m.pages + 'P，默认第 1P' : ''}${m.duration ? ' · ' + mmss(m.duration) : ''}）`;
      else extra = '（直接视频文件）';
      $('#mvPickDetail').innerHTML = `<div class="mv-ext-result"><span class="tag ${kind === 'netease' ? 'netease' : 'event'}">${kind === 'netease' ? '网易云 MV' : kind === 'bilibili' ? 'B 站视频' : '视频直链'}</span> 查询到：<b>${esc(selected.name)}</b>${selected.artist ? ' · ' + esc(selected.artist) : ''}${extra}</div>`;
      note();
    } catch (e) { status('就绪'); toast('识别失败：' + e.message, 'err'); }
  };
  const doBind = async (withCache) => {
    if (!selected) { toast('请先选择一个 MV', 'err'); return; }
    if (selected.type === 'local') {
      t.mvType = 'local'; t.mvPath = selected.path; t.mvUrl = ''; t.mvName = selected.name;
      t.mvId = ''; t.mvCover = ''; t.mvSize = 0;
      save(true); closeModal(); renderMv(); renderLibrary();
      toast('已绑定本地 MV：' + selected.name, 'ok');
      addLog('ok', `为「${t.name}」绑定本地 MV：${selected.name}`);
      if (currentTrack() && currentTrack().id === t.id) applyMv(true);
      return;
    }
    const isNe = selected.type === 'netease';
    t.mvType = selected.type; t.mvId = selected.id || ''; t.mvInput = isNe ? String(selected.id) : selected.input;
    t.mvName = selected.name;
    t.mvArtist = selected.artist || ''; t.mvCover = selected.cover || '';
    t.mvPath = ''; t.mvUrl = ''; t.mvSize = 0;
    addLog('ok', `为「${t.name}」绑定 ${kindText()}：${selected.name}${selected.id && selected.id !== 'direct' ? '（' + selected.id + '）' : ''}`);
    if (withCache) { closeModal(); await cacheMvFor(t); }
    else {
      const r = isNe
        ? await A.mvResolve({ id: selected.id, cookie: state.settings.cookie, quality: state.settings.mvQuality })
        : await A.mvExternalResolve({ input: selected.input, cookie: state.settings.cookie, quality: state.settings.mvQuality });
      if (r.ok) { t.mvUrl = r.url; t.mvQuality = r.quality; t.mvSize = r.size || 0; }
      else toast((r.error || '直链获取失败') + '，可稍后再点「⬇ 缓存」', 'err');
      save(true); closeModal(); renderMv(); renderLibrary();
      toast('已绑定 MV（仅在线直链，建议提前缓存）', 'ok');
    }
    if (currentTrack() && currentTrack().id === t.id) applyMv(true);
  };
  modal('为「' + t.name + '」选择 MV',
    cur + `<div class="mv-pick-tabs">
      <button class="mv-pick-tab on" data-tab="search">网易云搜索</button>
      <button class="mv-pick-tab" data-tab="id">外链 / ID</button>
      <button class="mv-pick-tab" data-tab="local">本地视频文件</button></div>
      <div id="mvPickPane"></div><div class="mv-pick-note" id="mvPickNote"></div>`,
    [{ text: '取消', fn: closeModal },
     { text: '移除 MV', fn: () => { clearMvFor(t); closeModal(); } },
     { text: '仅绑定（在线）', fn: () => doBind(false) },
     { text: '绑定并缓存', cls: 'primary', fn: () => doBind(true) }]);
  $$('.mv-pick-tab').forEach(b => b.onclick = () => { tab = b.dataset.tab; showTab(); });
  showTab();
}
function clearMvFor(t) {
  if (!t || !mvBound(t)) { toast('该曲目未绑定 MV', 'info'); return; }
  ['mvType', 'mvId', 'mvInput', 'mvName', 'mvPath', 'mvUrl', 'mvCover', 'mvArtist', 'mvSize', 'mvQuality'].forEach(k => delete t[k]);
  save(true); renderMv(); renderLibrary();
  if (currentTrack() && currentTrack().id === t.id) applyMv(true);
  toast('已移除 MV 绑定（缓存文件未删除）', 'ok');
  addLog('info', `移除「${t.name}」的 MV 绑定`);
}

/* ---------- MV 页渲染 ---------- */
function renderMvStats() {
  const box = $('#mvStatCard'); if (!box) return;
  const all = state.library.length;
  const bound = state.library.filter(mvBound).length;
  const cached = state.library.filter(t => t.mvPath).length;
  const needCache = state.library.filter(t => isCacheableMv(t) && !t.mvPath).length;
  const size = state.library.reduce((a, t) => a + (+t.mvSize || 0), 0);
  box.innerHTML = `<div class="card-head"><h3>MV 概况</h3></div>
    <div class="kv"><span>已绑定 MV</span><b>${bound} / ${all} 首</b></div>
    <div class="kv"><span>已缓存到本地</span><b>${cached} 首</b></div>
    <div class="kv"><span>待提前缓存</span><b>${needCache} 首</b></div>
    <div class="kv"><span>缓存体积</span><b>${(size / 1048576).toFixed(1)} MB</b></div>
    <div class="kv"><span>全局默认音源</span><b>${globalMvAudioSource() === 'video' ? 'MV 视频声音' : '原音乐声音'}</b></div>
    <div class="kv"><span>单曲单独设置</span><b>${state.library.filter(t => mvAudioModeOf(t) !== 'default').length} 首</b></div>
    <div class="kv"><span>节目展示</span><b style="color:${state.settings.showMv ? 'var(--ok)' : 'var(--muted)'}">${state.settings.showMv ? '开启' : '关闭'}</b></div>`;
}
function renderMv() {
  const kw = ($('#mvSearchInput').value || '').toLowerCase().trim();
  const list = state.library.filter(t => !kw || (t.name + t.artist).toLowerCase().includes(kw));
  $('#mvEmpty').hidden = state.library.length > 0;
  $('#mvBody').innerHTML = list.map((t, i) => {
    const st = mvStatus(t);
    const src = (state.settings.showCover ? (t.mvCover ? String(t.mvCover).replace(/^http:\/\//, 'https://') : coverSrc(t)) : '');
    const thumb = src ? `<img class="mv-thumb" src="${esc(src)}" alt="" onerror="this.style.opacity='.2'">` : '<span class="mv-thumb mv-thumb-empty">♫</span>';
    const typeTag = t.mvType === 'local' ? '<span class="tag track">本地视频</span>'
      : t.mvType === 'netease' ? '<span class="tag netease">网易云 MV</span>'
      : t.mvType === 'bilibili' ? '<span class="tag event">B 站视频</span>'
      : (t.mvType === 'direct' || t.mvType === 'url') ? '<span class="tag event">视频直链</span>' : '<span class="tag gray">—</span>';
    return `<tr data-mvrow="${t.id}">
      <td class="mono">${String(i + 1).padStart(2, '0')}</td>
      <td><div class="mv-name-cell">${thumb}<div style="min-width:0"><div class="cell-title">${esc(t.name)}</div><div class="cell-sub">${esc(t.mvName || (t.mvPath || '').split(/[\\/]/).pop() || '未绑定 MV')}</div></div></div></td>
      <td>${esc(t.artist)}</td><td>${typeTag}</td>
      <td><span class="tag ${st.cls}">${st.label}</span></td>
      <td><select class="inp sel mv-audio-sel" data-mvaudio="${t.id}" title="单独设置该曲目的 MV 声音模式">
        <option value="default" ${mvAudioModeOf(t) === 'default' ? 'selected' : ''}>跟随全局</option>
        <option value="music" ${mvAudioModeOf(t) === 'music' ? 'selected' : ''}>🔊 歌曲声音</option>
        <option value="video" ${mvAudioModeOf(t) === 'video' ? 'selected' : ''}>🎬 视频声音</option></select></td>
      <td><div class="row-acts">
        <button class="mini-btn go" data-mvplay="${t.id}" title="播放该曲目">▶</button>
        <button class="mini-btn" data-mvpick="${t.id}" title="选择 / 更换 MV">🎬</button>
        <button class="mini-btn" data-mvcache="${t.id}" title="提前缓存 MV" ${(!isCacheableMv(t) || t.mvPath) ? 'disabled' : ''}>⬇</button>
        <button class="mini-btn del" data-mvdel="${t.id}" title="移除 MV 绑定">✕</button>
      </div></td></tr>`;
  }).join('');
  $$('[data-mvplay]').forEach(b => b.onclick = () => playTrackById(b.dataset.mvplay));
  $$('[data-mvpick]').forEach(b => b.onclick = () => pickMvModal(b.dataset.mvpick));
  $$('[data-mvcache]').forEach(b => b.onclick = () => { const t = state.library.find(x => x.id === b.dataset.mvcache); if (t) cacheMvFor(t); });
  $$('[data-mvdel]').forEach(b => b.onclick = () => { const t = state.library.find(x => x.id === b.dataset.mvdel); if (t) clearMvFor(t); });
  $$('[data-mvaudio]').forEach(el => el.onchange = () => setTrackMvAudioMode(el.dataset.mvaudio, el.value));
  renderMvStats();
}

/* ================= 渲染 ================= */
function renderAll() {
  $('#projectName').textContent = state.projectName;
  $('#showStartTime').value = state.showStartTime;
  $('#eventsMaster').checked = !!state.eventsMaster;
  renderLibrary(); renderCues(); renderEvents(); renderHotkeys(); renderSettings();
  renderLog(); renderLiveBits(); renderStats(); registerHotkeys(); renderMv();
  updateNowCover(currentTrack()); renderLyricUI();
}
function renderStats() {
  const cues = state.cues, total = cues.reduce((a, c) => a + (+c.duration || 0), 0);
  $('#statTracks').textContent = state.library.length;
  $('#statCues').textContent = cues.length;
  $('#statDuration').textContent = mmss(total);
  $('#navBadgeLib').textContent = state.library.length || '';
  $('#navBadgeCues').textContent = cues.length || '';
  $('#navBadgeEvents').textContent = state.events.filter(e => e.enabled).length || '';
  $('#navBadgeKeys').textContent = state.hotkeys.filter(h => h.enabled).length || '';
  $('#navBadgeLog').textContent = state.logs.length || '';
  $('#stHotkeys').textContent = `${state.hotkeys.filter(h => h.enabled && h._ok).length} 条已注册`;
  $('#stEvents').textContent = `${state.events.filter(e => e.enabled).length} 条启用`;
  const di = defaultInterlude();
  $('#stInterlude').textContent = di ? di.name + (state.interludes.length > 1 ? ` 等 ${state.interludes.length} 首` : '') : '未设置';
  $('#stAutoNext').textContent = state.settings.autoNext ? '开启' : '关闭';
  $('#liveModePill').textContent = state.settings.timelineMode ? '时间表自动模式' : '手动模式';
  $('#liveModePill').className = 'pill' + (state.settings.timelineMode ? ' live' : '');
}
function renderLiveBits() {
  const i = state.cues.findIndex(c => c.id === state.currentCueId);
  $('#nowIndex').textContent = i >= 0 ? `${i+1} / ${state.cues.length}` : `— / ${state.cues.length}`;
  renderNowCard();
  $('#spState').textContent = livePhase.kind === 'interlude' ? (intPausedByUser ? '间奏暂停' : '间奏中')
    : livePhase.kind === 'event' ? '事件执行'
    : (stageOpenState ? '投屏中' : (mainAudio.paused ? '待机' : '播放中'));
  renderUpcoming(); renderQuick();
}
function renderUpcoming() {
  const i = state.cues.findIndex(c => c.id === state.currentCueId);
  const list = state.cues.slice(Math.max(0, i + 1), Math.max(0, i + 1) + 6);
  $('#upcoming').innerHTML = list.length ? list.map((c, k) => `
    <div class="up-item"><span class="up-num">${String(i + 2 + k).padStart(2,'0')}</span>
      <div class="up-info"><div class="up-title">${esc(c.name)}</div><div class="up-time">${esc(c.time)} · ${c.duration ? mmss(c.duration) : '手动'}</div></div>
      <span class="up-tag">${c.type === 'track' ? '曲目' : c.type === 'interlude' ? '间奏' : '事件'}</span></div>`).join('')
    : '<div class="hint" style="text-align:center;padding:14px">没有后续 Cue</div>';
}
function renderQuick() {
  const q = state.events.filter(e => e.quick && e.enabled).slice(0, 12);
  $('#quickList').innerHTML = q.length ? q.map(e => `<button class="quick-item" data-quick="${e.id}"><span class="qi">${e.action === 'open' || e.action === 'command' ? '⚡' : e.action === 'interlude' ? '🎙' : '▶'}</span><span>${esc(e.note || ACTIONS[e.action]?.label || e.action)}</span></button>`).join('')
    : '<div class="quick-empty">在「定时事件」中勾选「显示为快捷动作」，即可在这里一键执行</div>';
  $$('[data-quick]').forEach(b => b.onclick = () => { const e = state.events.find(x => x.id === b.dataset.quick); if (e) executeAction(e, '快捷动作：' + (e.note || e.action)); });
}
function renderCues() {
  const body = $('#cueBody');
  $('#cueEmpty').hidden = state.cues.length > 0;
  body.innerHTML = state.cues.map((c, i) => {
    const cur = c.id === state.currentCueId;
    const tag = c.type === 'track' ? '<span class="tag track">曲目</span>' : c.type === 'interlude' ? '<span class="tag interlude">间奏</span>' : '<span class="tag event">事件</span>';
    const it = c.type === 'interlude' ? (interludeById(c.interludeId) || defaultInterlude()) : null;
    const sub = c.type === 'track' ? esc(c.artist || '') : c.type === 'event' ? esc(ACTIONS[c.action]?.label || c.action) + (c.target ? ' · ' + esc(String(c.target).split(/[\\/]/).pop()) : '') : (it ? esc(it.name + ' · ' + intTrimLabel(it)) : '默认间奏 BGM');
    const sel = cueSelected.has(c.id);
    return `<tr draggable="true" data-cue="${c.id}" class="${cur ? 'current' : ''}${sel ? ' selected' : ''}">
      <td class="mono">${String(i+1).padStart(2,'0')}</td>
      <td class="chk-cell"><input type="checkbox" class="cue-check" data-cuecheck="${c.id}" ${sel ? 'checked' : ''} title="选中以批量操作"></td>
      <td><input class="time-input" data-cuetime="${c.id}" value="${esc(c.time)}"></td>
      <td>${tag}</td>
      <td><div class="cell-title">${esc(c.name)} ${c.mvMode === 'hide' ? '<span class="tag gray">MV 关</span>' : c.mvMode === 'show' ? '<span class="tag accent">MV 开</span>' : ''}</div><div class="cell-sub">${sub}</div></td>
      <td class="mono">${c.duration ? mmss(c.duration) : '—'}</td>
      <td>${c.trigger === 'auto' ? '<span class="tag accent">到点自动</span>' : '<span class="tag gray">手动</span>'}</td>
      <td>${cur ? '<span class="tag accent">● 当前</span>' : (c._fired ? '<span class="tag gray">已触发</span>' : '<span class="tag gray">等待</span>')}</td>
      <td><div class="row-acts">
        <button class="mini-btn go" data-cueplay="${c.id}" title="立即执行">▶</button>
        <button class="mini-btn" data-cueup="${c.id}" title="上移">↑</button>
        <button class="mini-btn" data-cuedown="${c.id}" title="下移">↓</button>
        <button class="mini-btn" data-cueedit="${c.id}" title="编辑">✎</button>
        <button class="mini-btn del" data-cuedel="${c.id}" title="删除">✕</button>
      </div></td></tr>`;
  }).join('');
  $$('.cue-check').forEach(c => c.onchange = () => {
    if (c.checked) cueSelected.add(c.dataset.cuecheck); else cueSelected.delete(c.dataset.cuecheck);
    c.closest('tr').classList.toggle('selected', c.checked);
    syncCueBulkBar();
  });
  $$('[data-cueplay]').forEach(b => b.onclick = () => playCue(b.dataset.cueplay));
  $$('[data-cueup]').forEach(b => b.onclick = () => moveCue(b.dataset.cueup, -1));
  $$('[data-cuedown]').forEach(b => b.onclick = () => moveCue(b.dataset.cuedown, 1));
  $$('[data-cueedit]').forEach(b => b.onclick = () => editCue(b.dataset.cueedit));
  $$('[data-cuedel]').forEach(b => b.onclick = () => { state.cues = state.cues.filter(c => c.id !== b.dataset.cuedel); reschedule(); });
  $$('[data-cuetime]').forEach(inp => inp.onchange = () => {
    const c = state.cues.find(x => x.id === inp.dataset.cuetime);
    if (c) { c.time = inp.value.trim() || c.time; save(); renderCues(); }
  });
  $$('[data-cue]').forEach(tr => {
    tr.ondblclick = (e) => { if (!e.target.closest('button,input')) playCue(tr.dataset.cue); };
    tr.ondragstart = () => { window._dragCue = tr.dataset.cue; tr.classList.add('dragging'); };
    tr.ondragend = () => { tr.classList.remove('dragging'); $$('[data-cue]').forEach(x => x.classList.remove('dragover')); };
    tr.ondragover = (e) => { e.preventDefault(); tr.classList.add('dragover'); };
    tr.ondragleave = () => tr.classList.remove('dragover');
    tr.ondrop = (e) => {
      e.preventDefault(); tr.classList.remove('dragover');
      const from = state.cues.findIndex(c => c.id === window._dragCue), to = state.cues.findIndex(c => c.id === tr.dataset.cue);
      if (from < 0 || to < 0 || from === to) return;
      const [m] = state.cues.splice(from, 1); state.cues.splice(to, 0, m); reschedule();
    };
  });
  const total = state.cues.reduce((a, c) => a + (+c.duration || 0), 0);
  const end = toSec(state.showStartTime) + total;
  $('#cueSummary').innerHTML = `<span>曲目 <b>${state.cues.filter(c=>c.type==='track').length}</b></span>
    <span>间奏 <b>${state.cues.filter(c=>c.type==='interlude').length}</b></span>
    <span>事件 <b>${state.cues.filter(c=>c.type==='event').length}</b></span>
    <span>节目总时长 <b>${secToStr(total)}</b></span>
    <span>预计结束 <b>${secToStr(end)}</b></span>
    <span style="color:var(--muted)">提示：拖拽行可排序，双击立即执行，时间为 0 的 Cue 不占用排程时长</span>`;
  syncCueBulkBar();
}
function syncCueBulkBar() {
  const boxes = $$('.cue-check');
  const all = $('#cueCheckAll');
  if (all) {
    all.checked = boxes.length > 0 && boxes.every(c => c.checked);
    all.indeterminate = boxes.some(c => c.checked) && !all.checked;
  }
  const n = cueSelected.size;
  const cnt = $('#cueSelCount'); if (cnt) cnt.textContent = n;
  const bar = $('#cueBulkBar'); if (bar) bar.classList.toggle('active', n > 0);
  $$('[data-cue-bulk-need]').forEach(b => b.disabled = n === 0);
}
function selectAllCues(on) {
  state.cues.forEach(c => on ? cueSelected.add(c.id) : cueSelected.delete(c.id));
  renderCues();
}
function clearCueSelection() { cueSelected.clear(); renderCues(); }
function bulkCueDelete() {
  const ids = new Set(state.cues.filter(c => cueSelected.has(c.id)).map(c => c.id));
  if (!ids.size) return;
  confirmModal('批量删除 Cue', `确定删除选中的 ${ids.size} 条 Cue 吗？曲库不会受影响。`, () => {
    state.cues = state.cues.filter(c => !ids.has(c.id));
    if (state.currentCueId && ids.has(state.currentCueId)) { state.currentCueId = null; clearCueAdvance(); }
    cueSelected.clear(); save(); renderAll(); toast(`已删除 ${ids.size} 条 Cue`, 'ok');
  });
}
function bulkCueTrigger(mode) {
  const ids = new Set(state.cues.filter(c => cueSelected.has(c.id)).map(c => c.id));
  if (!ids.size) return;
  state.cues.forEach(c => { if (ids.has(c.id)) c.trigger = mode; });
  save(); renderCues();
  toast(`已把 ${ids.size} 条 Cue 设为「${mode === 'auto' ? '到点自动' : '手动'}」`, 'ok');
}
function filteredLibrary() {
  const kw = ($('#libSearch').value || '').toLowerCase().trim();
  const f = $('#libFilter').value;
  return state.library.filter(t => (f === 'all' || t.source === f) && (!kw || (t.name + t.artist).toLowerCase().includes(kw)));
}
function renderLibrary() {
  const list = filteredLibrary();
  $('#libEmpty').hidden = state.library.length > 0;
  $('#libBody').innerHTML = list.map((t, i) => {
    const ready = !!t.path, st = ready ? (t.source === 'netease' ? '<span class="tag local">已缓存</span>' : '<span class="tag local">就绪</span>') : '<span class="tag gray">需缓存/绑定</span>';
    const cs = coverSrc(t);
    const thumb = cs ? `<img class="cover-thumb" src="${esc(cs)}" alt="" onerror="this.style.opacity='.15'">` : '<span class="cover-thumb cover-thumb-empty"></span>';
    const sel = libSelected.has(t.id);
    return `<tr data-lib="${t.id}" class="${sel ? 'selected' : ''}">
      <td class="mono">${String(i+1).padStart(2,'0')}</td>
      <td class="chk-cell"><input type="checkbox" class="lib-check" data-libcheck="${t.id}" ${sel ? 'checked' : ''} title="选中以批量操作"></td>
      <td><div class="lib-name">${thumb}<div><div class="cell-title">${esc(t.name)}</div><div class="cell-sub">${t.path ? esc(t.path.split(/[\\/]/).pop()) : (t.neId ? '网易云 ID ' + esc(t.neId) : '')}</div></div></div></td>
      <td>${esc(t.artist)}</td><td class="mono">${t.duration ? mmss(t.duration) : '--:--'}</td>
      <td>${t.source === 'netease' ? '<span class="tag netease">网易云</span>' : '<span class="tag track">本地</span>'} ${vipTag(t)}</td>
      <td>${qualityTag(t)}</td>
      <td>${st}</td>
      <td><div class="row-acts">
        <button class="mini-btn go" data-libplay="${t.id}" title="试听">▶</button>
        <button class="mini-btn" data-libcue="${t.id}" title="加入时间表">＋表</button>
        <button class="mini-btn" data-libbind="${t.id}" title="绑定/缓存音频文件">📎</button>
        <button class="mini-btn del" data-libdel="${t.id}" title="删除">✕</button>
      </div></td></tr>`;
  }).join('');
  $$('[data-libplay]').forEach(b => b.onclick = () => playTrackById(b.dataset.libplay));
  $$('[data-libcue]').forEach(b => b.onclick = () => addTracksToCues([b.dataset.libcue]));
  $$('[data-libbind]').forEach(b => b.onclick = () => bindFile(b.dataset.libbind));
  $$('[data-libdel]').forEach(b => b.onclick = () => {
    const id = b.dataset.libdel;
    state.library = state.library.filter(t => t.id !== id);
    state.cues = state.cues.filter(c => c.trackId !== id);
    libSelected.delete(id);
    save(); renderAll();
  });
  $$('.lib-check').forEach(c => c.onchange = () => {
    if (c.checked) libSelected.add(c.dataset.libcheck); else libSelected.delete(c.dataset.libcheck);
    c.closest('tr').classList.toggle('selected', c.checked);
    syncLibBulkBar();
  });
  syncLibBulkBar();
}
function syncLibBulkBar() {
  const boxes = $$('.lib-check');
  const all = $('#libCheckAll');
  if (all) {
    all.checked = boxes.length > 0 && boxes.every(c => c.checked);
    all.indeterminate = boxes.some(c => c.checked) && !all.checked;
  }
  const n = libSelected.size;
  const cnt = $('#libSelCount'); if (cnt) cnt.textContent = n;
  const bar = $('#libBulkBar'); if (bar) bar.classList.toggle('active', n > 0);
  $$('[data-bulk-need]').forEach(b => b.disabled = n === 0);
}
function selectedTracks() { return state.library.filter(t => libSelected.has(t.id)); }
function selectAllLib(on) {
  filteredLibrary().forEach(t => on ? libSelected.add(t.id) : libSelected.delete(t.id));
  renderLibrary();
}
function invertLibSelection() {
  filteredLibrary().forEach(t => libSelected.has(t.id) ? libSelected.delete(t.id) : libSelected.add(t.id));
  renderLibrary();
}
function clearLibSelection() { libSelected.clear(); renderLibrary(); }
function bulkAddToCues() {
  const ids = selectedTracks().map(t => t.id);
  if (ids.length) addTracksToCues(ids);
}
function bulkRemove() {
  const ids = new Set(selectedTracks().map(t => t.id));
  if (!ids.size) return;
  confirmModal('批量移除曲目', `确定从曲库移除选中的 ${ids.size} 首吗？时间表中引用这些曲目的 Cue 也会一并删除（音频文件本身不会被删除）。`, () => {
    state.library = state.library.filter(t => !ids.has(t.id));
    state.cues = state.cues.filter(c => !c.trackId || !ids.has(c.trackId));
    libSelected.clear(); save(true); renderAll(); toast(`已移除 ${ids.size} 首`, 'ok');
    addLog('ok', `批量移除 ${ids.size} 首曲目`);
  });
}
function bulkSetQuality(level, redownload) {
  const items = selectedTracks();
  if (!items.length) return;
  items.forEach(t => { t.quality = level; });
  if (redownload) {
    const ne = items.filter(t => t.source === 'netease');
    if (!ne.length) { toast('选中项中没有网易云曲目，音质设置已保存', 'info'); save(true); renderLibrary(); return; }
    ne.forEach(t => { t.path = ''; t.bitrate = 0; t.size = 0; });
    save(true); renderLibrary();
    batchCache(ne);
  } else {
    save(true); renderLibrary();
    toast(`已为 ${items.length} 首设定音质：${qualityName(level)}（下次缓存时生效）`, 'ok');
  }
}
function bulkRecache() {
  const items = selectedTracks().filter(t => t.source === 'netease');
  if (!items.length) { toast('选中项中没有网易云曲目', 'err'); return; }
  items.forEach(t => { t.path = ''; t.bitrate = 0; t.size = 0; });
  save(true); renderLibrary(); batchCache(items);
}
async function bindFile(id) {
  const t = state.library.find(x => x.id === id);
  if (!t) return;
  if (t.source === 'netease' && !t.path) {
    if (isVip(t) && !hasAccount()) {
      toast('该曲为会员专属且未登录账号，请选择一个本地音频文件绑定', 'err');
    } else {
      const r = await A.neDownload(dlOpts(t));
      if (r.ok) { t.path = r.path; applyExtras(t, r); save(true); renderLibrary(); toast('缓存成功', 'ok'); return; }
      await handleUnplayable(t, r.error || '缓存失败，请选择本地文件绑定', { vip: r.reason === 'vip' });
    }
  }
  const p = await A.pickAudio(false);
  if (!p || !p[0]) return;
  t.path = savePath(p[0]);
  t.bitrate = 0; t.size = 0;
  const info = await A.audioInfo(t.path);
  if (info.ok && info.bitrate) { t.bitrate = info.bitrate; t.size = info.size; }
  if (!t.duration) t.duration = await probeDuration(p[0]);
  save(true); renderLibrary(); toast('已绑定本地文件', 'ok');
}
function renderEvents() {
  $('#eventEmpty').hidden = state.events.length > 0;
  $('#eventBody').innerHTML = state.events.map(e => {
    const tg = e.action === 'playTrack' ? (state.library.find(t => t.id === e.target)?.name || '（曲目已删除）')
      : e.action === 'setCue' ? (state.cues.find(c => c.id === e.target)?.name || '（Cue 已删除）') : esc(e.target || '—');
    return `<tr><td><input type="checkbox" data-even="${e.id}" ${e.enabled ? 'checked' : ''} style="accent-color:var(--accent)"></td>
      <td class="mono">${esc(e.time)}${isRelative(e.time) ? '<div class="cell-sub">相对开始时间</div>' : ''}</td>
      <td><span class="tag event">${esc(ACTIONS[e.action]?.label || e.action)}</span></td>
      <td><div class="cell-title">${tg}</div><div class="cell-sub">${esc(e.note || '')}</div></td>
      <td>${e.repeat === 'daily' ? '<span class="tag accent">每天</span>' : '<span class="tag gray">仅一次</span>'}</td>
      <td class="mono" style="font-size:11px">${esc(e.lastFired || '—')}</td>
      <td><div class="row-acts"><button class="mini-btn go" data-everun="${e.id}" title="立即执行">▶</button>
        <button class="mini-btn" data-eveedit="${e.id}">✎</button><button class="mini-btn del" data-evedel="${e.id}">✕</button></div></td></tr>`;
  }).join('');
  $$('[data-even]').forEach(c => c.onchange = () => { const e = state.events.find(x => x.id === c.dataset.even); if (e) { e.enabled = c.checked; save(); renderStats(); renderQuick(); } });
  $$('[data-everun]').forEach(b => b.onclick = () => { const e = state.events.find(x => x.id === b.dataset.everun); if (e) executeAction(e, '手动执行定时事件'); });
  $$('[data-eveedit]').forEach(b => b.onclick = () => editEvent(b.dataset.eveedit));
  $$('[data-evedel]').forEach(b => b.onclick = () => { state.events = state.events.filter(e => e.id !== b.dataset.evedel); save(); renderEvents(); renderQuick(); renderStats(); });
}
function renderHotkeys() {
  $('#hotkeyEmpty').hidden = state.hotkeys.length > 0;
  $('#hotkeyBody').innerHTML = state.hotkeys.map(h => {
    const tg = h.action === 'playTrack' ? (state.library.find(t => t.id === h.target)?.name || '（曲目已删除）')
      : h.action === 'setCue' ? (state.cues.find(c => c.id === h.target)?.name || '（Cue 已删除）') : esc(h.target || '—');
    return `<tr><td><input type="checkbox" data-hken="${h.id}" ${h.enabled ? 'checked' : ''} style="accent-color:var(--accent)"></td>
      <td><code style="font-size:12px">${esc(h.acc)}</code></td>
      <td><span class="tag track">${esc(ACTIONS[h.action]?.label || h.action)}</span></td>
      <td><div class="cell-title">${tg}</div><div class="cell-sub">${esc(h.note || '')}</div></td>
      <td>${h.enabled ? (h._ok ? '<span class="tag local">已注册</span>' : '<span class="tag gray">冲突/无效</span>') : '<span class="tag gray">停用</span>'}</td>
      <td><div class="row-acts"><button class="mini-btn" data-hkedit="${h.id}">✎</button><button class="mini-btn del" data-hkdel="${h.id}">✕</button></div></td></tr>`;
  }).join('');
  $$('[data-hken]').forEach(c => c.onchange = () => { const h = state.hotkeys.find(x => x.id === c.dataset.hken); if (h) { h.enabled = c.checked; save(); registerHotkeys(); } });
  $$('[data-hkedit]').forEach(b => b.onclick = () => editHotkey(b.dataset.hkedit));
  $$('[data-hkdel]').forEach(b => b.onclick = () => { state.hotkeys = state.hotkeys.filter(h => h.id !== b.dataset.hkdel); save(); registerHotkeys(); });
  const ok = state.hotkeys.filter(h => h.enabled && h._ok).length;
  $('#hotkeyStatus').textContent = `${ok} / ${state.hotkeys.filter(h=>h.enabled).length} 条全局快捷键生效中`;
}
async function registerHotkeys() {
  const res = await A.registerHotkeys(state.hotkeys.map(h => ({ id: h.id, acc: h.acc, enabled: h.enabled })));
  res.forEach((r, i) => { if (state.hotkeys[i]) state.hotkeys[i]._ok = !!r.ok; });
  renderHotkeys(); renderStats();
  const bad = res.filter(r => r.ok === false && !r.reason.includes('未启用'));
  if (bad.length) addLog('warn', '快捷键注册冲突：' + bad.map(b => b.acc).join(', '));
}
A.onHotkey(d => {
  const h = state.hotkeys.find(x => x.id === d.id);
  if (h) { executeAction(h, `快捷键 ${d.acc} 触发`); toast(`${d.acc} → ${h.note || ACTIONS[h.action]?.label}`, 'info'); }
});
function renderSettings() {
  const s = state.settings;
  $('#setInterludeSec').value = s.interludeSec;
  $('#setAutoInterlude').checked = s.autoInterlude; $('#setInterludeVol').value = s.interludeVol; $('#setInterludeVolVal').textContent = s.interludeVol;
  $('#setInterludeMainBehavior').value = s.interludeMainBehavior;
  $('#setInterludeEndAction').value = s.interludeEndAction || 'next';
  renderInterludeLibrary();
  $('#setUnplayableAction').value = s.unplayableAction || 'notify';
  $('#setImportQuality').value = s.importQuality || 'default';
  $('#neImportQuality').value = s.importQuality || 'default';
  const qh = $('#neQualityHint'); if (qh) qh.textContent = '导入音质：' + qualityName(importLevel());
  $('#setMainVol').value = s.mainVol; $('#setMainVolVal').textContent = s.mainVol;
  $('#setFade').value = s.fade; $('#setAutoNext').checked = s.autoNext; $('#setTimelineMode').checked = s.timelineMode;
  $('#setCookie').value = s.cookie; $('#setQuality').value = s.quality;
  $('#setTheme').value = s.theme; $('#setCloseTray').value = s.closeToTray ? 'tray' : 'quit';
  $('#setProjectName').value = state.projectName;
  $('#setDownloadCover').checked = !!s.downloadCover;
  $('#setShowCover').checked = !!s.showCover;
  document.body.classList.toggle('hide-cover', !s.showCover);
  $('#setStageFullscreen').checked = !!s.stageFullscreen;
  $('#setStageOnTop').checked = !!s.stageOnTop;
  $('#setStageCover').checked = !!s.stageShowCover;
  $('#setLyricSize').value = s.lyricSize; $('#setLyricSizeVal').textContent = s.lyricSize;
  $('#setLyricOffset').value = s.lyricOffset;
  $('#setLyricTrans').checked = !!s.lyricTrans;
  $('#setAutoLyric').checked = !!s.autoLyric;
  applyStageStyleUI();
  document.body.classList.toggle('light', s.theme === 'light');
  $('#btnAlwaysTop').classList.toggle('on', s.alwaysOnTop);
  $('#volMain').value = s.mainVol; $('#volMainVal').textContent = s.mainVol;
  $('#volInt').value = s.interludeVol; $('#volIntVal').textContent = s.interludeVol;
  if (!fadeTimer) mainAudio.volume = mainAudioTargetVolume();   // 淡入/淡出进行中不打断
  intAudio.volume = s.interludeVol / 100;
  // MV 设置
  $('#setShowMv').checked = !!s.showMv;
  $('#setShowMvSettings').checked = !!s.showMv;
  renderMvAudioUI();
  $('#setMvLoop').checked = s.mvLoop !== false;
  $('#setMvQuality').value = s.mvQuality || '720';
  $('#setMvWindowAuto').checked = !!s.mvWindowAuto;
  $('#setMvCloseOnCue').checked = !!s.mvCloseOnCue;
  $('#setMvCloseOnCueSettings').checked = !!s.mvCloseOnCue;
  $('#setMvStageFullscreen').checked = !!s.mvStageFullscreen;
  $('#setMvStageOnTop').checked = !!s.mvStageOnTop;
  $('#btnToggleMv').textContent = '🎬 节目 MV：' + (s.showMv ? '开' : '关');
  mvVideo.muted = mvVideoSoundOwner() !== 'console'; mvVideo.loop = s.mvLoop !== false;
}
function renderLog() {
  $('#logList').innerHTML = state.logs.map(l => `<div class="log-line"><span class="log-time">${esc(l.t)}</span><span class="log-type ${esc(l.type)}">${esc(l.type.toUpperCase())}</span><span class="log-msg">${esc(l.msg)}</span></div>`).join('') || '<div class="empty">暂无日志</div>';
}

/* ================= 关于软件 ================= */
// 本页所有文案集中在这里，后续改版本说明、功能清单、致谢只需编辑此常量。
const ABOUT_INFO = {
  name: 'CueDeck',
  tagline: '节目切歌台',
  repo: 'https://github.com/ZhuyueMoonlight/CueDeck',
  repoLabel: 'ZhuyueMoonlight/CueDeck',
  author: 'Neal',
  qq: '3970754622',
  maker: 'WorkBuddy',
  description: '面向演出、晚会、广播与活动现场的一体化音乐切播控制台。把曲库、时间表、定时事件、快捷键、间奏 BGM、屏幕歌词与 MV 投屏收进同一个窗口，让一场节目的声音与画面按计划走完。',
  features: [
    { t: '曲库与歌单', d: '网易云搜索 / 歌单导入、本地文件与文件夹导入、音质选择、会员标签、批量缓存与批量操作' },
    { t: '节目时间表', d: '按时间轴展示和编辑 Cue，支持曲目 / 间奏 / 事件三类、拖拽排序、自动排程与到点自动模式' },
    { t: '现场控制台', d: '播放 / 暂停 / 停止 / 淡出、上下曲切换、音量与进度、快捷动作、系统状态与倒计时' },
    { t: '定时事件与快捷键', d: '到点触发播放暂停、打开文件或快捷方式、执行命令；全局快捷键可直接播放指定曲目' },
    { t: '默认间奏 BGM', d: '每两首音乐之间循环播放主持人讲话背景音，可从曲库选曲、设置 A-B 循环范围与结束行为' },
    { t: '屏幕歌词与封面', d: '独立投屏窗口显示逐行滚动歌词、翻译与封面，支持字号、偏移、置顶与全屏' },
    { t: 'MV 播放与投屏', d: '网易云 MV、B 站链接、视频直链或本地视频，提前缓存、节目级与 Cue 级展示开关、音源切换' },
    { t: '便携化数据', d: '工程、缓存、封面、歌词、MV 全部保存在应用目录 data/ 下，整包拷贝即可换设备继续用' }
  ],
  stack: ['Electron 33', 'Node.js', '原生 HTML / CSS / JavaScript', 'HTMLAudioElement / HTMLVideoElement', '网易云音乐 Web API', 'Bilibili Web API'],
  notes: [
    '本软件由 Neal 使用 WorkBuddy 制作，QQ: 3970754622；GitHub 原站：<a href="https://github.com/ZhuyueMoonlight/CueDeck" target="_blank" rel="noopener">https://github.com/ZhuyueMoonlight/CueDeck</a>。',
    '网易云不提供公开的音乐播放 API：软件解析歌曲与歌单元数据，并尝试取得直链缓存到本地播放；VIP / 版权受限曲目需要账号 Cookie 或手动绑定本地音频文件。',
    'MV 在线直链带过期时间与防盗链（B 站 CDN 需要 Referer），正式演出建议用「提前缓存」把 MV 下载到 <code>data/mv-cache/</code>。',
    '音源切换为「MV 视频声音」时，原音乐会被静音但仍在后台播放，用于驱动 MV 画面与歌词进度同步。',
    '本页内容集中在 <code>src/app.js</code> 的 <code>ABOUT_INFO</code>，配合侧边栏「关于软件」入口，方便后续维护与发布时更新说明。'
  ],
  license: 'MIT'
};
async function renderAbout() {
  const box = $('#aboutBody');
  if (!box) return;
  let info = { version: '1.0.0', electron: '33.4.11', platform: 'win32' };
  let paths = { dataDir: APP_ROOT, app: APP_ROOT };
  try { info = await A.info(); } catch (e) {}
  try { paths = await A.paths(); } catch (e) {}
  const A_ = ABOUT_INFO;
  box.innerHTML = `
    <div class="about-col">
      <div class="card about-card">
        <div class="about-logo"><div class="brand-mark">▶</div><div><b>${esc(A_.name)}</b><span>${esc(A_.tagline)}</span></div></div>
        <div class="about-desc">${esc(A_.description)}</div>
        <div class="kv"><span>软件版本</span><b>v${esc(info.version)}</b></div>
        <div class="kv"><span>Electron</span><b>${esc(info.electron)}</b></div>
        <div class="kv"><span>运行平台</span><b>${esc(info.platform === 'win32' ? 'Windows x64' : info.platform)}</b></div>
        <div class="kv"><span>开源许可</span><b>${esc(A_.license)}</b></div>
        <div class="note-box slim">数据目录：<code>${esc(paths.dataDir || APP_ROOT)}</code></div>
      </div>
      <div class="card about-card">
        <h3>📁 快捷入口</h3>
        <div class="form-row"><button class="btn" id="btnAboutOpenData">打开 data 目录</button><button class="btn ghost" id="btnAboutOpenRoot">打开应用目录</button></div>
        <div class="note-box slim">工程文件 <code>cuedeck-data.json</code> 可直接备份或随整包迁移。</div>
      </div>
      <div class="card about-card">
        <h3>🌐 GitHub 原站</h3>
        <div class="kv"><span>仓库</span><b><a href="${esc(A_.repo)}" target="_blank" rel="noopener">${esc(A_.repoLabel)}</a></b></div>
        <div class="kv"><span>制作</span><b>${esc(A_.author)} · QQ ${esc(A_.qq)}</b></div>
        <div class="kv"><span>工具</span><b>${esc(A_.maker)}</b></div>
        <div class="form-row" style="margin-top:12px"><button class="btn" id="btnAboutGithub">打开 GitHub 原站</button><button class="btn ghost" id="btnAboutCopyRepo">复制链接</button></div>
        <div class="note-box slim">README、使用说明与许可证见仓库；问题与建议欢迎在原站提 Issue。</div>
      </div>
    </div>
    <div class="about-col">
      <div class="card about-card">
        <h3>✨ 功能清单</h3>
        <div class="about-feats">${A_.features.map(f => `<div class="about-feat"><b>${esc(f.t)}</b><span>${esc(f.d)}</span></div>`).join('')}</div>
      </div>
      <div class="card about-card">
        <h3>🛠 技术构成</h3>
        <ul class="about-list">${A_.stack.map(s => `<li>${esc(s)}</li>`).join('')}</ul>
      </div>
      <div class="card about-card">
        <h3>📌 使用与发布须知</h3>
        <ul class="about-list">${A_.notes.map(n => `<li>${n}</li>`).join('')}</ul>
        <div class="note-box slim">仅供个人学习与自用演出调度；请遵守相关音乐与视频平台的服务条款，尊重作品版权。</div>
      </div>
    </div>`;
  const open = async p => { const q = await A.paths(); A.run({ type: 'file', target: p === 'root' ? q.app : q.dataDir }); };
  $('#btnAboutOpenData').onclick = () => open('data');
  $('#btnAboutOpenRoot').onclick = () => open('root');
  const gh = $('#btnAboutGithub');
  if (gh) gh.onclick = () => A.run({ type: 'url', target: A_.repo });
  const cp = $('#btnAboutCopyRepo');
  if (cp) cp.onclick = async () => {
    try {
      await navigator.clipboard.writeText(A_.repo);
      const old = cp.textContent; cp.textContent = '已复制 ✓';
      setTimeout(() => { if (cp.isConnected) cp.textContent = old; }, 1600);
    } catch (e) { A.run({ type: 'url', target: A_.repo }); }
  };
}

/* ================= 模态框 ================= */
function modal(title, bodyHtml, buttons) {
  $('#modalRoot').innerHTML = `<div class="modal-mask"><div class="modal">
    <div class="modal-head"><h3>${esc(title)}</h3><button class="modal-close">✕</button></div>
    <div class="modal-body">${bodyHtml}</div>
    <div class="modal-foot"></div></div></div>`;
  const foot = $('.modal-foot');
  (buttons || []).forEach(b => {
    const el = document.createElement('button');
    el.className = 'btn ' + (b.cls || ''); el.textContent = b.text;
    el.onclick = () => b.fn && b.fn();
    foot.appendChild(el);
  });
  $('.modal-close').onclick = closeModal;
  $('.modal-mask').onclick = e => { if (e.target === $('.modal-mask')) closeModal(); };
}
function closeModal() {
  $('#modalRoot').innerHTML = '';
  if (window._hkHandlerCleanup) { window._hkHandlerCleanup(); window._hkHandlerCleanup = null; }
  if (window._hkNeedsReregister) { window._hkNeedsReregister = false; registerHotkeys(); }
}
function actionOptions(sel) { return Object.entries(ACTIONS).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(v.label)}</option>`).join(''); }
function targetHtml(action, val) {
  const a = ACTIONS[action] || {};
  const v = val == null ? '' : String(val);
  if (a.needs === 'track') return `<select class="inp sel" id="fTarget" style="flex:1">${state.library.map(t => `<option value="${t.id}" ${t.id === v ? 'selected' : ''}>${esc(t.name)} — ${esc(t.artist)}</option>`).join('') || '<option value="">（曲库为空）</option>'}</select>`;
  if (a.needs === 'cue') return `<select class="inp sel" id="fTarget" style="flex:1">${state.cues.map((c,i) => `<option value="${c.id}" ${c.id === v ? 'selected' : ''}>#${i+1} ${esc(c.name)}</option>`).join('') || '<option value="">（时间表为空）</option>'}</select>`;
  if (a.needs === 'number') return `<input class="inp" id="fTarget" type="number" min="0" max="100" value="${esc(v || '80')}" style="flex:1">`;
  if (a.needs === 'file') return `<input class="inp" id="fTarget" value="${esc(v)}" placeholder="文件完整路径或 .lnk 快捷方式" style="flex:1"><button class="btn" id="fBrowse">浏览</button>`;
  if (a.needs === 'text') return `<input class="inp" id="fTarget" value="${esc(v)}" placeholder="${esc(a.hint || '参数')}" style="flex:1">`;
  return `<input class="inp" id="fTarget" value="" disabled placeholder="此动作无需目标" style="flex:1">`;
}
function bindTargetRefresh() {
  const sel = $('#fAction'); if (!sel) return;
  sel.onchange = () => { const row = $('#fTargetRow'); if (row) row.innerHTML = targetHtml(sel.value, ''); bindBrowse(); };
  bindBrowse();
}
function bindBrowse() {
  const b = $('#fBrowse');
  if (b) b.onclick = async () => { const p = await A.pickAny(false); if (p && p[0]) $('#fTarget').value = savePath(p[0]); };
}
function getTarget() { const e = $('#fTarget'); return e && !e.disabled ? e.value.trim() : ''; }

/* --- 添加曲目到时间表 --- */
function addCueModal() {
  if (!state.library.length) { toast('曲库为空，请先导入音乐', 'err'); return; }
  modal('从曲库添加曲目到时间表',
    `<div class="modal-desc">勾选要加入的曲目，按勾选顺序追加到时间表末尾${state.settings.autoInterlude ? '；开启「每两首之间自动插入」时会自动补间奏。' : '。'}</div>
     <div class="picker-list">${state.library.map(t => `<label class="picker-item"><input type="checkbox" class="pi-check" value="${t.id}"><span class="pi-name">${esc(t.name)}</span><span class="pi-artist">${esc(t.artist)}</span><span class="pi-dur">${t.duration ? mmss(t.duration) : '--:--'}</span></label>`).join('')}</div>`,
    [{ text: '取消', fn: closeModal }, { text: '全选', fn: () => $$('.pi-check').forEach(c => { c.checked = true; c.closest('.picker-item').classList.add('checked'); }) },
     { text: '加入时间表', cls: 'primary', fn: () => { const ids = $$('.pi-check:checked').map(c => c.value); closeModal(); addTracksToCues(ids); } }]);
  $$('.pi-check').forEach(c => c.onchange = () => c.closest('.picker-item').classList.toggle('checked', c.checked));
}
/* --- 编辑 / 新增 Cue --- */
function editCue(id) {
  const c = state.cues.find(x => x.id === id); if (!c) return;
  const isEvent = c.type === 'event';
  const oldDur = +c.duration || 0;
  const durHint = c.type === 'interlude'
    ? '本条间奏的时长：到点自动切下一条 Cue；以这里为准，不受设置页「默认间奏时长」影响。0 = 一直循环，需手动切换'
    : c.type === 'track'
      ? '曲目时长，仅用于时间表自动排程与显示；是否自动切下一首由设置里的「自动续播」决定，不会提前切歌'
      : '事件执行后按此秒数自动切到下一条 Cue；0 = 只执行事件，不自动切换';
  modal('编辑 Cue',
    `<div class="form-field"><label>类型</label><span class="tag ${c.type}">${c.type === 'track' ? '曲目' : c.type === 'interlude' ? '间奏' : '事件'}</span></div>
     <div class="form-field"><label>名称</label><input class="inp" id="fName" value="${esc(c.name)}"></div>
     <div class="form-field"><label>开始时间</label><input class="inp" id="fTime" value="${esc(c.time)}" placeholder="HH:MM:SS"><span class="ff-hint">自动排程会覆盖此值</span></div>
     <div class="form-field"><label>延续时间(秒)</label><input class="inp" id="fDur" type="number" min="0" value="${c.duration || 0}"><span class="ff-hint">${durHint}</span></div>
     <div class="form-field"><label>触发方式</label><select class="inp sel" id="fTrigger"><option value="manual" ${c.trigger !== 'auto' ? 'selected' : ''}>手动</option><option value="auto" ${c.trigger === 'auto' ? 'selected' : ''}>到点自动（需开启时间表自动模式）</option></select></div>
     <div class="form-field"><label>展示 MV</label><select class="inp sel" id="fMvMode"><option value="default" ${!c.mvMode || c.mvMode === 'default' ? 'selected' : ''}>跟随节目设置</option><option value="show" ${c.mvMode === 'show' ? 'selected' : ''}>强制展示 MV</option><option value="hide" ${c.mvMode === 'hide' ? 'selected' : ''}>本条不展示 MV</option></select><span class="ff-hint">可单独覆盖「节目是否展示 MV」</span></div>
     ${c.type === 'interlude' ? `<div class="form-field"><label>使用间奏</label><select class="inp sel" id="fInterlude"><option value="">默认间奏（间奏库中标记的那首）</option>${state.interludes.map(x => `<option value="${x.id}" ${c.interludeId === x.id ? 'selected' : ''}>${esc(x.name)}${x.default ? ' ★默认' : ''} · ${esc(intTrimLabel(x))}</option>`).join('')}</select><span class="ff-hint">可到「设置 → 间奏库」添加多首并设置裁切</span></div>` : ''}
     ${isEvent ? `<div class="form-field"><label>动作</label><select class="inp sel" id="fAction">${actionOptions(c.action || 'next')}</select></div>
       <div class="form-field" id="fTargetRow"><label>目标</label>${targetHtml(c.action || 'next', c.target)}</div>` : ''}`,
    [{ text: '取消', fn: closeModal }, { text: '保存', cls: 'primary', fn: () => {
      c.name = $('#fName').value.trim() || c.name; c.time = $('#fTime').value.trim() || c.time;
      c.duration = Math.max(0, +$('#fDur').value || 0); c.trigger = $('#fTrigger').value;
      c.mvMode = $('#fMvMode') ? $('#fMvMode').value : 'default';
      if (c.type === 'interlude' && $('#fInterlude')) {
        c.interludeId = $('#fInterlude').value;
        const it = interludeById(c.interludeId) || defaultInterlude();
        if (it) c.name = `间奏 · ${it.name}`;
      }
      if (isEvent) { c.action = $('#fAction').value; c.target = getTarget(); }
      if (c.id === state.currentCueId) {
        mvCueOverride = c.mvMode === 'show' ? true : c.mvMode === 'hide' ? false : null;
        // 只有延续时间真的变了才重排计时，避免仅改名/改 MV 覆盖就把当前进度重置
        if (c.type !== 'track' && (+c.duration || 0) !== oldDur) scheduleCueAdvance(c);
        applyMv(true);
      }
      closeModal(); save(); renderCues(); renderEvents(); renderStats(); toast('已保存', 'ok');
    }}]);
  if (isEvent) bindTargetRefresh();
}
function addEventCueModal() {
  modal('添加事件 Cue',
    `<div class="modal-desc">事件 Cue 会显示在时间表中，执行时触发指定动作（可以是播放控制，也可以是运行外部程序/命令）。设置「延续时间」后到点会自动切到下一条。</div>
     <div class="form-field"><label>名称</label><input class="inp" id="fName" value="自定义事件"></div>
     <div class="form-field"><label>动作</label><select class="inp sel" id="fAction">${actionOptions('open')}</select></div>
     <div class="form-field" id="fTargetRow"><label>目标</label>${targetHtml('open', '')}</div>
     <div class="form-field"><label>延续时间(秒)</label><input class="inp" id="fDur" type="number" min="0" value="0"><span class="ff-hint">到点自动切到下一条 Cue；0 = 只执行事件，不自动切换</span></div>
     <div class="form-field"><label>触发方式</label><select class="inp sel" id="fTrigger"><option value="manual">手动</option><option value="auto">到点自动</option></select></div>`,
    [{ text: '取消', fn: closeModal }, { text: '添加', cls: 'primary', fn: () => {
      state.cues.push({ id: uid(), type: 'event', name: $('#fName').value.trim() || '自定义事件', artist: '',
        duration: Math.max(0, +$('#fDur').value || 0), time: state.showStartTime, trigger: $('#fTrigger').value,
        action: $('#fAction').value, target: getTarget(), args: '' });
      closeModal(); reschedule(); toast('已添加事件 Cue', 'ok');
    }}]);
  bindTargetRefresh();
}
/* --- 定时事件 --- */
function editEvent(id) {
  const e = id ? state.events.find(x => x.id === id) : null;
  const d = new Date(Date.now() + 60000);
  const defTime = `${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
  modal(e ? '编辑定时事件' : '新建定时事件',
    `<div class="modal-desc">绝对时间如 <code>19:30:00</code>；相对时间如 <code>+00:05:30</code>（相对节目开始 ${esc(state.showStartTime)}）。到秒检查，触发窗口 4 秒内有效。</div>
     <div class="form-field"><label>触发时间</label><input class="inp" id="fTime" value="${esc(e ? e.time : defTime)}"></div>
     <div class="form-field"><label>动作</label><select class="inp sel" id="fAction">${actionOptions(e ? e.action : 'play')}</select><span class="ff-hint" id="fHint"></span></div>
     <div class="form-field" id="fTargetRow"><label>目标 / 参数</label>${targetHtml(e ? e.action : 'play', e ? e.target : '')}</div>
     <div class="form-field"><label>重复</label><select class="inp sel" id="fRepeat"><option value="once" ${!e || e.repeat !== 'daily' ? 'selected' : ''}>仅一次（当天）</option><option value="daily" ${e && e.repeat === 'daily' ? 'selected' : ''}>每天重复</option></select></div>
     <div class="form-field"><label>名称 / 备注</label><input class="inp" id="fNote" value="${esc(e ? (e.note || '') : '')}" placeholder="便于识别，如「开场灯光指令」"></div>
     <div class="form-field"><label>启用</label><label class="switch-lbl"><input type="checkbox" id="fEnabled" ${!e || e.enabled ? 'checked' : ''}> 启用</label>
       <label class="switch-lbl" style="margin-left:18px"><input type="checkbox" id="fQuick" ${e && e.quick ? 'checked' : ''}> 显示为快捷动作</label></div>`,
    [{ text: '取消', fn: closeModal }, { text: e ? '保存' : '创建', cls: 'primary', fn: () => {
      const o = e || { id: uid(), _fired: '', lastFired: '' };
      o.time = $('#fTime').value.trim() || defTime; o.action = $('#fAction').value; o.target = getTarget();
      o.repeat = $('#fRepeat').value; o.note = $('#fNote').value.trim();
      o.enabled = $('#fEnabled').checked; o.quick = $('#fQuick').checked;
      o._fired = '';
      if (!e) state.events.push(o);
      closeModal(); save(true); renderEvents(); renderQuick(); renderStats(); toast('已保存定时事件', 'ok');
    }}]);
  const hint = () => { const h = ACTIONS[$('#fAction').value]; $('#fHint').textContent = h ? h.hint : ''; };
  $('#fAction').onchange = () => { hint(); $('#fTargetRow').innerHTML = '<label>目标 / 参数</label>' + targetHtml($('#fAction').value, ''); bindBrowse(); };
  hint(); bindBrowse();
}
function quickTemplates() {
  const T = [
    ['+00:00:05', 'play', '', '开场播放', false],
    ['+00:00:10', 'interlude', '', '切入主持人 BGM', true],
    ['+00:30:00', 'pause', '', '暂停音乐', true],
    ['+01:00:00', 'open', 'notepad.exe', '打开记事本（示例外部程序）', false]
  ];
  modal('常用动作模板',
    `<div class="modal-desc">点击添加为定时事件（启用、仅一次），可随后在列表中修改时间与目标。</div>
     <div class="picker-list">${T.map((t,i) => `<div class="picker-item" data-tpl="${i}"><span class="qi" style="color:var(--accent)">⚡</span><span class="pi-name">${esc(t[3])}</span><span class="pi-artist">${esc(t[0])} · ${esc(ACTIONS[t[1]].label)}</span><span class="pi-dur">＋添加</span></div>`).join('')}</div>`,
    [{ text: '关闭', fn: closeModal }]);
  $$('[data-tpl]').forEach(el => el.onclick = () => {
    const t = T[+el.dataset.tpl];
    state.events.push({ id: uid(), enabled: true, time: t[0], action: t[1], target: t[2], args: '', repeat: 'once', note: t[3], quick: t[4], lastFired: '', _fired: '' });
    closeModal(); save(true); renderEvents(); renderQuick(); renderStats(); toast('已添加模板事件', 'ok');
  });
}
/* --- 快捷键 --- */
function toAccelerator(e) {
  const parts = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  let k = e.key;
  if (k === ' ') k = 'Space';
  else if (k.startsWith('Arrow')) k = k.slice(5);
  else if (k === 'Escape') k = 'Escape';
  else if (k === 'Control' || k === 'Shift' || k === 'Alt' || k === 'Meta') return '';
  else if (/^[a-z]$/.test(k)) k = k.toUpperCase();
  else if (/^F\d{1,2}$/.test(k)) {} 
  else if (k.length === 1) k = k.toUpperCase();
  parts.push(k);
  return parts.join('+');
}
function editHotkey(id) {
  const h = id ? state.hotkeys.find(x => x.id === id) : null;
  modal(h ? '编辑快捷键' : '新增快捷键映射',
    `<div class="modal-desc">点击下方区域后直接按下组合键（例如 <code>Ctrl+Alt+1</code>）。软件运行时全局生效，无需窗口聚焦。</div>
     <div class="form-field ff-col" style="margin-bottom:14px"><label>快捷键</label><div class="hotkey-recorder" id="fRecorder">${esc(h ? h.acc : '点击此处，然后按下组合键…')}</div></div>
     <div class="form-field"><label>动作</label><select class="inp sel" id="fAction">${actionOptions(h ? h.action : 'playTrack')}</select></div>
     <div class="form-field" id="fTargetRow"><label>目标 / 参数</label>${targetHtml(h ? h.action : 'playTrack', h ? h.target : '')}</div>
     <div class="form-field"><label>备注</label><input class="inp" id="fNote" value="${esc(h ? (h.note||'') : '')}" placeholder="如「一号节目开场曲」"></div>
     <div class="form-field"><label>启用</label><label class="switch-lbl"><input type="checkbox" id="fEnabled" ${!h || h.enabled ? 'checked' : ''}> 启用</label></div>`,
    [{ text: '取消', fn: closeModal },
     { text: h ? '保存' : '创建', cls: 'primary', fn: () => {
       const acc = ($('#fRecorder').dataset.acc || (h ? h.acc : ''));
       if (!acc) { toast('请先录制快捷键', 'err'); return; }
       const o = h || { id: uid() };
       o.acc = acc; o.action = $('#fAction').value; o.target = getTarget();
       o.note = $('#fNote').value.trim(); o.enabled = $('#fEnabled').checked;
       if (!h) state.hotkeys.push(o);
       closeModal(); save(true); registerHotkeys(); toast('已保存并注册快捷键', 'ok');
     }}]);
  const rec = $('#fRecorder');
  rec.dataset.acc = h ? h.acc : '';
  window._hkNeedsReregister = true;
  A.clearHotkeys();
  rec.onclick = () => { rec.classList.add('recording'); rec.textContent = '请按下组合键…'; };
  const handler = (e) => {
    if (!rec.classList.contains('recording')) return;
    e.preventDefault(); e.stopPropagation();
    const acc = toAccelerator(e);
    if (!acc || !/^(Ctrl|Alt|Shift)/.test(acc)) { rec.textContent = '需要包含 Ctrl / Alt / Shift 修饰键'; return; }
    rec.dataset.acc = acc; rec.textContent = acc; rec.classList.remove('recording');
  };
  window.addEventListener('keydown', handler, true);
  window._hkHandlerCleanup = () => window.removeEventListener('keydown', handler, true);
  $('#fAction').onchange = () => { $('#fTargetRow').innerHTML = '<label>目标 / 参数</label>' + targetHtml($('#fAction').value, ''); bindBrowse(); };
  bindBrowse();
}
function hotkeyPresets() {
  const P = [
    ['Ctrl+Alt+Space', 'toggle', ''], ['Ctrl+Alt+Right', 'next', ''], ['Ctrl+Alt+Left', 'prev', ''],
    ['Ctrl+Alt+I', 'interlude', ''], ['Ctrl+Alt+S', 'fadeStop', '']
  ];
  state.library.slice(0, 9).forEach((t, i) => P.push([`Ctrl+Alt+${i+1}`, 'playTrack', t.id]));
  let n = 0;
  P.forEach(([acc, action, target]) => {
    if (state.hotkeys.some(h => h.acc === acc)) return;
    state.hotkeys.push({ id: uid(), acc, action, target, enabled: true, note: action === 'playTrack' ? (state.library.find(t=>t.id===target)?.name || '') : ACTIONS[action].label }); n++;
  });
  save(true); registerHotkeys(); toast(`已载入 ${n} 条常用预设`, 'ok');
}
/* --- 确认框 --- */
function confirmModal(title, text, fn) {
  modal(title, `<div class="modal-desc" style="font-size:13px">${esc(text)}</div>`,
    [{ text: '取消', fn: closeModal }, { text: '确认', cls: 'primary', fn: () => { closeModal(); fn(); } }]);
}

/* ================= 事件绑定 ================= */
function bindEvents() {
  $$('.nav-item').forEach(b => b.onclick = () => {
    $$('.nav-item').forEach(x => x.classList.remove('active')); b.classList.add('active');
    $$('.view').forEach(v => v.classList.remove('active'));
    $('#view-' + b.dataset.view).classList.add('active');
    if (b.dataset.view === 'log') renderLog();
    if (b.dataset.view === 'live') renderLiveBits();
    if (b.dataset.view === 'stage') { renderLyricUI(); updateNowCover(currentTrack()); }
    if (b.dataset.view === 'mv') renderMv();
    if (b.dataset.view === 'about') renderAbout();
  });
  // 现场
  $('#btnPlay').onclick = toggleMusic;
  $('#btnStop').onclick = () => stopMusic();
  $('#btnFadeStop').onclick = () => stopMusic(true);
  $('#btnNext').onclick = nextCue;
  $('#btnPrev').onclick = prevCue;
  $('#btnInterlude').onclick = startInterlude;
  $('#btnEndInterlude').onclick = () => stopInterlude(true);
  $('#volMain').oninput = e => applyVolume(e.target.value);
  $('#volInt').oninput = e => applyIntVolume(e.target.value);
  // 时间表
  $('#showStartTime').onchange = e => { state.showStartTime = e.target.value.trim() || '19:00:00'; save(); };
  $('#btnReschedule').onclick = reschedule;
  $('#btnAddCue').onclick = addCueModal;
  $('#btnAddInterludeCue').onclick = () => { state.cues.push(makeInterludeCue()); reschedule(); toast('已添加间奏', 'ok'); };
  $('#btnAddEventCue').onclick = addEventCueModal;
  $('#btnGenInterludes').onclick = generateInterludes;
  $('#btnCueClearInterludes').onclick = () => clearAllInterludesModal('cues');
  $('#btnCueClear').onclick = () => confirmModal('清空时间表', '确定删除全部 Cue 吗？曲库不会受影响。', () => { clearCueAdvance(); state.cues = []; state.currentCueId = null; save(); renderAll(); });
  $('#btnCueExport').onclick = exportAll;
  // 时间表批量
  $('#cueCheckAll').onchange = e => selectAllCues(e.target.checked);
  $('#btnCueAll').onclick = () => selectAllCues(true);
  $('#btnCueClearSel').onclick = clearCueSelection;
  $('#btnCueAuto').onclick = () => bulkCueTrigger('auto');
  $('#btnCueManual').onclick = () => bulkCueTrigger('manual');
  $('#btnCueBulkDel').onclick = bulkCueDelete;
  // 曲库
  $('#btnImportLocal').onclick = async () => importLocalFiles(await A.pickAudio(true));
  $('#btnScanFolder').onclick = scanFolder;
  $('#btnScanBuiltin').onclick = scanBuiltinMusic;
  $('#btnBatchCache').onclick = () => batchCache();
  $('#btnBatchCover').onclick = () => batchCovers();
  $('#btnBatchLyric').onclick = () => batchLyrics();
  // 曲库批量
  $('#libCheckAll').onchange = e => selectAllLib(e.target.checked);
  $('#btnLibAll').onclick = () => selectAllLib(true);
  $('#btnLibInvert').onclick = invertLibSelection;
  $('#btnLibClearSel').onclick = clearLibSelection;
  $('#btnBulkQuality').onclick = () => bulkSetQuality($('#bulkQuality').value, false);
  $('#btnBulkReQuality').onclick = () => bulkSetQuality($('#bulkQuality').value, true);
  $('#btnBulkCue').onclick = bulkAddToCues;
  $('#btnBulkCache').onclick = bulkRecache;
  $('#btnBulkCover').onclick = () => batchCovers(selectedTracks());
  $('#btnBulkLyric').onclick = () => batchLyrics(selectedTracks());
  $('#btnBulkRemove').onclick = bulkRemove;
  $('#btnNeSearch').onclick = doNeSearch;
  $('#neKeyword').onkeydown = e => { if (e.key === 'Enter') doNeSearch(); };
  $('#btnNePlaylist').onclick = doNePlaylist;
  $('#nePlaylistInput').onkeydown = e => { if (e.key === 'Enter') doNePlaylist(); };
  $('#libFilter').onchange = renderLibrary;
  $('#libSearch').oninput = renderLibrary;
  const syncImportQuality = v => {
    state.settings.importQuality = v; save(); renderSettings();
    const qh = $('#neQualityHint'); if (qh) qh.textContent = '导入音质：' + qualityName(importLevel());
  };
  $('#neImportQuality').onchange = e => syncImportQuality(e.target.value);
  $('#setImportQuality').onchange = e => syncImportQuality(e.target.value);
  // 定时事件
  $('#btnAddEvent').onclick = () => editEvent(null);
  $('#btnAddQuickEvent').onclick = quickTemplates;
  $('#eventsMaster').onchange = e => { state.eventsMaster = e.target.checked; save(); renderStats(); };
  // 快捷键
  $('#btnAddHotkey').onclick = () => editHotkey(null);
  $('#btnHotkeyPreset').onclick = hotkeyPresets;
  $('#btnReRegister').onclick = () => { registerHotkeys(); toast('已重新注册快捷键', 'ok'); };
  // 屏幕歌词
  $('#btnStageOpen').onclick = openStage;
  $('#btnStageClose').onclick = closeStage;
  $('#setStageFullscreen').onchange = e => { state.settings.stageFullscreen = e.target.checked; save(); A.stageFullscreen(state.settings.stageFullscreen); };
  $('#setStageOnTop').onchange = e => { state.settings.stageOnTop = e.target.checked; save(); A.stageAlwaysOnTop(state.settings.stageOnTop); };
  $('#setStageCover').onchange = e => { state.settings.stageShowCover = e.target.checked; save(); pushStage(); updateNowCover(currentTrack()); };
  $('#setStageStyle').onchange = e => setStageStyle(e.target.value);
  $('#setStageAccent').onchange = e => setStageAccent(e.target.value);
  $('#setLyricSize').oninput = e => { state.settings.lyricSize = +e.target.value || 42; $('#setLyricSizeVal').textContent = state.settings.lyricSize; save(); pushStage(); };
  $('#setLyricOffset').onchange = e => { state.settings.lyricOffset = +e.target.value || 0; save(); renderLyricUI(); };
  $('#setLyricTrans').onchange = e => { state.settings.lyricTrans = e.target.checked; save(); renderLyricUI(); pushStage(); };
  $('#setAutoLyric').onchange = e => { state.settings.autoLyric = e.target.checked; save(); };
  $('#btnFetchLyric').onclick = refetchLyricForCurrent;
  $('#btnImportLyric').onclick = importLyricForCurrent;
  $('#btnClearLyric').onclick = clearLyricForCurrent;
  $('#btnFetchCover').onclick = fetchCoverForCurrent;
  $('#btnPickCover').onclick = pickCoverForCurrent;
  // MV 播放
  $('#btnToggleMv').onclick = () => setShowMv(!state.settings.showMv);
  $('#setShowMv').onchange = e => setShowMv(e.target.checked);
  $('#setShowMvSettings').onchange = e => setShowMv(e.target.checked);
  const setAudioSource = v => setMvAudioSource(v, { global: true });   // 设置页 / MV 页下拉 = 全局默认
  $('#setMvAudioSource').onchange = e => setAudioSource(e.target.value);
  $('#setMvAudioSourceSettings').onchange = e => setAudioSource(e.target.value);
  $('#btnMvAudioSource').onclick = () => setMvAudioSource(mvAudioSource() === 'video' ? 'music' : 'video');
  A.onMvToggleAudioSource(() => setMvAudioSource(mvAudioSource() === 'video' ? 'music' : 'video'));
  $('#setMvLoop').onchange = e => { state.settings.mvLoop = e.target.checked; save(); mvVideo.loop = e.target.checked; pushMvStage(); };
  $('#setMvQuality').onchange = e => { state.settings.mvQuality = e.target.value; save(); toast('MV 缓存清晰度：' + e.target.value + 'P（下次缓存生效）', 'info'); };
  $('#setMvWindowAuto').onchange = e => { state.settings.mvWindowAuto = e.target.checked; save(); };
  const setMvCloseOnCue = v => {
    state.settings.mvCloseOnCue = !!v; save(); renderSettings();
    toast(state.settings.mvCloseOnCue ? '已开启：切歌时自动关闭 MV 投屏窗口' : '已关闭：切歌时保留 MV 投屏窗口', 'info');
  };
  $('#setMvCloseOnCue').onchange = e => setMvCloseOnCue(e.target.checked);
  $('#setMvCloseOnCueSettings').onchange = e => setMvCloseOnCue(e.target.checked);
  $('#setMvStageFullscreen').onchange = e => { state.settings.mvStageFullscreen = e.target.checked; save(); A.mvStageFullscreen(state.settings.mvStageFullscreen); };
  $('#setMvStageOnTop').onchange = e => { state.settings.mvStageOnTop = e.target.checked; save(); A.mvStageAlwaysOnTop(state.settings.mvStageOnTop); };
  $('#btnMvStageOpen').onclick = openMvStage;
  $('#btnMvStageClose').onclick = closeMvStage;
  $('#btnMvOpenWindow').onclick = openMvStage;
  $('#btnMvBatchCache').onclick = batchMvCache;
  $('#btnMvRefresh').onclick = () => { renderMv(); toast('MV 状态已刷新', 'ok'); };
  $('#mvSearchInput').oninput = renderMv;
  const openMvCacheDir = async () => { const p = await A.paths(); A.run({ type: 'file', target: p.mvs }); };
  $('#btnOpenMvCache').onclick = openMvCacheDir;
  $('#btnOpenMvCache2').onclick = openMvCacheDir;
  $('#btnGoMv').onclick = () => { const b = $$('.nav-item').find(x => x.dataset.view === 'mv'); if (b) b.click(); };
  // 设置
  $('#btnIntAddLib').onclick = addInterludesFromLibrary;
  $('#btnIntAddFile').onclick = addInterludesFromFiles;
  $('#btnIntClearAll').onclick = () => clearAllInterludesModal('all');
  $('#setInterludeSec').onchange = e => {
    state.settings.interludeSec = Math.max(0, Number(e.target.value) || 0);
    save(); renderStats();
    toast(`默认间奏时长已设为 ${state.settings.interludeSec}s（已有间奏 Cue 的延续时间不受影响）`, 'ok');
  };
  $('#setInterludeEndAction').onchange = e => { state.settings.interludeEndAction = e.target.value; save(); };
  $('#setAutoInterlude').onchange = e => { state.settings.autoInterlude = e.target.checked; save(); };
  $('#setUnplayableAction').onchange = e => { state.settings.unplayableAction = e.target.value; save(); };
  $('#setInterludeVol').oninput = e => applyIntVolume(e.target.value);
  $('#setInterludeMainBehavior').onchange = e => { state.settings.interludeMainBehavior = e.target.value; save(); };
  $('#setMainVol').oninput = e => applyVolume(e.target.value);
  $('#setFade').onchange = e => { state.settings.fade = Math.max(0, +e.target.value || 0); save(); };
  $('#setAutoNext').onchange = e => { state.settings.autoNext = e.target.checked; save(); renderStats(); };
  $('#setTimelineMode').onchange = e => { state.settings.timelineMode = e.target.checked; save(); renderStats(); };
  $('#setCookie').onchange = e => { state.settings.cookie = e.target.value.trim(); save(); };
  $('#setQuality').onchange = e => { state.settings.quality = e.target.value; save(); };
  $('#setDownloadCover').onchange = e => { state.settings.downloadCover = e.target.checked; save(); toast(state.settings.downloadCover ? '缓存音频时将同时下载封面' : '缓存音频时不再下载封面', 'info'); };
  $('#setShowCover').onchange = e => { state.settings.showCover = e.target.checked; save(); renderSettings(); renderLibrary(); refreshNeCovers(); updateNowCover(currentTrack()); };
  $('#setTheme').onchange = e => { state.settings.theme = e.target.value; save(); renderSettings(); };
  $('#setCloseTray').onchange = e => { state.settings.closeToTray = e.target.value === 'tray'; A.setCloseToTray(state.settings.closeToTray); save(); };
  $('#setProjectName').onchange = e => { state.projectName = e.target.value.trim() || '未命名节目'; $('#projectName').textContent = state.projectName; save(); };
  $('#projectName').onclick = () => { $('#setProjectName').focus(); $$('.nav-item').find(b => b.dataset.view === 'settings').click(); };
  $('#btnOpenCache').onclick = async () => { const p = await A.paths(); A.run({ type: 'file', target: p.cache }); };
  $('#btnOpenDataDir').onclick = async () => { const p = await A.paths(); A.run({ type: 'file', target: p.dataDir }); };
  $('#btnOpenMusic').onclick = async () => { const p = await A.paths(); A.run({ type: 'file', target: p.music }); };
  $('#btnOpenCovers').onclick = async () => { const p = await A.paths(); A.run({ type: 'file', target: p.covers }); };
  $('#btnOpenLyrics').onclick = async () => { const p = await A.paths(); A.run({ type: 'file', target: p.lyrics }); };
  $('#btnExportAll').onclick = exportAll;
  $('#btnImportAll').onclick = importAll;
  $('#btnReset').onclick = () => confirmModal('重置全部数据', '将清空曲库、时间表、事件、快捷键与设置，且不可恢复。建议先导出工程备份。', () => {
    state = blankState(); save(true); renderAll(); toast('已重置', 'ok');
  });
  // 窗口
  $('#btnAlwaysTop').onclick = () => { state.settings.alwaysOnTop = !state.settings.alwaysOnTop; A.alwaysOnTop(state.settings.alwaysOnTop); save(); renderSettings(); };
  $('#btnHide').onclick = () => A.hideWindow();
  // 日志
  $('#btnClearLog').onclick = () => { state.logs = []; save(); renderLog(); renderStats(); };
}
async function exportAll() {
  const p = await A.exportData(JSON.stringify(state, null, 2));
  if (p) toast('工程已导出：' + p, 'ok');
}
async function importAll() {
  const txt = await A.importData(); if (!txt) return;
  try {
    const d = JSON.parse(txt);
    if (!d || !Array.isArray(d.library)) throw new Error('文件格式不正确');
    state = Object.assign(blankState(), d);
    state.settings = Object.assign({}, DEFAULT_SETTINGS, d.settings || {});
    ensureInterludes();
    save(true); renderAll(); toast('工程导入成功', 'ok'); addLog('ok', '导入工程：' + state.projectName);
  } catch (e) { toast('导入失败：' + e.message, 'err'); }
}

/* ================= 启动 ================= */
async function init() {
  const loaded = await A.load();
  if (loaded) {
    state = Object.assign(blankState(), loaded);
    state.settings = Object.assign({}, DEFAULT_SETTINGS, loaded.settings || {});
    // 旧版本用 mvMute 表示「MV 静音」；迁移到新的音源字段
    if (loaded.settings && loaded.settings.mvAudioSource == null)
      state.settings.mvAudioSource = loaded.settings.mvMute === false ? 'video' : 'music';
  }
  ensureInterludes();     // 旧工程的单默认间奏迁移进「间奏库」
  const paths = await A.paths();
  APP_ROOT = paths.app;
  A.setCloseToTray(state.settings.closeToTray);
  A.alwaysOnTop(state.settings.alwaysOnTop);
  bindEvents();
  $('#bulkQuality').value = state.settings.quality || 'standard';
  renderAll();
  setStageOpenUI(await A.stageIsOpen());
  setMvWindowUI(await A.mvStageIsOpen());
  applyMv(true);
  const info = await A.info();
  $('#appInfo').textContent = `CueDeck v${info.version} · Electron ${info.electron}`;
  renderAbout();
  addLog('info', `CueDeck 已启动 · 工程「${state.projectName}」`);
  status('就绪');
  setInterval(tick, 250);
  tick();
  probeCachedQuality();   // 后台补算旧缓存文件的真实码率，不阻塞界面

}
init();
