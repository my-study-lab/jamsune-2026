// 여러 화면에서 함께 쓰는 표시 부품: 포트폴리오 상세, 결과분석 표, 복사용 글, 그래프
import { S } from './state.js';
import { esc, fmtMin, fmtHM, fmtDate, fmtShort, WD, htmlToText, isEmptyHtml, stars, pct, ymOf, daysInMonth } from './util.js';
import { areasForDay, areaMinutes, readsOn, getDay, bookOf, readPages, areaLabel, todayAnalysis, weeklyAnalysis, rangeStats, dayTotals } from './model.js';

export const EN_COLOR = '#2e7d32', ETC_COLOR = '#d9822b';

export function coverImg(b, cls = 'cov') {
  if (b.cover) return `<img class="${cls}" src="${esc(b.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'${cls} nocov',textContent:'${esc((b.title || '책').slice(0, 6)).replace(/'/g, '')}'}))">`;
  return `<span class="${cls} nocov">${esc((b.title || '책').slice(0, 12))}</span>`;
}
export function kindLabel(b) { return b.kind === 'video' ? '영상' : b.kind === 'audio' ? '오디오' : (b.lang === 'en' ? '영어책' : '한글책'); }
export function bookLine(r, { showMin = true } = {}) {
  const b = bookOf(S.books, r);
  const pages = r.pFrom > 0 && r.pTo ? `(${r.pFrom}~${r.pTo}쪽)` : (r.pages ? `(${r.pages}쪽)` : '');
  return `${b.level ? `<span class="lvl">[${esc(b.level)}]</span> ` : ''}${esc(b.title || '(제목 없음)')}${b.series ? ` <span class="dim">(${esc(b.series)})</span>` : ''} ${pages}`
    + `${r.status === 'done' ? ' <span class="tag done">완독</span>' : ''}${r.rating ? ` <span class="star">${stars(r.rating)}</span>` : ''}`
    + `${showMin && r.min ? ` <span class="min">${fmtMin(r.min)}</span>` : ''}${r.sample ? ' <span class="tag sample">예시</span>' : ''}`
    + `${r.memo ? `<div class="rmemo">${esc(r.memo)}</div>` : ''}`;
}
export function gauge(rate) {
  if (rate == null) return '<span class="dim">-</span>';
  const w = Math.min(100, rate);
  return `<span class="gauge"><i style="width:${w}%" class="${rate >= 100 ? 'full' : rate >= 70 ? 'mid' : 'low'}"></i></span><b>${rate}%</b>`;
}

