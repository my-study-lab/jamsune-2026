// 포트폴리오 조회: 일별 / 영역별 / 월간 학습시간 / 연간 총시간 / 일평균시간 / 기간 조회
import { S, settings } from '../state.js';
import { ready, go, openModal, showPhoto } from '../app.js';
import { esc, today, addDays, ymOf, addMonths, daysInMonth, fmtDate, fmtMin, fmtHM, WD, parseYmd, copyRich, schoolYearOf, schoolYearMonths, dateRange, pct } from '../util.js';
import { dayStatus, areasForDay, areaMinutes, readsOn, getDay, sortedAreas, areaInfo, areaLabel, monthlyTable, rangeStats, dayTotals, hasRecord } from '../model.js';
import { portfolioHtml, todayTable, weeklyTable, daySummary, portfolioCopy, tableCopy, stackedBars, EN_COLOR, ETC_COLOR } from '../render.js';
import { photosForDay, cachedPhotos } from '../data.js';

const st = { tab: 'day', date: today(), ym: ymOf(today()), filter: null, range: 'recent', sy: schoolYearOf(today()), from: addDays(today(), -6), to: today(), mfilter: 'all' };

export function calendarHtml(ym, sel, { dots = true } = {}) {
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(y, m - 1, 1).getDay();
  const n = daysInMonth(ym), t = today();
  let cells = '';
  for (let i = 0; i < first; i++) cells += '<span class="cd empty"></span>';
  let done = 0;
  for (let d = 1; d <= n; d++) {
    const ds = `${ym}-${String(d).padStart(2, '0')}`;
    const s = dayStatus(S.months, ds);
    if (s === 'done') done++;
    let dd = '';
    if (dots && s !== 'none') {
      const reads = readsOn(S.months, ds);
      const as = areasForDay(S.kid, S.months, ds).filter(a => areaMinutes(S.months, ds, a.id, reads).total > 0).slice(0, 6);
      dd = `<i class="dots">${as.map(a => `<b style="background:${a.color}"></b>`).join('')}</i>`;
    }
    const wd = (first + d - 1) % 7;
    cells += `<button class="cd ${s}${ds === sel ? ' sel' : ''}${ds === t ? ' today' : ''}${wd === 0 ? ' sun' : wd === 6 ? ' sat' : ''}" data-date="${ds}"><span class="n">${d}</span>${dd}</button>`;
  }
  const upto = ym === ymOf(t) ? Number(t.slice(8)) : (ym < ymOf(t) ? n : 0);
  return `<div class="cal">
    <div class="cal-h"><button data-ym="-12" aria-label="이전 해">«</button><button data-ym="-1" aria-label="이전 달">‹</button><b>${y}년 ${m}월</b><button data-ym="1" aria-label="다음 달">›</button><button data-ym="12" aria-label="다음 해">»</button><button class="todaybtn" data-ym="0">오늘</button></div>
    <div class="cal-w">${WD.map(w => `<span>${w}</span>`).join('')}</div>
    <div class="cal-g">${cells}</div>
    <div class="cal-f"><span><i class="lg draft"></i>작성 중</span><span><i class="lg done">✓</i>완료</span><span class="grow"></span>완료 <b>${done}일</b>${upto ? ` / ${upto}일 (${Math.round(done / upto * 100)}%)` : ''}</div>
  </div>`;
}

