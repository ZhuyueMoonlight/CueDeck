/* CueDeck · 屏幕歌词投屏窗口：只负责展示主窗口推送过来的歌词状态 */
'use strict';
const A = window.api;
const $ = s => document.querySelector(s);
let lines = [], active = -1, fontSize = 42, showTranslation = true, style = 'classic';
const STYLE_IDS = ['classic', 'focus', 'karaoke', 'cinema', 'minimal'];

function mmss(s) {
  s = Math.max(0, Math.round(s || 0));
  const m = Math.floor(s / 60), ss = s % 60;
  return String(Math.floor(m / 60) ? Math.floor(m/60) + ':' : '') + String(m % 60).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
}
function escHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}
function isCompact() { return style === 'karaoke' || style === 'cinema'; }
function applyTheme() {
  document.body.classList.remove(...STYLE_IDS.map(x => 'style-' + x));
  document.body.classList.add('style-' + style);
  document.documentElement.style.setProperty('--fs', fontSize + 'px');
}
function renderLines() {
  const box = $('#lyricList');
  let items;
  if (isCompact() && lines.length) {
    const lo = Math.max(0, (active < 0 ? 0 : active) - 1);
    const hi = Math.min(lines.length - 1, (active < 0 ? 1 : active) + 1);
    items = [];
    for (let k = lo; k <= hi; k++) items.push(k);
  } else items = lines.map((_, k) => k);
  box.innerHTML = items.map(k => {
    const l = lines[k];
    return `<div class="lyric-line${l.instrumental ? ' instrumental' : ''}" data-i="${k}">${escHtml(l.text)}${showTranslation && l.sub ? `<span class="sub">${escHtml(l.sub)}</span>` : ''}</div>`;
  }).join('');
  $('#lyricEmpty').classList.toggle('hidden', lines.length > 0);
  applyActive();
}
function applyActive() {
  const els = Array.from($('#lyricList').children);
  els.forEach(el => {
    const k = +el.dataset.i, d = Math.abs(k - active);
    el.classList.toggle('active', k === active);
    el.classList.toggle('near', d === 1);
  });
  const cur = els.find(el => +el.dataset.i === active);
  // 经典/聚焦/极简用整份歌词列表滚动；卡拉OK/影院只用底部三行，不做位移
  if (cur && !isCompact()) $('#lyricList').style.transform = `translateY(${-(cur.offsetTop + cur.offsetHeight / 2)}px)`;
  else $('#lyricList').style.transform = 'translateY(0)';
}
function setActive(i, force) {
  if (!force && i === active) return;
  active = i;
  renderLines();
}
function setProgress(cur, dur) {
  $('#progressFill').style.width = (dur ? Math.min(100, cur / dur * 100) : 0) + '%';
  $('#timeCur').textContent = mmss(cur);
  $('#timeDur').textContent = dur ? mmss(dur) : '00:00';
}

A.onStageData(d => {
  fontSize = +d.fontSize || 42;
  showTranslation = d.showTranslation !== false;
  style = STYLE_IDS.includes(d.style) ? d.style : 'classic';
  const acc = String(d.accent || '#ffb03a');
  document.documentElement.style.setProperty('--accent', acc);
  document.documentElement.style.setProperty('--accent-soft', acc + '55');
  applyTheme();
  document.body.classList.toggle('no-cover', !d.showCover || style !== 'classic');
  $('#mTitle').textContent = d.title || '未播放任何曲目';
  $('#mArtist').textContent = d.artist || '—';
  const img = $('#cover');
  if (d.cover) { img.src = d.cover; img.classList.add('show'); $('#bg').style.backgroundImage = `url("${String(d.cover).replace(/"/g, '%22')}")`; }
  else { img.classList.remove('show'); img.removeAttribute('src'); $('#bg').style.backgroundImage = 'none'; }
  img.onerror = () => { img.classList.remove('show'); $('#bg').style.backgroundImage = 'none'; };
  lines = d.lines || [];
  active = -1;
  setActive(d.index == null ? -1 : d.index, true);
  setProgress(d.currentTime || 0, d.duration || 0);
});
A.onStageTick(d => {
  setActive(d.index == null ? -1 : d.index);
  setProgress(d.currentTime || 0, d.duration || 0);
});

let isFull = false, isOnTop = false;
$('#btnFull').onclick = async () => { isFull = await A.stageFullscreen(!isFull); $('#btnFull').classList.toggle('on', isFull); };
$('#btnTop').onclick = async () => { isOnTop = await A.stageAlwaysOnTop(!isOnTop); $('#btnTop').classList.toggle('on', isOnTop); };
$('#btnClose').onclick = () => A.stageClose();