// ---------- 포트폴리오 상세(읽기 화면) ----------
export function portfolioHtml(date, { filter = null, photos = null, showPrivate = true, compactHeader = false } = {}) {
  const kid = S.kid, months = S.months;
  const day = getDay(months, date);
  const reads = readsOn(months, date);
  const areas = areasForDay(kid, months, date).filter(a => !filter || filter.has(a.id));
  const tot = dayTotals(kid, months, date);
  let html = `<div class="pf" data-date="${date}">`;
  html += `<div class="pf-head">${fmtDate(date)}${day?.status === 'done' ? ' <span class="tag done">작성 완료</span>' : day ? ' <span class="tag draft">작성 중</span>' : ''}${day?.sample ? ' <span class="tag sample">예시</span>' : ''}</div>`;
  let any = false, enShown = false, enCount = areas.filter(a => a.group === 'en').length, enSeen = 0;
  for (const a of areas) {
    const m = areaMinutes(months, date, a.id, reads);
    const e = day?.entries?.[a.id] || {};
    const hasText = !isEmptyHtml(e.html);
    const ph = e.photos || [];
    const links = (e.links || []).map(id => S.books[id]).filter(Boolean);
    const has = m.total > 0 || m.skip || hasText || ph.length || m.reads.length || links.length;
    if (a.group === 'en') enSeen++;
    if (has) {
      any = true;
      const books = m.reads.filter(r => bookOf(S.books, r).kind === 'book' || !bookOf(S.books, r).kind);
      html += `<section class="pf-area" style="--ac:${a.color}"><div class="pf-ah"><span class="pf-an">${esc(areaLabel(a))}</span><span class="pf-at">${m.skip && !m.total ? '<span class="dim">안 함</span>' : fmtMin(m.total)}${books.length ? ` · ${books.length}권` : ''}</span></div>`;
      html += '<div class="pf-ab">';
      if (m.reads.length) {
        html += `<div class="covers">${m.reads.map(r => coverImg(bookOf(S.books, r))).join('')}</div>`;
        html += `<ul class="blist">${m.reads.map(r => `<li>${bookLine(r)}</li>`).join('')}</ul>`;
      }
      if (links.length) html += `<div class="links">연결 자료: ${links.map(b => `<span class="chip">${esc(b.title)}</span>`).join(' ')}</div>`;
      if (m.manual && m.readMin) html += `<div class="dim small">직접 입력 ${fmtMin(m.manual)} + 독서 기록 ${fmtMin(m.readMin)}</div>`;
      if (hasText) html += `<div class="pf-text">${e.html}</div>`;
      if (ph.length) html += `<div class="photos">${ph.map(id => photos && photos[id] ? `<img class="ph" data-photo="${id}" src="${photos[id]}" alt="학습 사진">` : `<span class="ph ph-wait" data-photo="${id}">사진</span>`).join('')}</div>`;
      html += '</div></section>';
    }
    if (a.group === 'en' && enSeen === enCount && !enShown && enCount) {
      enShown = true;
      html += `<div class="pf-sum">영어 총시간 <b>${fmtMin(tot.en, '0분')}</b></div>`;
    }
  }
  if (!any) html += `<div class="empty">기록이 없어요.</div>`;
  html += `<div class="pf-sum total">영어 ${fmtMin(tot.en, '0분')} · 영어 외 ${fmtMin(tot.etc, '0분')} · <b>전체 ${fmtMin(tot.all, '0분')}</b></div>`;
  if (!isEmptyHtml(day?.memo)) html += `<section class="pf-area memo"><div class="pf-ah"><span class="pf-an">메모</span></div><div class="pf-ab pf-text">${day.memo}</div></section>`;
  if (showPrivate && !isEmptyHtml(day?.pmemo)) html += `<section class="pf-area memo private"><div class="pf-ah"><span class="pf-an">비공개 메모</span></div><div class="pf-ab pf-text">${day.pmemo}</div></section>`;
  html += '</div>';
  return html;
}

// ---------- Today 결과분석 ----------
export function todayTable(date) {
  const t = todayAnalysis(S.kid, S.months, date);
  const row = r => `<tr><th>${esc(r.name)}</th><td>${r.plan ? fmtMin(r.plan) : r.weekly ? `<span class="dim small">주 ${fmtMin(r.weekly)}</span>` : '-'}</td><td class="act">${r.skip && !r.actual ? '안 함' : fmtMin(r.actual)}</td><td class="rate">${gauge(r.rate)}</td></tr>`;
  const sum = (label, s, cls) => `<tr class="${cls}"><th>${label}</th><td>${fmtMin(s.plan)}</td><td class="act">${fmtMin(s.actual)}</td><td class="rate">${gauge(s.rate)}</td></tr>`;
  const en = t.rows.filter(r => r.group === 'en'), etc = t.rows.filter(r => r.group !== 'en');
  return `<div class="tbl-wrap"><table class="ana today" data-copy="today"><thead><tr><th>${fmtShort(date)} (${WD[new Date(date.replace(/-/g, '/')).getDay()]})</th><th>계획</th><th>진행시간</th><th>달성률</th></tr></thead><tbody>
    ${en.map(row).join('')}${en.length ? sum('영어 합계', t.en, 'sub') : ''}${etc.map(row).join('')}${etc.length ? sum('영어 외 합계', t.etc, 'sub') : ''}${sum('합계', t.all, 'total')}</tbody></table></div>`;
}

