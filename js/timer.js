// 독서 타이머: 앱을 닫았다 열어도 이어서 계산(시작 시각을 기기에 저장)
const KEY = 'reading-timer';
function load() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } }
function save(t) { if (t) localStorage.setItem(KEY, JSON.stringify(t)); else localStorage.removeItem(KEY); tick(); }

export function timerState() { return load(); }
export function elapsedSec(t = load()) { if (!t) return 0; return Math.floor((t.acc || 0) + (t.running ? (Date.now() - t.start) / 1000 : 0)); }
export function startTimer(info = {}) { const t = load(); if (t?.running) return; save({ ...(t || {}), ...info, start: Date.now(), acc: t?.acc || 0, running: true }); }
export function pauseTimer() { const t = load(); if (!t?.running) return; save({ ...t, acc: elapsedSec(t), running: false }); }
export function resetTimer() { save(null); }
export function fmtSec(s) { const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' : '') + String(m).padStart(h ? 2 : 1, '0') + ':' + String(x).padStart(2, '0'); }

let onStop = null;
export function setTimerStopHandler(fn) { onStop = fn; }
function tick() {
  const el = document.getElementById('timer-pill'); if (!el) return;
  const t = load();
  if (!t) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `<span class="tp-t">⏱ ${fmtSec(elapsedSec(t))}</span>${t.title ? `<span class="tp-b">${t.title.replace(/</g, '&lt;').slice(0, 14)}</span>` : ''}
    <button data-t="${t.running ? 'pause' : 'resume'}">${t.running ? '일시정지' : '계속'}</button><button data-t="stop">기록</button><button data-t="x" aria-label="타이머 취소">✕</button>`;
}
setInterval(tick, 1000);
document.addEventListener('click', e => {
  const b = e.target.closest('#timer-pill [data-t]'); if (!b) return;
  const a = b.dataset.t;
  if (a === 'pause') pauseTimer();
  else if (a === 'resume') startTimer();
  else if (a === 'x') { import('./app.js').then(m => m.confirmBox('타이머를 취소할까요?', '취소하기')).then(ok => { if (ok) resetTimer(); }); }
  else if (a === 'stop') { const t = load(); pauseTimer(); const min = Math.max(1, Math.round(elapsedSec() / 60)); onStop?.(min, t); }
});
tick();
