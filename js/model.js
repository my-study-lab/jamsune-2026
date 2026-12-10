// 계산 로직(화면과 분리): 학습시간 합계, 계획, 달성률, 통계
import { addDays, weekDates, weekStart, monIdx, dateRange, ymOf, pct, today as todayStr } from './util.js';

export const COLORS = ['#2e7d32', '#00897b', '#1e88e5', '#5e35b1', '#d81b60', '#f4511e', '#f9a825', '#6d4c41', '#546e7a', '#7cb342'];

export function defaultAreas() {
  const list = [
    ['a_listen', '흘려듣기', 'en', true, 'audio'],
    ['a_focus', '집중듣기', 'en', true, 'audio'],
    ['a_enread', '영어책읽기', 'en', true, 'book'],
    ['a_koread', '한글책읽기', 'etc', true, 'book'],
    ['a_write', '글쓰기(독서록 등)', 'etc', false, ''],
    ['a_math', '수학', 'etc', false, ''],
    ['a_school', '교과', 'etc', false, ''],
    ['a_etc', '기타', 'etc', false, ''],
  ];
  const areas = {};
  list.forEach(([id, name, group, book, hint], i) => {
    areas[id] = { name, group, book, hint, order: i, color: COLORS[i % COLORS.length], active: true, deleted: false };
  });
  return areas;
}

export function defaultKids() {
  return { k1: { name: '하용이', order: 0 }, k2: { name: '엘엘이', order: 1 }, k3: { name: '기쁨이', order: 2 } };
}

// ---------- 영역 ----------
export function sortedAreas(kid, { inactive = false, deleted = false } = {}) {
  const a = kid?.areas || {};
  return Object.entries(a)
    .filter(([, v]) => (deleted || !v.deleted) && (inactive || v.active !== false))
    .sort((x, y) => (x[1].order ?? 0) - (y[1].order ?? 0))
    .map(([id, v]) => ({ id, ...v }));
}
// 그날 기록 당시의 이름을 우선 사용(과거 기록 보존)
export function areaInfo(kid, aId, day) {
  const snap = day?.snap?.[aId];
  const cur = kid?.areas?.[aId];
  const base = cur || snap || { name: '(삭제된 영역)', group: 'etc', color: '#999' };
  return { id: aId, name: snap?.name || base.name, group: snap?.group || base.group || 'etc', color: base.color || snap?.color || '#999', book: !!base.book, order: base.order ?? 99 };
}
export function areaLabel(info) { return info.group === 'en' ? `영어 > ${info.name}` : info.name; }
export function snapOf(kid) {
  const snap = {};
  for (const [id, v] of Object.entries(kid?.areas || {})) if (!v.deleted) snap[id] = { name: v.name, group: v.group, color: v.color };
  return snap;
}

// ---------- 계획 ----------
export function planFor(kid, date) {
  let best = null;
  for (const [id, p] of Object.entries(kid?.plans || {})) {
    if (p.from <= date && (!best || p.from > best.from || (p.from === best.from && (p.ts || 0) > (best.ts || 0)))) best = { id, ...p };
  }
  return best;
}
// 하루 계획(분). 계획이 없거나 주간목표 방식이면 null
export function dailyPlan(kid, date, aId) {
  const t = planFor(kid, date)?.t?.[aId];
  if (!t) return null;
  if (t.mode === 'daily') return t.d > 0 ? t.d : null;
  if (t.mode === 'weekday') { const v = (t.w || [])[monIdx(date)]; return v > 0 ? v : null; }
  return null;
}
export function weeklyTarget(kid, date, aId) { // 주간목표 방식일 때 주 목표
  const t = planFor(kid, weekStart(date))?.t?.[aId] || planFor(kid, date)?.t?.[aId];
  return t && t.mode === 'weekly' && t.wk > 0 ? t.wk : null;
}