// ---------- Weekly 결과분석 ----------
export function weeklyTable(date, avgMode) {
  const w = weeklyAnalysis(S.kid, S.months, date, avgMode);
  const head = `<tr><th class="sticky">${fmtShort(w.dates[0])} ~ ${fmtShort(w.dates[6])}</th>${w.dates.map((d, i) => `<th class="${d === date ? 'sel' : ''}">${fmtShort(d)}<br>${'월화수목금토일'[i]}</th>`).join('')}<th>주간 합계</th><th>일평균</th><th>계획</th><th>달성률</th></tr>`;
  const row = (name, r, cls = '') => `<tr class="${cls}"><th class="sticky">${esc(name)}</th>${r.days.map((m, i) => `<td class="${w.dates[i] === date ? 'sel' : ''}">${fmtHM(m)}</td>`).join('')}<td class="hl">${fmtHM(r.total)}</td><td class="hl">${fmtHM(r.avg)}</td><td class="hl">${fmtHM(r.plan)}</td><td class="hl">${r.rate == null ? '-' : r.rate + '%'}</td></tr>`;
  const en = w.rows.filter(r => r.group === 'en'), etc = w.rows.filter(r => r.group !== 'en');
  return `<div class="tbl-wrap scroll-x"><table class="ana weekly" data-copy="weekly"><thead>${head}</thead><tbody>
    ${en.map(r => row(r.name, r)).join('')}${en.length ? row('영어 합계', w.en, 'sub') : ''}
    ${etc.map(r => row(r.name, r)).join('')}${etc.length ? row('영어 외 합계', w.etc, 'sub') : ''}
    ${row('전체 합계', w.all, 'total')}</tbody></table></div>
    <div class="note">* 달성률은 학습계획이 있는 날의 학습시간으로 계산해요. 일평균: ${avgMode === 'all' ? `전체 기간 기준(오늘까지 ${w.elapsed}일)` : '기록한 날 기준'}</div>`;
}

// ---------- 일별 보기 상단 요약(오늘 vs 이번 달 평균, 책 분석) ----------
export function daySummary(date) {
  const ym = ymOf(date);
  const t = dayTotals(S.kid, S.months, date);
  const m = rangeStats(S.kid, S.months, S.books, `${ym}-01`, date);
  const avg = v => m.recDays ? v / m.recDays : 0;
  const d = rangeStats(S.kid, S.months, S.books, date, date);
  const ratio = (ko, en) => ko || en ? `${ko ? 1 : 0} : ${ko ? (en / ko).toFixed(1) : '-'}` : '-';
  return `<div class="sumgrid">
  <table class="mini"><thead><tr><th></th><th>${fmtShort(date)}</th><th>${Number(ym.slice(5))}/1~${fmtShort(date).split('.')[1]} 평균</th></tr></thead><tbody>
    <tr><th>영어</th><td>${fmtHM(t.en)}</td><td>${fmtHM(avg(m.en))}</td></tr>
    <tr><th>영어 外</th><td>${fmtHM(t.etc)}</td><td>${fmtHM(avg(m.etc))}</td></tr>
    <tr><th>전체</th><td><b>${fmtHM(t.all)}</b></td><td><b>${fmtHM(avg(m.all))}</b></td></tr></tbody></table>
  <table class="mini"><thead><tr><th>책 분석</th><th colspan="2">${fmtShort(date)}</th><th colspan="2">${Number(ym.slice(5))}월 누계</th></tr></thead><tbody>
    <tr><th>한글책</th><td>${d.reading.ko.pages}쪽</td><td>${d.reading.ko.done}권</td><td>${m.reading.ko.pages.toLocaleString()}쪽</td><td>${m.reading.ko.done}권</td></tr>
    <tr><th>영어책</th><td>${d.reading.en.pages}쪽</td><td>${d.reading.en.done}권</td><td>${m.reading.en.pages.toLocaleString()}쪽</td><td>${m.reading.en.done}권</td></tr>
    <tr><th>한글:영어</th><td colspan="2">${ratio(d.reading.ko.pages, d.reading.en.pages)}</td><td colspan="2">${ratio(m.reading.ko.pages, m.reading.en.pages)}</td></tr></tbody></table></div>
  <div class="note">완독 권수는 '완독'으로 기록한 횟수예요(독서 기록 수와 따로 집계).</div>`;
}

