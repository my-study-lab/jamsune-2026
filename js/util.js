// 공통 도우미 함수 (날짜, 시간 표시, HTML 정리 등)

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function uid(prefix = '') {
  const t = Date.now().toString(36);
  const r = Math.random().toString(36).slice(2, 8);
  return prefix + t + r;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- 날짜 ----------
const pad = n => String(n).padStart(2, '0');
export function ymd(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function parseYmd(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function today() { return ymd(new Date()); }
export function addDays(s, n) { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); }
export function ymOf(s) { return s.slice(0, 7); }
export function addMonths(ym, n) { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }
export function daysInMonth(ym) { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); }
export const WD = ['일', '월', '화', '수', '목', '금', '토'];
export function weekdayIdx(s) { return parseYmd(s).getDay(); } // 0=일
export function monIdx(s) { return (weekdayIdx(s) + 6) % 7; } // 0=월 ... 6=일
export function weekStart(s) { return addDays(s, -monIdx(s)); } // 월요일
export function weekDates(s) { const st = weekStart(s); return [0, 1, 2, 3, 4, 5, 6].map(i => addDays(st, i)); }
export function fmtDate(s, withYear = true) {
  const d = parseYmd(s);
  return `${withYear ? d.getFullYear() + '년 ' : ''}${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})`;
}
export function fmtShort(s) { const d = parseYmd(s); return `${d.getMonth() + 1}.${d.getDate()}`; }
export function dateRange(a, b) { const out = []; for (let s = a; s <= b; s = addDays(s, 1)) out.push(s); return out; }
// 학년도: 3월 ~ 다음해 2월
export function schoolYearOf(s) { const [y, m] = s.split('-').map(Number); return m >= 3 ? y : y - 1; }
export function schoolYearMonths(y) { const out = []; for (let i = 0; i < 12; i++) out.push(addMonths(`${y}-03`, i)); return out; }

// ---------- 시간 ----------
export function fmtMin(min, empty = '-') {
  min = Math.round(min || 0);
  if (!min) return empty;
  const h = Math.floor(min / 60), m = min % 60;
  if (h && m) return `${h}시간 ${m}분`;
  if (h) return `${h}시간`;
  return `${m}분`;
}
export function fmtHM(min, empty = '-') { // 짧은 표기 1:30
  min = Math.round(min || 0);
  if (!min) return empty;
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h}h ${pad(m)}m` : `${m}m`;
}
export function pct(a, b) { return b > 0 ? Math.round((a / b) * 100) : null; }

// ---------- HTML 정리 (서식은 굵게/기울임/밑줄/색/목록만 허용) ----------
const ALLOWED = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'BR', 'DIV', 'P', 'UL', 'OL', 'LI', 'SPAN', 'FONT']);
export function sanitizeHtml(html) {
  if (!html) return '';
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const walk = node => {
    for (const ch of Array.from(node.childNodes)) {
      if (ch.nodeType === 1) {
        if (!ALLOWED.has(ch.tagName)) {
          if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'IMG', 'SVG', 'VIDEO', 'AUDIO'].includes(ch.tagName)) { ch.remove(); continue; }
          walk(ch);
          ch.replaceWith(...Array.from(ch.childNodes));
          continue;
        }
        const color = ch.getAttribute('color') || (ch.style && ch.style.color) || '';
        for (const a of Array.from(ch.attributes)) ch.removeAttribute(a.name);
        if (color && /^(#[0-9a-f]{3,8}|rgb\([\d,\s]+\)|[a-z]+)$/i.test(color.trim())) ch.setAttribute('style', `color:${color.trim()}`);
        walk(ch);
      } else if (ch.nodeType !== 3) ch.remove();
    }
  };
  walk(tpl.content);
  return tpl.innerHTML.trim();
}
export function htmlToText(html) {
  if (!html) return '';
  const d = document.createElement('div');
  d.innerHTML = html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p|li)>/gi, '\n');
  return d.textContent.replace(/\n{3,}/g, '\n\n').trim();
}
export function isEmptyHtml(html) { return !htmlToText(html || ''); }

// ---------- UI 도우미 ----------
let toastTimer;
export function toast(msg, ms = 2000) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

export function debounce(fn, ms) {
  let t; const f = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  f.flush = (...a) => { clearTimeout(t); fn(...a); };
  f.cancel = () => clearTimeout(t);
  return f;
}

export async function copyRich(html, text) {
  try {
    if (window.ClipboardItem && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' }),
      })]);
    } else {
      await navigator.clipboard.writeText(text);
    }
    toast('복사했어요. 원하는 곳에 붙여넣기 하세요.');
    return true;
  } catch (e) {
    // 권한이 없을 때: 임시 텍스트 상자로 복사
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { }
    ta.remove();
    toast(ok ? '복사했어요.' : '복사하지 못했어요. 길게 눌러 직접 복사해 주세요.');
    return ok;
  }
}

export function download(filename, content, type = 'text/plain') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// 사진 줄이기: 긴 변 maxSide, JPEG 품질 조절해서 maxBytes 이하로
export async function compressImage(file, maxSide = 1280, maxBytes = 650000) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const make = (side, q) => {
      const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
      return c.toDataURL('image/jpeg', q);
    };
    let side = maxSide, q = 0.72, data = make(side, q);
    while (data.length > maxBytes && (q > 0.4 || side > 600)) {
      if (q > 0.45) q -= 0.1; else side = Math.round(side * 0.8);
      data = make(side, q);
    }
    const thumb = make(240, 0.6);
    return { data, thumb };
  } finally { URL.revokeObjectURL(url); }
}

export function stars(n, max = 5) {
  n = Math.round(n || 0);
  return n ? '★'.repeat(n) + '<span class="dim">' + '★'.repeat(Math.max(0, max - n)) + '</span>' : '';
}