// ---------- 기록 꺼내기 ----------
export function getDay(months, date) { return months?.[ymOf(date)]?.days?.[date] || null; }
export function allReads(months) {
  const out = [];
  for (const m of Object.values(months || {})) for (const [id, r] of Object.entries(m?.reads || {})) out.push({ id, ...r });
  return out.sort((a, b) => (a.date + (a.ts || 0)).localeCompare(b.date + (b.ts || 0)));
}
export function readsOn(months, date) {
  const m = months?.[ymOf(date)]; if (!m?.reads) return [];
  return Object.entries(m.reads).filter(([, r]) => r.date === date).map(([id, r]) => ({ id, ...r })).sort((a, b) => (a.ts || 0) - (b.ts || 0));
}
export function readPages(r) {
  if (r.pFrom > 0 && r.pTo >= r.pFrom) return r.pTo - r.pFrom + 1;
  return r.pages > 0 ? Number(r.pages) : 0;
}
export function bookOf(books, r) { return { ...(r.book || {}), ...(books?.[r.bookId] || {}) }; }

// 한 영역의 하루 시간 = 직접 입력한 시간 + 책 기록 시간 (중복 없이 각각 한 번씩만)
export function areaMinutes(months, date, aId, reads) {
  const day = getDay(months, date);
  const e = day?.entries?.[aId] || {};
  const manual = e.skip ? 0 : Number(e.min || 0);
  const rs = (reads || readsOn(months, date)).filter(r => r.areaId === aId);
  const readMin = rs.reduce((s, r) => s + Number(r.min || 0), 0);
  return { manual, readMin, total: manual + readMin, skip: !!e.skip, reads: rs };
}

// 그 날 보여줄 영역 목록: 현재 사용 중 영역 + 그 날 기록이 있는 예전 영역
export function areasForDay(kid, months, date) {
  const day = getDay(months, date);
  const reads = readsOn(months, date);
  const ids = new Set(sortedAreas(kid).map(a => a.id));
  for (const id of Object.keys(day?.entries || {})) ids.add(id);
  for (const r of reads) if (r.areaId) ids.add(r.areaId);
  return [...ids].map(id => areaInfo(kid, id, day)).sort((a, b) => a.order - b.order);
}

export function dayTotals(kid, months, date) {
  const reads = readsOn(months, date);
  const by = {}; let en = 0, etc = 0;
  for (const a of areasForDay(kid, months, date)) {
    const t = areaMinutes(months, date, a.id, reads).total;
    by[a.id] = t;
    if (a.group === 'en') en += t; else etc += t;
  }
  return { by, en, etc, all: en + etc };
}
export function hasRecord(months, date) {
  const day = getDay(months, date);
  if (day?.status === 'done') return true;
  if (readsOn(months, date).length) return true;
  if (!day) return false;
  return Object.values(day.entries || {}).some(e => e.min > 0 || e.skip || (e.html && e.html.replace(/<[^>]+>/g, '').trim()) || e.photos?.length || e.links?.length);
}
export function dayStatus(months, date) {
  const day = getDay(months, date);
  if (day?.status === 'done') return 'done';
  return hasRecord(months, date) || (day && (day.memo || day.pmemo)) ? 'draft' : 'none';
}

// ---------- Today 결과분석 ----------
export function todayAnalysis(kid, months, date) {
  const reads = readsOn(months, date);
  const rows = areasForDay(kid, months, date).map(a => {
    const m = areaMinutes(months, date, a.id, reads);
    const plan = dailyPlan(kid, date, a.id);
    const wk = plan == null ? weeklyTarget(kid, date, a.id) : null;
    return { ...a, plan, weekly: wk, actual: m.total, skip: m.skip, rate: plan ? pct(m.total, plan) : null };
  });
  const sum = rs => {
    const planned = rs.filter(r => r.plan);
    const plan = planned.reduce((s, r) => s + r.plan, 0);
    const actPlanned = planned.reduce((s, r) => s + r.actual, 0);
    return { plan, actual: rs.reduce((s, r) => s + r.actual, 0), rate: plan ? pct(actPlanned, plan) : null };
  };
  return { rows, en: sum(rows.filter(r => r.group === 'en')), etc: sum(rows.filter(r => r.group !== 'en')), all: sum(rows) };
}

