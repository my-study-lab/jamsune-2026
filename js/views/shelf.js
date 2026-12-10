// 나의 책장: 아이별 읽은 책 (표지 중심)
import { S } from '../state.js';
import { ready, openModal } from '../app.js';
import { esc, fmtMin, fmtDate, stars } from '../util.js';
import { shelf, areaInfo, areaLabel, readPages, bookProgress } from '../model.js';
import { coverImg, kindLabel } from '../render.js';
import { openReadForm, openBookForm } from './record.js';

const st = { kind: 'all', status: 'all', q: '', year: '', month: '', view: 'grid' };

export function mount(root) {
  function draw() {
    if (!ready()) { root.innerHTML = '<div class="loading">불러오는 중…</div>'; return; }
    const all = shelf(S.months, S.books);
    const years = [...new Set(all.flatMap(s => s.recs.map(r => r.date.slice(0, 4))))].sort().reverse();
    const list = all.filter(s => {
      const b = s.book;
      if (st.kind === 'en' && !(b.lang === 'en' && (b.kind || 'book') === 'book')) return false;
      if (st.kind === 'ko' && !(b.lang !== 'en' && (b.kind || 'book') === 'book')) return false;
      if (st.kind === 'media' && (b.kind || 'book') === 'book') return false;
      if (st.status !== 'all' && s.status !== st.status) return false;
      if (st.q && !((b.title || '') + ' ' + (b.author || '') + ' ' + (b.series || '')).toLowerCase().includes(st.q.toLowerCase())) return false;
      if (st.year || st.month) {
        const pre = st.year + (st.month ? '-' + st.month.padStart(2, '0') : '');
        if (!s.recs.some(r => st.year ? r.date.startsWith(pre) : r.date.slice(5, 7) === st.month.padStart(2, '0'))) return false;
      }
      return true;
    });
    const done = list.filter(s => s.done > 0).length;
    root.innerHTML = `<div class="card">
      <div class="seg" id="sh-k">${[['all', '전체'], ['en', '영어책'], ['ko', '한글책'], ['media', '영상·오디오']].map(([k, v]) => `<button data-k="${k}" class="${st.kind === k ? 'on' : ''}">${v}</button>`).join('')}</div>
      <div class="row gap wrap mt">
        <div class="seg" id="sh-s">${[['all', '모두'], ['reading', '읽는 중'], ['done', '완독']].map(([k, v]) => `<button data-s="${k}" class="${st.status === k ? 'on' : ''}">${v}</button>`).join('')}</div>
        <select id="sh-y"><option value="">전체 연도</option>${years.map(y => `<option${st.year === y ? ' selected' : ''}>${y}</option>`).join('')}</select>
        <select id="sh-m"><option value="">전체 월</option>${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}"${st.month === String(i + 1) ? ' selected' : ''}>${i + 1}월</option>`).join('')}</select>
        <button class="btn small" id="sh-v">${st.view === 'grid' ? '목록으로' : '표지로'}</button>
      </div>
      <input id="sh-q" class="mt" placeholder="제목·저자·시리즈 검색" value="${esc(st.q)}">
      <div class="note">${list.length}권 · 완독 ${done}권 · 누적 ${fmtMin(list.reduce((s, x) => s + x.min, 0), '0분')}</div></div>
      <div class="card">${list.length ? (st.view === 'grid'
        ? `<div class="shelf">${list.map(s => `<button class="sb" data-b="${esc(s.bookId)}">${coverImg(s.book)}${s.status === 'done' ? '<span class="badge">완독</span>' : ''}<span class="t">${esc(s.book.title)}</span></button>`).join('')}</div>`
        : `<ul class="results">${list.map(s => `<li data-b="${esc(s.bookId)}">${coverImg(s.book, 'cov sm')}<div><b>${esc(s.book.title)}</b><div class="dim small">${kindLabel(s.book)} · ${s.status === 'done' ? '완독' : '읽는 중'} · ${fmtMin(s.min)} · ${s.first}~${s.last}${s.rereads ? ` · 재독 ${s.rereads}회` : ''}</div></div></li>`).join('')}</ul>`)
        : '<div class="empty">조건에 맞는 책이 없어요.</div>'}</div>`;
    root.querySelector('#sh-k').onclick = e => { const b = e.target.closest('[data-k]'); if (b) { st.kind = b.dataset.k; draw(); } };
    root.querySelector('#sh-s').onclick = e => { const b = e.target.closest('[data-s]'); if (b) { st.status = b.dataset.s; draw(); } };
    root.querySelector('#sh-y').onchange = e => { st.year = e.target.value; draw(); };
    root.querySelector('#sh-m').onchange = e => { st.month = e.target.value; draw(); };
    root.querySelector('#sh-v').onclick = () => { st.view = st.view === 'grid' ? 'list' : 'grid'; draw(); };
    const q = root.querySelector('#sh-q');
    q.oninput = () => { st.q = q.value; clearTimeout(q._t); q._t = setTimeout(() => { draw(); const n = root.querySelector('#sh-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 300); };
    root.querySelectorAll('[data-b]').forEach(b => b.onclick = () => detail(all.find(s => s.bookId === b.dataset.b)));
  }
  const progHtml = p => p.total ? `<div class="progress mt"><div class="pbar"><i style="width:${p.pct}%"></i></div><span class="small">${p.done ? '완독' : '지금 회차'} · 읽은 쪽 <b>${p.read}</b> / ${p.total}쪽 · 남은 쪽 <b>${p.left}</b>쪽 · <b>${p.pct}%</b></span></div>` : '<div class="dim small mt">전체 쪽수를 넣으면 진행률이 보여요.</div>';
  function detail(s) {
    const b = s.book;
    const m = openModal({ title: '책 정보', wide: true, body: `<div class="readhead">${coverImg(b)}<div><b>${esc(b.title)}</b><div class="dim small">${esc(b.author || '')} ${b.publisher ? '· ' + esc(b.publisher) : ''}</div>
      <div class="small">${kindLabel(b)}${b.level ? ` · 레벨 ${esc(b.level)}` : ''}${b.series ? ` · ${esc(b.series)}` : ''}${b.pages ? ` · ${b.pages}쪽` : ''}${b.isbn ? ` · ISBN ${b.isbn}` : ''}</div></div></div>
      <div class="kpis"><div><small>누적 시간</small><b>${fmtMin(s.min, '0분')}</b></div><div><small>읽은 쪽</small><b>${s.pages}쪽</b></div><div><small>상태</small><b>${s.status === 'done' ? '완독' : '읽는 중'}</b></div><div><small>재독</small><b>${s.rereads}회</b></div></div>
      ${progHtml(bookProgress(S.months, S.books, s.bookId))}
      <div class="small mt">시작일 ${s.first} · ${s.finished ? '완독일 ' + s.finished : '아직 완독 전'} ${s.rating ? ' · ' + stars(s.rating) : ''}</div>
      <div class="ch mt">독서 기록 ${s.recs.length}건</div>
      <ul class="rlist">${[...s.recs].reverse().map(r => `<li data-r="${r.id}"><div><b>${r.date}</b> · ${esc(areaLabel(areaInfo(S.kid, r.areaId)))} · ${fmtMin(r.min)}${readPages(r) ? ` · ${r.pFrom && r.pTo ? `${r.pFrom}~${r.pTo}쪽` : readPages(r) + '쪽'}` : ''}${r.status === 'done' ? ' · <span class="tag done">완독</span>' : ''}${r.memo ? `<div class="dim small">${esc(r.memo)}</div>` : ''}</div><span class="chev">›</span></li>`).join('')}</ul>
      <div class="row end gap mt"><button class="btn" id="bd-edit">책 정보 수정</button><button class="btn primary" id="bd-add">새 기록 추가</button></div>` });
    m.el.querySelector('#bd-add').onclick = () => { m.close(); openReadForm({ bookId: s.bookId }); };
    m.el.querySelector('#bd-edit').onclick = () => { m.close(); openBookForm(S.books[s.bookId] || b, null, s.bookId); };
    m.el.querySelectorAll('[data-r]').forEach(li => li.onclick = () => { m.close(); openReadForm({ rec: s.recs.find(r => r.id === li.dataset.r) }); });
  }
  draw();
  return { update: () => { if (!document.querySelector('.modal-bg') && document.activeElement?.id !== 'sh-q') draw(); } };
}