// ---------- 복사용 글(잠수네 학습노트 붙여넣기용) ----------
const IS = { // 붙여넣기 후에도 모양이 유지되도록 인라인 스타일 사용
  table: 'border-collapse:collapse;font-size:13px;', th: 'border:1px solid #ccc;padding:3px 6px;background:#f1f5f1;', td: 'border:1px solid #ccc;padding:3px 6px;text-align:center;',
  h: 'background:#e8efe8;padding:4px 6px;font-weight:bold;margin-top:6px;', img: 'width:56px;height:76px;object-fit:cover;margin:2px;border:1px solid #ddd;',
};
export function areaCopy(date, aId) {
  const day = getDay(S.months, date);
  const a = areasForDay(S.kid, S.months, date).find(x => x.id === aId);
  const m = areaMinutes(S.months, date, aId);
  const e = day?.entries?.[aId] || {};
  let text = `[${areaLabel(a)}] ${m.skip && !m.total ? '안 함' : fmtMin(m.total, '0분')}\n`;
  let html = `<div style="${IS.h}">${esc(areaLabel(a))} &nbsp; ${m.skip && !m.total ? '안 함' : fmtMin(m.total, '0분')}</div>`;
  if (m.reads.length) {
    html += `<div>${m.reads.map(r => { const b = bookOf(S.books, r); return b.cover ? `<img src="${esc(b.cover)}" style="${IS.img}">` : ''; }).join('')}</div>`;
    for (const r of m.reads) {
      const b = bookOf(S.books, r);
      const pg = r.pFrom > 0 && r.pTo ? ` (${r.pFrom}~${r.pTo}쪽)` : (r.pages ? ` (${r.pages}쪽)` : '');
      const line = `${b.level ? `[${b.level}] ` : ''}${b.title}${b.series ? ` (${b.series})` : ''}${pg}${r.status === 'done' ? ' 완독' : ''}${r.rating ? ` ${'★'.repeat(r.rating)}` : ''}${r.min ? ` - ${fmtMin(r.min)}` : ''}`;
      text += `- ${line}\n`; html += `<div>${esc(line)}</div>`;
    }
  }
  if (!isEmptyHtml(e.html)) { text += htmlToText(e.html) + '\n'; html += `<div>${e.html}</div>`; }
  return { text, html };
}
export function portfolioCopy(date, { onlyEn = false } = {}) {
  const day = getDay(S.months, date);
  const tot = dayTotals(S.kid, S.months, date);
  const kidName = S.family.kids[S.kidId]?.name || '';
  let text = `${fmtDate(date)} ${kidName} 포트폴리오\n\n`, html = `<div style="font-weight:bold;font-size:15px">${fmtDate(date)} ${esc(kidName)} 포트폴리오</div>`;
  for (const a of areasForDay(S.kid, S.months, date)) {
    if (onlyEn && a.group !== 'en') continue;
    const m = areaMinutes(S.months, date, a.id);
    const e = day?.entries?.[a.id] || {};
    if (!(m.total || m.skip || m.reads.length || !isEmptyHtml(e.html))) continue;
    const c = areaCopy(date, a.id); text += c.text + '\n'; html += c.html;
  }
  if (onlyEn) { text += `영어 총시간: ${fmtMin(tot.en, '0분')}\n`; html += `<div style="margin-top:6px"><b>영어 총시간: ${fmtMin(tot.en, '0분')}</b></div>`; }
  else {
    text += `영어 ${fmtMin(tot.en, '0분')} / 영어 외 ${fmtMin(tot.etc, '0분')} / 전체 ${fmtMin(tot.all, '0분')}\n`;
    html += `<div style="margin-top:6px"><b>영어 ${fmtMin(tot.en, '0분')} / 영어 외 ${fmtMin(tot.etc, '0분')} / 전체 ${fmtMin(tot.all, '0분')}</b></div>`;
    if (!isEmptyHtml(day?.memo)) { text += `\n메모: ${htmlToText(day.memo)}\n`; html += `<div style="margin-top:6px">${day.memo}</div>`; }
  }
  return { text, html };
}
// 화면의 표를 복사용으로 변환(탭 구분 글 + 인라인 스타일 표)
export function tableCopy(tableEl) {
  const rows = Array.from(tableEl.rows);
  const text = rows.map(r => Array.from(r.cells).map(c => c.innerText.replace(/\s+/g, ' ').trim()).join('\t')).join('\n');
  const html = `<table style="${IS.table}">` + rows.map(r => '<tr>' + Array.from(r.cells).map(c => {
    const tag = c.tagName === 'TH' ? 'th' : 'td';
    return `<${tag}${c.colSpan > 1 ? ` colspan="${c.colSpan}"` : ''} style="${tag === 'th' ? IS.th : IS.td}">${esc(c.innerText.replace(/\s+/g, ' ').trim())}</${tag}>`;
  }).join('') + '</tr>').join('') + '</table>';
  return { text, html };
}