// ---------- Weekly 결과분석 (월~일) ----------
// avgMode: 'recorded' = 기록한 날 기준, 'all' = 전체 기간(오늘까지의 날 수) 기준
export function weeklyAnalysis(kid, months, date, avgMode = 'recorded') {
  const dates = weekDates(date);
  const t = todayStr();
  const elapsed = Math.max(1, dates.filter(d => d <= t).length || 7);
  const ids = new Set(sortedAreas(kid).map(a => a.id));
  for (const d of dates) for (const a of areasForDay(kid, months, d)) ids.add(a.id);
  const lastDay = dates.map(d => getDay(months, d)).reverse().find(Boolean);
  const areas = [...ids].map(id => areaInfo(kid, id, lastDay)).sort((a, b) => a.order - b.order);
  const readsBy = Object.fromEntries(dates.map(d => [d, readsOn(months, d)]));

  const rows = areas.map(a => {
    const days = dates.map(d => areaMinutes(months, d, a.id, readsBy[d]).total);
    const total = days.reduce((s, x) => s + x, 0);
    const recDays = days.filter(x => x > 0).length;
    const avg = avgMode === 'all' ? total / elapsed : (recDays ? total / recDays : 0);
    let plan = 0, planAct = 0;
    const wk = weeklyTarget(kid, date, a.id);
    if (wk) { plan = wk; planAct = total; }
    else dates.forEach((d, i) => { const p = dailyPlan(kid, d, a.id); if (p) { plan += p; planAct += days[i]; } });
    return { ...a, days, total, avg, plan, planAct, rate: plan ? pct(planAct, plan) : null, recDays };
  });
  const sum = (rs) => {
    const days = dates.map((_, i) => rs.reduce((s, r) => s + r.days[i], 0));
    const total = days.reduce((s, x) => s + x, 0);
    const recDays = days.filter(x => x > 0).length;
    const plan = rs.reduce((s, r) => s + r.plan, 0);
    const planAct = rs.reduce((s, r) => s + r.planAct, 0);
    return { days, total, avg: avgMode === 'all' ? total / elapsed : (recDays ? total / recDays : 0), plan, rate: plan ? pct(planAct, plan) : null };
  };
  return { dates, rows, en: sum(rows.filter(r => r.group === 'en')), etc: sum(rows.filter(r => r.group !== 'en')), all: sum(rows), avgMode, elapsed };
}

// ---------- 기간 통계 ----------
export function rangeStats(kid, months, books, from, to) {
  const dates = dateRange(from, to);
  const by = {}; let en = 0, etc = 0, plan = 0, planAct = 0, recDays = 0, doneDays = 0, draftDays = 0;
  for (const d of dates) {
    const reads = readsOn(months, d);
    const areas = areasForDay(kid, months, d);
    let dayAll = 0;
    for (const a of areas) {
      const t = areaMinutes(months, d, a.id, reads).total;
      if (!by[a.id]) by[a.id] = { ...a, total: 0, plan: 0, planAct: 0, days: 0 };
      by[a.id].total += t; if (t > 0) by[a.id].days++;
      dayAll += t;
      if (a.group === 'en') en += t; else etc += t;
      const p = dailyPlan(kid, d, a.id);
      if (p) { by[a.id].plan += p; by[a.id].planAct += t; plan += p; planAct += t; }
    }
    if (dayAll > 0) recDays++;
    const st = dayStatus(months, d);
    if (st === 'done') doneDays++; else if (st === 'draft') draftDays++;
  }
  const reads = allReads(months).filter(r => r.date >= from && r.date <= to);
  const rd = { en: { recs: 0, books: new Set(), done: 0, min: 0, pages: 0 }, ko: { recs: 0, books: new Set(), done: 0, min: 0, pages: 0 } };
  for (const r of reads) {
    const b = bookOf(books, r);
    if (b.kind && b.kind !== 'book') continue; // 영상·오디오 자료는 독서량에서 제외
    const L = b.lang === 'en' ? rd.en : rd.ko;
    L.recs++; L.books.add(r.bookId); if (r.status === 'done') L.done++; L.min += Number(r.min || 0); L.pages += readPages(r);
  }
  for (const k of ['en', 'ko']) rd[k].books = rd[k].books.size;
  const areas = Object.values(by).sort((a, b) => a.order - b.order).map(a => ({ ...a, rate: a.plan ? pct(a.planAct, a.plan) : null }));
  return { from, to, days: dates.length, areas, en, etc, all: en + etc, plan, rate: plan ? pct(planAct, plan) : null, recDays, doneDays, draftDays, reading: rd };
}

