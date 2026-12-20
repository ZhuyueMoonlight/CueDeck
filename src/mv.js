/* CueDeck · MV 投屏窗口：只负责展示主窗口推送过来的 MV 状态 */
'use strict';
const A = window.api;
const $ = s => document.querySelector(s);
const v = $('#video');
let curSrc = '', wantPlay = false, isFull = false, isOnTop = false, audioSource = 'music', videoMuted = true, soundOwner = 'none';

function renderAudioSourceBtn() {
  const b = $('#btnAudioSource');
  const video = audioSource === 'video';
  // 只有主窗口判定的「唯一出声源」才取消静音，杜绝主窗口预览与本窗口同时出声
  v.muted = videoMuted;
  b.textContent = video ? '🎬 视频声音' : '🔊 原音乐';
  b.title = video
    ? (videoMuted
        ? `当前由「${soundOwner === 'console' ? '主窗口预览' : '其他窗口'}」的 MV 出声（本窗口静音）· 点击切回原音乐`
        : '当前由本投屏窗口的 MV 出声（原音乐静音）· 点击切回原音乐')
    : '当前由原音乐出声（MV 静音）· 点击切换为视频声音';
  b.classList.toggle('on', video);
}
function syncPlay() {
  if (wantPlay && v.paused) v.play().catch(() => {});
  else if (!wantPlay && !v.paused) v.pause();
}
function applyData(d) {
  const src = String(d.src || '');
  audioSource = d.audioSource === 'video' ? 'video' : 'music';
  videoMuted = d.muted == null ? true : !!d.muted;
  soundOwner = d.soundOwner || 'none';
  renderAudioSourceBtn();
  v.loop = d.loop !== false;
  $('#mTitle').textContent = d.title || '未播放任何曲目';
  $('#mArtist').textContent = d.artist || '—';
  $('#mMvName').textContent = d.mvName ? 'MV · ' + d.mvName : '';
  $('#ph').classList.toggle('hidden', !!src);
  v.classList.toggle('show', !!src);
  if (src !== curSrc) {
    curSrc = src;
    if (src) { v.src = src; try { v.currentTime = 0; } catch (e) {} }
    else { v.pause(); v.removeAttribute('src'); v.load(); }
  }
  if (src && d.currentTime != null && (!isFinite(v.duration) || d.currentTime < v.duration - 1.5)
      && Math.abs((v.currentTime || 0) - d.currentTime) > 1.0) {
    try { v.currentTime = Math.max(0, d.currentTime); } catch (e) {}
  }
  wantPlay = !!d.playing && !!src;
  syncPlay();
}
A.onMvStageData(applyData);
A.onMvStageTick(d => {
  wantPlay = !!d.playing && !!curSrc;
  syncPlay();
  // 视频短于音频时靠 loop 自循环，音频进度超出时长或刚回绕时不校正，避免抖动
  const md = v.duration, mc = v.currentTime || 0, c = d.currentTime;
  if (curSrc && c != null && isFinite(md) && c < md - 1.5 && !(mc < 1.2 && c > 3)
      && Math.abs(mc - c) > 2.5) {
    try { v.currentTime = Math.max(0, c); } catch (e) {}
  }
});
v.addEventListener('error', () => { if (curSrc) { $('#ph').classList.remove('hidden'); $('#ph').querySelector('b').textContent = 'MV 无法播放'; $('#ph').querySelector('small').textContent = '视频文件可能损坏或编码不受支持，请重新缓存或绑定本地视频文件'; } });

$('#btnFull').onclick = async () => { isFull = await A.mvStageFullscreen(!isFull); $('#btnFull').classList.toggle('on', isFull); };
$('#btnTop').onclick = async () => { isOnTop = await A.mvStageAlwaysOnTop(!isOnTop); $('#btnTop').classList.toggle('on', isOnTop); };
$('#btnClose').onclick = () => A.mvStageClose();
// 投屏窗口只发切换请求，主窗口统一切换视频静音与原音乐音量
$('#btnAudioSource').onclick = () => A.mvStageToggleAudioSource();