// ---------- 간단한 막대그래프(SVG) ----------
// series: [{name, color, values:[...]}] 같은 축의 누적 막대. labels: x축 이름
export function stackedBars(labels, series, { height = 180, unit = v => fmtMin(v), axisFmt = axisLabel, ceil = niceCeil, showTotal = true } = {}) {
  const n = labels.length; if (!n) return '';
  const W = Math.max(300, n * (labels.some(l => l.length > 3) ? 44 : 30) + 34), H = height, padL = 34, padB = 22, padT = 16;
  const totals = labels.map((_, i) => series.reduce((s, se) => s + (se.values[i] || 0), 0));
  const max = Math.max(1, ...totals);
  const niceMax = ceil(max);
  const bw = Math.min(26, (W - padL) / n - 8);
  const y = v => H - padB - (v / niceMax) * (H - padB - padT);
  let g = '';
  for (let k = 0; k <= 4; k++) {
    const v = niceMax * k / 4; const yy = y(v);
    g += `<line x1="${padL}" x2="${W}" y1="${yy}" y2="${yy}" class="grid"/><text x="${padL - 4}" y="${yy + 3}" class="ax" text-anchor="end">${axisFmt(v)}</text>`;
  }
  labels.forEach((lb, i) => {
    const cx = padL + ((W - padL) / n) * (i + 0.5);
    let acc = 0;
    series.forEach((se, si) => {
      const v = se.values[i] || 0; if (!v) return;
      const y0 = y(acc), y1 = y(acc + v); acc += v;
      const top = si === series.length - 1 || series.slice(si + 1).every(s2 => !(s2.values[i] || 0));
      const h = Math.max(0, y0 - y1 - (acc > v ? 2 : 0));
      g += `<path d="${barPath(cx - bw / 2, y1, bw, h, top ? 4 : 0)}" fill="${se.color}"><title>${esc(lb)} ${esc(se.name)}: ${unit(v)}</title></path>`;
    });
    if (showTotal && totals[i]) g += `<text x="${cx}" y="${y(totals[i]) - 4}" class="val" text-anchor="middle">${axisFmt(totals[i])}</text>`;
    g += `<text x="${cx}" y="${H - 6}" class="ax" text-anchor="middle"><title>${esc(lb)}</title>${esc(lb.length > 5 ? lb.slice(0, 4) + '…' : lb)}</text>`;
  });
  const legend = series.length > 1 ? `<div class="legend">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  return `${legend}<div class="chart-wrap"><svg class="chart" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img">${g}</svg></div>`;
}
function barPath(x, y, w, h, r) {
  if (h <= 0) return '';
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
function niceCeil(v) { // 분 단위 → 보기 좋은 최대값
  if (v <= 60) return 60;
  const h = v / 60; const steps = [1, 2, 4, 5, 10, 20, 40, 50, 100, 200, 400, 500, 1000];
  for (const s of steps) if (h <= s) return s * 60;
  return Math.ceil(h / 1000) * 1000 * 60;
}
function axisLabel(v) { return v >= 60 ? `${Math.round(v / 6) / 10}h`.replace('.0h', 'h') : `${Math.round(v)}m`; }
