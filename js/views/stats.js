// 누적 통계: 일/주/월/연/전체 + 이전 기간 비교 + 월별 변화 그래프
import { S } from '../state.js';
import { ready } from '../app.js';
import { esc, today, addDays, ymOf, addMonths, daysInMonth, weekStart, fmtMin, fmtHM, fmtDate, fmtShort, copyRich, pct, schoolYearOf } from '../util.js';
import { rangeStats, allReads } from '../model.js';
import { stackedBars, tableCopy, EN_COLOR, ETC_COLOR, gauge } from '../render.js';

const st = { p: 'month', anchor: today() };

function periodOf(p, anchor) {
  if (p === 'day') return { from: anchor, to: anchor, label: fmtDate(anchor), prev: addDays(anchor, -1) };
  if (p === 'week') { const s = weekStart(anchor); return { from: s, to: addDays(s, 6), label: `${fmtShort(s)} ~ ${fmtShort(addDays(s, 6))}`, prev: addDays(s, -7) }; }
  if (p === 'month') { const ym = ymOf(anchor); return { from: `${ym}-01`, to: `${ym}-${daysInMonth(ym)}`, label: `${ym.slice(0, 4)}년 ${Number(ym.slice(5))}월`, prev: `${addMonths(ym, -1)}-01` }; }
  if (p === 'year') { const y = anchor.slice(0, 4); return { from: `${y}-01-01`, to: `${y}-12-31`, label: `${y}년`, prev: `${Number(y) - 1}-01-01` }; }
  const first = allReads(S.months)[0]?.date;
  const firstDay = Object.keys(S.months).sort()[0];
  const from = [first, firstDay ? firstDay + '-01' : null].filter(Boolean).sort()[0] || today();
  return { from, to: today(), label: '전체 기간', prev: null };
}

