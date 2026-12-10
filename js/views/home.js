import { S, settings } from '../state.js';
import { ready, go } from '../app.js';
import { esc, today, fmtDate, fmtMin, ymOf, daysInMonth, addDays } from '../util.js';
import { dayStatus, shelf, rangeStats, bookOf, bookProgress } from '../model.js';
import { todayTable, coverImg, kindLabel } from '../render.js';
import { addSampleData } from '../data.js';
import { openReadForm } from './record.js';

const pctTag = id => { const p = bookProgress(S.months, S.books, id); return p.pct != null && !p.done ? ` · ${p.pct}%` : ''; };
const pbar = id => { const p = bookProgress(S.months, S.books, id); return p.pct != null && !p.done ? `<span class="pbar"><i style="width:${p.pct}%"></i></span>` : ''; };
export function mount(root) {
  const draw = () => {
    if (!ready()) { root.innerHTML = '<div class="loading">불러오는 중…</div>'; return; }
    const t = today(), ym = ymOf(t);
    const st = dayStatus(S.months, t);
    const monthDays = Number(t.slice(8));
    const ms = rangeStats(S.kid, S.months, S.books, `${ym}-01`, t);
    const reading = shelf(S.months, S.books).filter(s => s.status === 'reading').slice(0, 12);
    const empty = !Object.keys(S.months).length;
    root.innerHTML = `
      <div class="card">
        <div class="row between"><b>${fmtDate(t)}</b><span class="tag ${st}">${st === 'done' ? '작성 완료' : st === 'draft' ? '작성 중' : '미작성'}</span></div>
        <div class="row gap mt"><button class="btn primary" data-go="write">오늘 포트폴리오 쓰기</button><button class="btn" data-go="record">책 기록하기</button><button class="btn" data-go="view">조회</button></div>
      </div>
      ${empty ? `<div class="card"><p>아직 기록이 없어요. 오늘의 학습부터 기록해 보세요.</p>
        <p class="dim small">어떻게 보이는지 먼저 보고 싶다면 예시 데이터를 넣을 수 있어요. 예시 데이터에는 '예시' 표시가 붙고, 환경설정에서 한 번에 지울 수 있어요.</p>
        <button class="btn" id="sample">예시 데이터 넣어 보기</button></div>` : ''}
      ${reading.length ? `<div class="card"><div class="ch">이어 읽기 <span class="dim small">눌러서 바로 기록</span></div>
        <div class="hscroll">${reading.map(s => `<button class="bk" data-book="${esc(s.bookId)}">${coverImg(s.book)}<span>${esc(s.book.title || '')}</span><small>${kindLabel(s.book)} · ${fmtMin(s.min)}${pctTag(s.bookId)}</small>${pbar(s.bookId)}</button>`).join('')}</div></div>` : ''}
      <div class="card"><div class="ch">오늘 결과분석</div>${todayTable(t)}</div>
      <div class="card"><div class="ch">${Number(ym.slice(5))}월 요약</div>
        <div class="kpis">
          <div><small>작성 완료</small><b>${ms.doneDays}일</b><small>${Math.round(ms.doneDays / monthDays * 100)}%</small></div>
          <div><small>영어</small><b>${fmtMin(ms.en, '0분')}</b></div>
          <div><small>영어 외</small><b>${fmtMin(ms.etc, '0분')}</b></div>
          <div><small>완독</small><b>${ms.reading.en.done + ms.reading.ko.done}권</b><small>영${ms.reading.en.done}·한${ms.reading.ko.done}</small></div>
        </div></div>`;
    root.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go, b.dataset.go === 'write' ? { d: t } : {}));
    root.querySelectorAll('[data-book]').forEach(b => b.onclick = () => openReadForm({ bookId: b.dataset.book, date: t }));
    const sb = root.querySelector('#sample');
    if (sb) sb.onclick = async () => { sb.disabled = true; sb.textContent = '넣는 중…'; await addSampleData(); };
  };
  draw();
  return { update: draw };
}