// 월별 표 (연간 총시간 / 일평균시간 탭)
export function monthlyTable(kid, months, books, monthList) {
  const cols = monthList.map(ym => {
    const [y, m] = ym.split('-').map(Number);
    const last = new Date(y, m, 0).getDate();
    const s = rangeStats(kid, months, books, `${ym}-01`, `${ym}-${String(last).padStart(2, '0')}`);
    return { ym, s };
  });
  const ids = new Map();
  for (const a of sortedAreas(kid)) ids.set(a.id, areaInfo(kid, a.id));
  for (const c of cols) for (const a of c.s.areas) if (!ids.has(a.id)) ids.set(a.id, a);
  const areas = [...ids.values()].sort((a, b) => a.order - b.order);
  return { cols, areas };
}

// 책장: 아이가 읽은 책별 요약
export function shelf(months, books) {
  const map = new Map();
  for (const r of allReads(months)) {
    let s = map.get(r.bookId);
    if (!s) { s = { bookId: r.bookId, book: bookOf(books, r), recs: [], min: 0, pages: 0, done: 0, first: r.date, last: r.date, finished: null, rating: 0 }; map.set(r.bookId, s); }
    s.recs.push(r); s.min += Number(r.min || 0); s.pages += readPages(r);
    if (r.status === 'done') { s.done++; s.finished = r.date; }
    if (r.rating) s.rating = r.rating;
    if (r.date < s.first) s.first = r.date; if (r.date > s.last) s.last = r.date;
  }
  for (const s of map.values()) {
    const lastRec = s.recs[s.recs.length - 1];
    s.status = lastRec.status === 'done' ? 'done' : 'reading';
    s.rereads = Math.max(0, s.done - 1);
  }
  return [...map.values()].sort((a, b) => b.last.localeCompare(a.last));
}

// 같은 책의 몇 번째 읽기인지 (완독 횟수 + 1)
export function readRound(months, bookId, beforeDate) {
  const done = allReads(months).filter(r => r.bookId === bookId && r.status === 'done' && r.date < beforeDate).length;
  return done + 1;
}

export { addDays };

// 독서 진행률: 전체 쪽수 기준으로 지금 회차(마지막 완독 뒤)의 읽은 쪽·남은 쪽·%·완독 여부
// 쪽 범위(pFrom~pTo)로 적은 기록이 있으면 가장 뒤 쪽(pTo)을, 없으면 쪽수 합계를 읽은 쪽으로 봐요.
export function bookProgress(months, books, bookId, { excludeId = null } = {}) {
  const book = books?.[bookId] || {};
  const total = Number(book.pages || 0);
  const recs = allReads(months).filter(r => r.bookId === bookId && r.id !== excludeId);
  const last = recs[recs.length - 1];
  if (last?.status === 'done') return { total, read: total, left: 0, pct: total ? 100 : null, done: true, recs: recs.length };
  let i = recs.length - 1; while (i >= 0 && recs[i].status !== 'done') i--;
  const round = recs.slice(i + 1);
  const maxTo = Math.max(0, ...round.map(r => Number(r.pTo || 0)));
  const sum = round.filter(r => !(r.pTo > 0)).reduce((s, r) => s + readPages(r), 0);
  let read = maxTo || sum;
  if (total) read = Math.min(read, total);
  return { total, read, left: total ? Math.max(0, total - read) : null, pct: total ? Math.round(read / total * 100) : null, done: !!(total && read >= total), recs: recs.length };
}