export function mount(root, params) {
  if (params.d) { st.date = params.d; st.ym = ymOf(params.d); }
  if (params.tab) st.tab = params.tab;
  const TABS = [['day', '일별 보기'], ['area', '영역별 보기'], ['month', '월간 학습시간'], ['year', '연간 총시간'], ['avg', '일평균시간'], ['range', '기간 조회']];

  function draw() {
    if (!ready()) { root.innerHTML = '<div class="loading">불러오는 중…</div>'; return; }
    root.innerHTML = `<div class="tabs scroll-x">${TABS.map(([k, v]) => `<button data-tab="${k}" class="${k === st.tab ? 'on' : ''}">${v}</button>`).join('')}</div><div id="vw"></div>`;
    root.querySelector('.tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { st.tab = b.dataset.tab; draw(); } };
    const el = root.querySelector('#vw');
    ({ day: dayTab, area: areaTab, month: monthTab, year: () => yearTab(el, false), avg: () => yearTab(el, true), range: rangeTab })[st.tab](el);
    attachPhotoViewer(el);
  }

  function bindCal(el, onPick) {
    el.querySelectorAll('[data-ym]').forEach(b => b.onclick = () => { const n = Number(b.dataset.ym); if (n === 0) { st.ym = ymOf(today()); st.date = today(); } else st.ym = addMonths(st.ym, n); draw(); });
    el.querySelectorAll('.cal [data-date]').forEach(b => b.onclick = () => onPick(b.dataset.date));
  }
  function filterChips(date) {
    const areas = areasForDay(S.kid, S.months, date);
    return `<div class="chips" id="fchips"><button data-fa="all" class="${!st.filter ? 'on' : ''}">전체</button><button data-fa="en">영어</button>${areas.map(a => `<button data-fa="${a.id}" class="${st.filter?.has(a.id) && st.filter.size === 1 ? 'on' : ''}">${esc(a.name)}</button>`).join('')}</div>`;
  }
  function bindChips(el) {
    const c = el.querySelector('#fchips'); if (!c) return;
    c.onclick = e => {
      const b = e.target.closest('[data-fa]'); if (!b) return;
      const v = b.dataset.fa;
      if (v === 'all') st.filter = null;
      else if (v === 'en') st.filter = new Set(sortedAreas(S.kid, { inactive: true, deleted: true }).filter(a => a.group === 'en').map(a => a.id));
      else st.filter = new Set([v]);
      draw();
    };
  }

  async function withPhotos(el, date) {
    const day = getDay(S.months, date);
    const ids = Object.values(day?.entries || {}).flatMap(e => e.photos || []);
    if (!ids.length) return;
    const map = cachedPhotos(date) || await photosForDay(date).catch(() => ({}));
    el.querySelectorAll(`.pf[data-date="${date}"] [data-photo]`).forEach(p => { const src = map[p.dataset.photo]; if (src && p.tagName !== 'IMG') p.outerHTML = `<img class="ph" data-photo="${p.dataset.photo}" src="${src}" alt="학습 사진">`; });
  }

  // ----- 일별 보기 -----
  function dayTab(el) {
    const d = st.date;
    el.innerHTML = `<div class="split"><div class="card">${calendarHtml(st.ym, d)}</div><div class="card">${daySummary(d)}</div></div>
      <div class="card">
        <div class="row between wrap gap"><b>${fmtDate(d)}</b><span class="row gap wrap"><button class="btn small primary" id="v-edit">수정·추가</button><button class="btn small" data-c="en">영어 복사</button><button class="btn small" data-c="all">전체 복사</button><button class="btn small" id="v-print">인쇄</button></span></div>
        ${filterChips(d)}
        ${portfolioHtml(d, { filter: st.filter, photos: cachedPhotos(d) })}
      </div>
      <div class="card"><div class="ch">Today 결과분석 <button class="btn tiny" data-t="today">복사</button></div>${todayTable(d)}</div>
      <div class="card"><div class="ch">Weekly 결과분석 <button class="btn tiny" data-t="weekly">복사</button></div>${weeklyTable(d, settings().avgMode || 'recorded')}</div>`;
    bindCal(el, ds => { st.date = ds; draw(); });
    bindChips(el);
    el.querySelector('#v-edit').onclick = () => go('write', { d });
    el.querySelector('#v-print').onclick = () => go('print', { from: d, to: d });
    el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { const c = portfolioCopy(d, { onlyEn: b.dataset.c === 'en' }); copyRich(c.html, c.text); });
    el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { const c = tableCopy(el.querySelector(`table[data-copy="${b.dataset.t}"]`)); copyRich(c.html, c.text); });
    withPhotos(el, d);
  }

  // ----- 영역별 보기 -----
  function rangeDates() {
    const t = today();
    if (st.range === 'w1') return dateRange(addDays(t, -6), t).reverse();
    if (st.range === 'w2') return dateRange(addDays(t, -13), t).reverse();
    if (st.range === 'this') return dateRange(`${ymOf(t)}-01`, t).reverse();
    if (st.range === 'last') { const ym = addMonths(ymOf(t), -1); return dateRange(`${ym}-01`, `${ym}-${daysInMonth(ym)}`).reverse(); }
    // 최근 기록: 기록이 있는 최근 7일
    const out = []; for (let i = 0; i < 120 && out.length < 7; i++) { const d = addDays(t, -i); if (hasRecord(S.months, d)) out.push(d); }
    return out;
  }
  function areaTab(el) {
    const dates = rangeDates().filter(d => hasRecord(S.months, d));
    const R = [['recent', '최근 기록'], ['w1', '1주일'], ['w2', '2주일'], ['last', '지난달'], ['this', '이번달']];
    const tot = {}; let all = 0;
    for (const d of dates) { const reads = readsOn(S.months, d); for (const a of areasForDay(S.kid, S.months, d)) { if (st.filter && !st.filter.has(a.id)) continue; const t = areaMinutes(S.months, d, a.id, reads).total; tot[a.id] = (tot[a.id] || 0) + t; all += t; } }
    el.innerHTML = `<div class="card"><div class="seg">${R.map(([k, v]) => `<button data-r="${k}" class="${st.range === k ? 'on' : ''}">${v}</button>`).join('')}</div>${filterChips(today())}</div>
      ${dates.length ? dates.map(d => `<div class="card">${portfolioHtml(d, { filter: st.filter, photos: cachedPhotos(d) })}</div>`).join('') : '<div class="card empty">기록이 없어요.</div>'}
      <div class="card"><div class="ch">기간 합계</div><table class="mini"><tbody>${Object.entries(tot).filter(([, v]) => v).map(([id, v]) => `<tr><th>${esc(areaInfo(S.kid, id).name)}</th><td>${fmtMin(v)}</td></tr>`).join('')}<tr class="total"><th>전체</th><td><b>${fmtMin(all, '0분')}</b></td></tr></tbody></table></div>`;
    el.querySelector('.seg').onclick = e => { const b = e.target.closest('[data-r]'); if (b) { st.range = b.dataset.r; draw(); } };
    bindChips(el);
    dates.forEach(d => withPhotos(el, d));
  }

  // ----- 월간 학습시간 -----
  function monthTab(el) {
    const ym = st.ym, n = daysInMonth(ym), t = today();
    const upto = ym === ymOf(t) ? Number(t.slice(8)) : (ym < ymOf(t) ? n : 0);
    const areas = sortedAreas(S.kid);
    const dates = dateRange(`${ym}-01`, `${ym}-${String(n).padStart(2, '0')}`);
    const daysDone = areas.map(a => dates.filter(d => areaMinutes(S.months, d, a.id).total > 0).length);
    const chart = stackedBars(areas.map(a => a.name), [
      { name: '진행일수', color: EN_COLOR, values: daysDone },
      { name: '안 한 날', color: '#c9cfc9', values: daysDone.map(v => Math.max(0, upto - v)) },
    ], { unit: v => v + '일', height: 170, axisFmt: v => Math.round(v) + '', ceil: v => Math.max(4, Math.ceil(v / 4) * 4), showTotal: false });
    const showGroup = st.mfilter;
    const [y, m] = ym.split('-').map(Number);
    const first = new Date(y, m - 1, 1).getDay();
    let cells = ''; for (let i = 0; i < first; i++) cells += '<div class="mc empty"></div>';
    for (const d of dates) {
      const reads = readsOn(S.months, d);
      const as = areasForDay(S.kid, S.months, d).map(a => ({ a, t: areaMinutes(S.months, d, a.id, reads).total })).filter(x => x.t > 0);
      const tot = dayTotals(S.kid, S.months, d);
      const lines = [];
      if (showGroup === 'all') { if (tot.en) lines.push(['영어', tot.en]); as.filter(x => x.a.group !== 'en').forEach(x => lines.push([x.a.name, x.t])); }
      else if (showGroup === 'en') as.filter(x => x.a.group === 'en').forEach(x => lines.push([x.a.name, x.t]));
      else as.filter(x => x.a.id === showGroup).forEach(x => lines.push([x.a.name, x.t]));
      const wd = parseYmd(d).getDay();
      cells += `<button class="mc${d === t ? ' today' : ''}" data-date="${d}"><div class="mc-h"><span class="${wd === 0 ? 'sun' : wd === 6 ? 'sat' : ''}">${Number(d.slice(8))}</span>${tot.all ? `<b>총 ${fmtHM(tot.all)}</b>` : ''}</div>${lines.map(([nm, v]) => `<div class="mc-l"><span>${esc(nm)}</span><span>${fmtHM(v)}</span></div>`).join('')}</button>`;
    }
    el.innerHTML = `<div class="card"><div class="cal-h"><button data-ym="-1">‹</button><b>${y}년 ${m}월</b><button data-ym="1">›</button><button class="todaybtn" data-ym="0">이번 달</button></div>
      <div class="ch">${m}월 학습 진행일 <span class="dim small">(${upto}일 기준)</span></div>${chart}
      <div class="scroll-x"><table class="mini mt" data-copy="mchart"><thead><tr><th>영역</th>${areas.map(a => `<th>${esc(a.name)}</th>`).join('')}</tr></thead><tbody><tr><th>진행일수</th>${daysDone.map(v => `<td>${v}</td>`).join('')}</tr><tr><th>진행률</th>${daysDone.map(v => `<td>${upto ? Math.round(v / upto * 100) + '%' : '-'}</td>`).join('')}</tr></tbody></table></div>
      <button class="btn tiny mt" data-t="mchart">복사</button></div>
      <div class="card"><div class="ch">${m}월 학습시간</div>
      <div class="chips"><button data-mf="all" class="${showGroup === 'all' ? 'on' : ''}">전체</button><button data-mf="en" class="${showGroup === 'en' ? 'on' : ''}">영어</button>${areas.filter(a => a.group !== 'en').map(a => `<button data-mf="${a.id}" class="${showGroup === a.id ? 'on' : ''}">${esc(a.name)}</button>`).join('')}</div>
      <div class="scroll-x"><div class="mcal"><div class="cal-w">${WD.map(w => `<span>${w}</span>`).join('')}</div><div class="mgrid">${cells}</div></div></div>
      <button class="btn tiny mt" id="mcopy">월간 표 복사</button></div>`;
    el.querySelectorAll('[data-ym]').forEach(b => b.onclick = () => { const k = Number(b.dataset.ym); st.ym = k ? addMonths(st.ym, k) : ymOf(today()); draw(); });
    el.querySelectorAll('[data-mf]').forEach(b => b.onclick = () => { st.mfilter = b.dataset.mf; draw(); });
    el.querySelectorAll('.mc[data-date]').forEach(b => b.onclick = () => dayPopup(b.dataset.date));
    el.querySelector('[data-t="mchart"]').onclick = () => { const c = tableCopy(el.querySelector('table[data-copy="mchart"]')); copyRich(c.html, c.text); };
    el.querySelector('#mcopy').onclick = () => {
      const rows = [['날짜', ...areas.map(a => a.name), '합계']];
      for (const d of dates) { const reads = readsOn(S.months, d); const v = areas.map(a => areaMinutes(S.months, d, a.id, reads).total); if (v.some(Boolean)) rows.push([d.slice(5), ...v.map(x => fmtHM(x)), fmtHM(dayTotals(S.kid, S.months, d).all)]); }
      const tbl = document.createElement('table'); tbl.innerHTML = rows.map((r, i) => `<tr>${r.map(c => i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`).join('')}</tr>`).join('');
      const c = tableCopy(tbl); copyRich(c.html, c.text);
    };
  }
  function dayPopup(d) {
    const m = openModal({ title: fmtDate(d), wide: true, body: `${portfolioHtml(d, { photos: cachedPhotos(d) })}<div class="row end gap mt"><button class="btn" id="dp-view">일별 보기</button><button class="btn primary" id="dp-edit">수정</button></div>` });
    m.el.querySelector('#dp-edit').onclick = () => { m.close(); go('write', { d }); };
    m.el.querySelector('#dp-view').onclick = () => { m.close(); st.tab = 'day'; st.date = d; st.ym = ymOf(d); draw(); };
    withPhotos(m.el, d); attachPhotoViewer(m.el);
  }

  // ----- 연간 총시간 / 일평균시간 (학년도: 3월~다음해 2월) -----
  function yearTab(el, avg) {
    const blocks = [st.sy, st.sy - 1];
    el.innerHTML = `<div class="card"><div class="cal-h"><button data-sy="-1">‹</button><b>${st.sy}학년도 (${st.sy}.3 ~ ${st.sy + 1}.2)</b><button data-sy="1">›</button></div>
      <div class="note">${avg ? '일평균 = 그 달 학습시간 ÷ 기록한 날 수 (연간은 1년 전체 기록일 기준)' : '각 달의 영역별 학습시간 합계예요.'}</div></div>
      ${blocks.map(y => yearBlock(y, avg)).join('')}`;
    el.querySelectorAll('[data-sy]').forEach(b => b.onclick = () => { st.sy += Number(b.dataset.sy); draw(); });
    el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { const c = tableCopy(el.querySelector(`table[data-copy="${b.dataset.t}"]`)); copyRich(c.html, c.text); });
  }
  function yearBlock(y, avg) {
    const months = schoolYearMonths(y);
    const { cols, areas } = monthlyTable(S.kid, S.months, S.books, months);
    const yearRec = cols.reduce((s, c) => s + c.s.recDays, 0);
    const v = (min, rec) => avg ? (rec ? min / rec : 0) : min;
    const cell = (min, rec) => `<td>${fmtHM(v(min, rec))}</td>`;
    const byArea = (c, id) => c.s.areas.find(a => a.id === id)?.total || 0;
    const sumY = f => cols.reduce((s, c) => s + f(c), 0);
    const en = areas.filter(a => a.group === 'en'), etc = areas.filter(a => a.group !== 'en');
    const yrs = [...new Set(months.map(m => m.slice(0, 4)))];
    const head = `<tr><th rowspan="2" class="sticky">구분</th>${yrs.map(yy => `<th colspan="${months.filter(m => m.startsWith(yy)).length}">${yy}년</th>`).join('')}<th rowspan="2">${avg ? '연간<br><small>(총기록일)</small>' : '연간 누계'}</th></tr><tr>${months.map(m => `<th>${Number(m.slice(5))}월</th>`).join('')}</tr>`;
    const row = (name, f, cls = '') => `<tr class="${cls}"><th class="sticky">${esc(name)}</th>${cols.map(c => cell(f(c), c.s.recDays)).join('')}${cell(sumY(f), yearRec)}</tr>`;
    const hasAny = cols.some(c => c.s.all > 0);
    return `<div class="card"><div class="ch">${y}학년도 ${avg ? '일평균시간' : '총시간'} <button class="btn tiny" data-t="y${y}${avg ? 'a' : 't'}">복사</button></div>
      ${hasAny ? `<div class="tbl-wrap scroll-x"><table class="ana year" data-copy="y${y}${avg ? 'a' : 't'}"><thead>${head}</thead><tbody>
      <tr class="rec"><th class="sticky">기록일수</th>${cols.map(c => `<td>${c.s.recDays ? c.s.recDays + '일' : '-'}</td>`).join('')}<td>${yearRec ? yearRec + '일' : '-'}</td></tr>
      ${en.map(a => row(a.name, c => byArea(c, a.id))).join('')}
      ${en.length ? row('영어 소계', c => c.s.en, 'sub') : ''}
      ${etc.map(a => row(a.name, c => byArea(c, a.id))).join('')}
      ${row('총시간', c => c.s.all, 'total')}
      </tbody></table></div>` : '<div class="empty">이 학년도의 기록이 없어요.</div>'}</div>`;
  }

  // ----- 기간 조회 -----
  function rangeTab(el) {
    const dates = st.from <= st.to ? dateRange(st.from, st.to).filter(d => hasRecord(S.months, d)) : [];
    const rs = rangeStats(S.kid, S.months, S.books, st.from, st.to);
    el.innerHTML = `<div class="card"><div class="row gap wrap"><input type="date" id="rg-from" value="${st.from}"> ~ <input type="date" id="rg-to" value="${st.to}"><button class="btn primary" id="rg-print">기간 인쇄·PDF</button></div>
      <div class="note">${dates.length}일 기록 · 영어 ${fmtMin(rs.en, '0분')} · 영어 외 ${fmtMin(rs.etc, '0분')} · 전체 ${fmtMin(rs.all, '0분')}</div></div>
      ${dates.length > 62 ? '<div class="card note">기간이 길어 앞 62일만 보여줘요. 인쇄는 전체 기간이 포함돼요.</div>' : ''}
      ${dates.slice(0, 62).map(d => `<div class="card">${portfolioHtml(d, { photos: cachedPhotos(d) })}</div>`).join('') || '<div class="card empty">기록이 없어요.</div>'}`;
    el.querySelector('#rg-from').onchange = e => { st.from = e.target.value; draw(); };
    el.querySelector('#rg-to').onchange = e => { st.to = e.target.value; draw(); };
    el.querySelector('#rg-print').onclick = () => go('print', { from: st.from, to: st.to });
    dates.slice(0, 62).forEach(d => withPhotos(el, d));
  }

  function attachPhotoViewer(el) { el.addEventListener('click', e => { const p = e.target.closest('img.ph'); if (p) showPhoto(p.src); }); }

  draw();
  return { update: () => { if (!document.querySelector('.modal-bg')) draw(); } };
}