export function mount(root) {
  function draw() {
    if (!ready()) { root.innerHTML = '<div class="loading">불러오는 중…</div>'; return; }
    const per = periodOf(st.p, st.anchor);
    const to = per.to > today() && st.p !== 'day' ? today() : per.to;
    const s = rangeStats(S.kid, S.months, S.books, per.from, to < per.from ? per.from : to);
    const pp = per.prev ? periodOf(st.p, per.prev) : null;
    const ps = pp ? rangeStats(S.kid, S.months, S.books, pp.from, pp.to) : null;
    const diff = (a, b) => { if (!ps) return ''; const d = a - b; return d ? `<small class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'}${fmtHM(Math.abs(d))}</small>` : '<small class="dim">-</small>'; };
    const nDiff = (a, b, u) => { if (!ps) return ''; const d = a - b; return d ? `<small class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}${u}</small>` : ''; };

    // 최근 12개월 변화
    const months = Array.from({ length: 12 }, (_, i) => addMonths(ymOf(today()), i - 11));
    const ms = months.map(ym => rangeStats(S.kid, S.months, S.books, `${ym}-01`, `${ym}-${daysInMonth(ym)}`));
    const chart = stackedBars(months.map(m => Number(m.slice(5)) + '월'), [
      { name: '영어', color: EN_COLOR, values: ms.map(x => x.en) },
      { name: '영어 외', color: ETC_COLOR, values: ms.map(x => x.etc) },
    ]);
    const R = s.reading;
    root.innerHTML = `<div class="card">
      <div class="seg" id="st-p">${[['day', '일간'], ['week', '주간'], ['month', '월간'], ['year', '연간'], ['all', '전체']].map(([k, v]) => `<button data-p="${k}" class="${st.p === k ? 'on' : ''}">${v}</button>`).join('')}</div>
      <div class="cal-h mt">${st.p !== 'all' ? '<button data-n="-1">‹</button>' : ''}<b>${per.label}</b>${st.p !== 'all' ? '<button data-n="1">›</button><button class="todaybtn" data-n="0">오늘</button>' : ''}</div>
      ${ps ? `<div class="note center">▲▼ 는 이전 ${({ day: '날', week: '주', month: '달', year: '해' })[st.p]}과 비교한 값이에요.</div>` : ''}
      <div class="kpis">
        <div><small>전체</small><b>${fmtMin(s.all, '0분')}</b>${diff(s.all, ps?.all)}</div>
        <div><small>영어</small><b>${fmtMin(s.en, '0분')}</b>${diff(s.en, ps?.en)}</div>
        <div><small>영어 외</small><b>${fmtMin(s.etc, '0분')}</b>${diff(s.etc, ps?.etc)}</div>
        <div><small>계획 달성률</small><b>${s.rate == null ? '-' : s.rate + '%'}</b></div>
      </div>
      <div class="kpis">
        <div><small>기록한 날</small><b>${s.recDays}일</b>${nDiff(s.recDays, ps?.recDays, '일')}</div>
        <div><small>포트폴리오 완료</small><b>${s.doneDays}일</b><small>작성 중 ${s.draftDays}일</small></div>
        <div><small>완독</small><b>${R.en.done + R.ko.done}권</b>${nDiff(R.en.done + R.ko.done, ps ? ps.reading.en.done + ps.reading.ko.done : 0, '권')}</div>
        <div><small>독서 시간</small><b>${fmtMin(R.en.min + R.ko.min, '0분')}</b></div>
      </div></div>
      <div class="card"><div class="ch">영역별 학습시간 <button class="btn tiny" data-t="areas">복사</button></div>
      <div class="tbl-wrap scroll-x"><table class="ana" data-copy="areas"><thead><tr><th>영역</th><th>학습시간</th><th>한 날</th><th>계획</th><th>달성률</th>${ps ? '<th>이전 기간</th>' : ''}</tr></thead><tbody>
        ${s.areas.map(a => `<tr><th>${esc(a.name)}</th><td>${fmtHM(a.total)}</td><td>${a.days || '-'}일</td><td>${fmtHM(a.plan)}</td><td class="rate">${gauge(a.rate)}</td>${ps ? `<td>${fmtHM(ps.areas.find(x => x.id === a.id)?.total || 0)}</td>` : ''}</tr>`).join('')}
        <tr class="sub"><th>영어 합계</th><td>${fmtHM(s.en)}</td><td></td><td></td><td></td>${ps ? `<td>${fmtHM(ps.en)}</td>` : ''}</tr>
        <tr class="sub"><th>영어 외 합계</th><td>${fmtHM(s.etc)}</td><td></td><td></td><td></td>${ps ? `<td>${fmtHM(ps.etc)}</td>` : ''}</tr>
        <tr class="total"><th>전체</th><td>${fmtHM(s.all)}</td><td>${s.recDays}일</td><td>${fmtHM(s.plan)}</td><td class="rate">${gauge(s.rate)}</td>${ps ? `<td>${fmtHM(ps.all)}</td>` : ''}</tr>
      </tbody></table></div></div>
      <div class="card"><div class="ch">독서량 <button class="btn tiny" data-t="reading">복사</button></div>
      <table class="ana" data-copy="reading"><thead><tr><th></th><th>독서 기록</th><th>읽은 책</th><th>완독</th><th>독서 시간</th><th>쪽수</th></tr></thead><tbody>
        <tr><th>영어책</th><td>${R.en.recs}회</td><td>${R.en.books}권</td><td>${R.en.done}권</td><td>${fmtHM(R.en.min)}</td><td>${R.en.pages.toLocaleString()}</td></tr>
        <tr><th>한글책</th><td>${R.ko.recs}회</td><td>${R.ko.books}권</td><td>${R.ko.done}권</td><td>${fmtHM(R.ko.min)}</td><td>${R.ko.pages.toLocaleString()}</td></tr>
        <tr class="total"><th>합계</th><td>${R.en.recs + R.ko.recs}회</td><td>${R.en.books + R.ko.books}권</td><td>${R.en.done + R.ko.done}권</td><td>${fmtHM(R.en.min + R.ko.min)}</td><td>${(R.en.pages + R.ko.pages).toLocaleString()}</td></tr>
      </tbody></table><div class="note">독서 기록 수와 완독 권수는 따로 세요. 영상·오디오 자료는 독서량에서 빠지고 학습시간에는 포함돼요.</div></div>
      <div class="card"><div class="ch">월별 학습량 변화 (최근 12개월)</div>${chart}
        <details class="mt"><summary>표로 보기</summary><table class="mini" data-copy="trend"><thead><tr><th>월</th><th>영어</th><th>영어 외</th><th>전체</th><th>기록일</th><th>완독</th></tr></thead><tbody>
        ${months.map((m, i) => `<tr><th>${m}</th><td>${fmtHM(ms[i].en)}</td><td>${fmtHM(ms[i].etc)}</td><td>${fmtHM(ms[i].all)}</td><td>${ms[i].recDays}</td><td>${ms[i].reading.en.done + ms[i].reading.ko.done}</td></tr>`).join('')}</tbody></table>
        <button class="btn tiny" data-t="trend">복사</button></details></div>`;
    root.querySelector('#st-p').onclick = e => { const b = e.target.closest('[data-p]'); if (b) { st.p = b.dataset.p; draw(); } };
    root.querySelectorAll('[data-n]').forEach(b => b.onclick = () => {
      const n = Number(b.dataset.n);
      if (!n) st.anchor = today();
      else if (st.p === 'day') st.anchor = addDays(st.anchor, n);
      else if (st.p === 'week') st.anchor = addDays(st.anchor, 7 * n);
      else if (st.p === 'month') st.anchor = addMonths(ymOf(st.anchor), n) + '-01';
      else if (st.p === 'year') st.anchor = `${Number(st.anchor.slice(0, 4)) + n}-01-01`;
      draw();
    });
    root.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { const c = tableCopy(root.querySelector(`table[data-copy="${b.dataset.t}"]`)); copyRich(c.html, c.text); });
  }
  draw();
  return { update: draw };
}
