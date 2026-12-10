// 데이터 쓰기(저장·수정·삭제), 백업/복원, 내보내기
import { S, P, shardOf } from './state.js';
import { DEL } from './store.js';
import { uid, ymOf, today, addDays, htmlToText, download } from './util.js';
import { defaultAreas, defaultKids, snapOf, allReads, bookOf, readPages, sortedAreas, getDay, readsOn, areaInfo } from './model.js';

// ---------- 가족 만들기 ----------
export async function createFamily(fid, user, name = '우리 가족') {
  const kids = defaultKids();
  await S.store.set(`families/${fid}`, {
    name, ownerUid: user.uid, ownerEmail: user.email || '', kids,
    access: user.email ? { [user.email]: { role: 'parent' } } : {},
    settings: { avgMode: 'recorded', kakaoKey: '' }, created: Date.now(),
  });
  for (const k of Object.keys(kids)) await initKid(fid, k);
}
export async function initKid(fid, k) {
  await S.store.set(`families/${fid}/kids/${k}`, { areas: defaultAreas(), plans: {}, created: Date.now() });
}
export async function addKid(name) {
  const id = 'k' + Date.now().toString(36);
  const order = Object.keys(S.family.kids || {}).length;
  await S.store.merge(P.fam(), { kids: { [id]: { name, order } } });
  await initKid(S.fid, id);
  return id;
}

// ---------- 포트폴리오(하루 기록) ----------
function dayPatch(date, patch, kid = S.kid) {
  const cur = getDay(S.months, date);
  const base = { upd: Date.now(), snap: { ...(cur?.snap || {}), ...snapOf(kid) } };
  if (!cur?.status && patch.status === undefined) base.status = 'draft';
  return S.store.merge(P.month(ymOf(date)), { days: { [date]: { ...base, ...patch } } });
}
export function saveEntry(date, aId, fields) { return dayPatch(date, { entries: { [aId]: fields } }); }
export function saveDayFields(date, fields) { return dayPatch(date, fields); }
export function setDayStatus(date, status) { return dayPatch(date, { status, doneAt: status === 'done' ? Date.now() : DEL }); }

// 사진
export async function addPhoto(date, aId, { data, thumb }) {
  const id = uid('p');
  await S.store.set(P.photo(id), { date, areaId: aId, data, thumb, ts: Date.now() });
  const e = getDay(S.months, date)?.entries?.[aId];
  await saveEntry(date, aId, { photos: [...(e?.photos || []), id] });
  return id;
}
export async function removePhoto(date, aId, id) {
  const e = getDay(S.months, date)?.entries?.[aId];
  await saveEntry(date, aId, { photos: (e?.photos || []).filter(x => x !== id) });
  await S.store.del(P.photo(id));
}
const photoCache = new Map();
export async function photosForDay(date, kid = S.kidId) {
  const key = kid + date;
  const list = await S.store.getCol(P.photos(kid), ['date', date]);
  const map = {}; list.forEach(p => map[p.id] = p.data);
  photoCache.set(key, map);
  return map;
}
export function cachedPhotos(date, kid = S.kidId) { return photoCache.get(kid + date) || null; }

// 영역 복사(다른 날짜로)
export async function copyEntryTo(fromDate, aId, toDate) {
  const e = getDay(S.months, fromDate)?.entries?.[aId]; if (!e) return;
  await saveEntry(toDate, aId, { html: e.html || '', min: e.min || 0, skip: !!e.skip, links: e.links || [] });
}

// ---------- 책 ----------
export async function upsertBook(id, data) {
  const clean = {};
  for (const [k, v] of Object.entries(data)) if (v !== undefined) clean[k] = v;
  clean.upd = Date.now();
  if (!S.books[id]) clean.created = Date.now();
  await S.store.merge(P.shard(id), { b: { [id]: clean } });
}
export async function deleteBook(id) { await S.store.merge(P.shard(id), { b: { [id]: DEL } }); }

// ---------- 독서 기록 ----------
export async function saveRead(rec, oldRec) {
  const id = rec.id || uid('r');
  const b = S.books[rec.bookId] || rec.book || {};
  const data = {
    date: rec.date, bookId: rec.bookId, areaId: rec.areaId || '', min: Number(rec.min || 0),
    pFrom: Number(rec.pFrom || 0), pTo: Number(rec.pTo || 0), pages: Number(rec.pages || 0),
    status: rec.status || 'reading', rating: Number(rec.rating || 0), memo: rec.memo || '',
    book: { title: b.title || '', author: b.author || '', cover: b.cover || '', lang: b.lang || 'ko', kind: b.kind || 'book', level: b.level || '', series: b.series || '', isbn: b.isbn || '' },
    ts: rec.ts || Date.now(), upd: Date.now(),
  };
  if (rec.sample) data.sample = true;
  if (oldRec && ymOf(oldRec.date) !== ymOf(rec.date)) await S.store.merge(P.month(ymOf(oldRec.date)), { reads: { [id]: DEL } });
  const cur = getDay(S.months, rec.date);
  const dayBase = { upd: Date.now(), snap: { ...(cur?.snap || {}), ...snapOf(S.kid) } };
  if (!cur?.status) dayBase.status = 'draft';
  await S.store.merge(P.month(ymOf(rec.date)), { reads: { [id]: data }, days: { [rec.date]: dayBase } });
  return id;
}
export async function deleteRead(r) { await S.store.merge(P.month(ymOf(r.date)), { reads: { [r.id]: DEL } }); }
export async function deleteReads(list) {
  const byMonth = {};
  for (const r of list) (byMonth[ymOf(r.date)] ||= {})[r.id] = DEL;
  await Promise.all(Object.entries(byMonth).map(([ym, reads]) => S.store.merge(P.month(ym), { reads })));
}

// ---------- 영역 / 계획 ----------
export function saveArea(aId, fields) { return S.store.merge(P.kid(), { areas: { [aId]: fields } }); }
export function savePlan(planId, plan) { return S.store.merge(P.kid(), { plans: { [planId]: plan } }); }
export function deletePlan(planId) { return S.store.merge(P.kid(), { plans: { [planId]: DEL } }); }

// ---------- 예시 데이터 ----------
const SAMPLE_BOOKS = [
  { id: 'sample_b1', title: 'Frog and Toad Are Friends', author: 'Arnold Lobel', lang: 'en', kind: 'book', level: 'J3', series: 'Frog and Toad', pages: 64 },
  { id: 'sample_b2', title: 'Magic Tree House #1: Dinosaurs Before Dark', author: 'Mary Pope Osborne', lang: 'en', kind: 'book', level: 'J4', series: 'Magic Tree House', pages: 68 },
  { id: 'sample_b3', title: '마당을 나온 암탉', author: '황선미', lang: 'ko', kind: 'book', pages: 196 },
  { id: 'sample_b4', title: 'Peppa Pig 시즌1 (영상)', author: '', lang: 'en', kind: 'video' },
];
export async function addSampleData() {
  for (const b of SAMPLE_BOOKS) await upsertBook(b.id, { ...b, id: undefined, isbn: '', cover: '', sample: true });
  const t = today();
  const plans = { sample_plan: { from: addDays(t, -30), ts: 1, sample: true, t: {
    a_listen: { mode: 'daily', d: 60 }, a_focus: { mode: 'daily', d: 30 }, a_enread: { mode: 'daily', d: 60 },
    a_koread: { mode: 'daily', d: 60 }, a_math: { mode: 'weekday', w: [120, 120, 120, 120, 120, 60, 0] }, a_school: { mode: 'daily', d: 60 } } } };
  if (!Object.keys(S.kid?.plans || {}).length) await S.store.merge(P.kid(), { plans });
  for (let i = 6; i >= 0; i--) {
    const d = addDays(t, -i);
    const recs = [
      { bookId: 'sample_b4', areaId: 'a_listen', min: 60, status: 'reading' },
      { bookId: 'sample_b1', areaId: 'a_focus', min: 25 + i, status: i % 3 === 0 ? 'done' : 'reading' },
      { bookId: 'sample_b2', areaId: 'a_enread', min: 40, pFrom: 1 + i * 10, pTo: 10 + i * 10, status: i === 0 ? 'done' : 'reading', rating: 4 },
      { bookId: 'sample_b3', areaId: 'a_koread', min: 45 + i * 5, pages: 20, status: 'reading', rating: 5 },
    ];
    for (const r of recs) await saveRead({ ...r, date: d, sample: true });
    await S.store.merge(P.month(ymOf(d)), { days: { [d]: {
      sample: true, status: i > 1 ? 'done' : 'draft', upd: Date.now(), snap: snapOf(S.kid),
      entries: {
        a_math: { html: '<b>[예시]</b> 연산 2쪽, 오답 3개 다시 풀기', min: 90 - i * 5 },
        a_school: { html: '[예시] 사회 교과서 3단원 읽기', min: 30 },
      },
      memo: '[예시] 오늘도 수고했어요!',
    } } });
  }
}
export async function deleteSampleData() {
  const kids = Object.keys(S.family?.kids || {});
  let n = 0;
  for (const k of kids) {
    const months = await S.store.getCol(P.months(k));
    for (const m of months) {
      const patch = { reads: {}, days: {} };
      for (const [id, r] of Object.entries(m.data.reads || {})) if (r.sample) { patch.reads[id] = DEL; n++; }
      for (const [d, day] of Object.entries(m.data.days || {})) if (day.sample) { patch.days[d] = DEL; n++; }
      if (n) await S.store.merge(P.month(m.id, k), patch);
    }
    const kd = await S.store.get(P.kid(k));
    for (const [pid, p] of Object.entries(kd?.plans || {})) if (p.sample) await S.store.merge(P.kid(k), { plans: { [pid]: DEL } });
  }
  for (const [id, b] of Object.entries(S.books)) if (b.sample) { await deleteBook(id); n++; }
  return n;
}

// ---------- 백업 / 복원 ----------
export async function makeBackup(withPhotos = true) {
  const out = { app: 'jamsune', version: 1, exported: new Date().toISOString(), family: await S.store.get(P.fam()), kids: {}, books: {} };
  for (const s of await S.store.getCol(P.books())) out.books[s.id] = s.data;
  for (const k of Object.keys(out.family?.kids || {})) {
    const kd = { doc: await S.store.get(P.kid(k)), months: {}, photos: {} };
    for (const m of await S.store.getCol(P.months(k))) kd.months[m.id] = m.data;
    if (withPhotos) for (const p of await S.store.getCol(P.photos(k))) kd.photos[p.id] = p.data;
    out.kids[k] = kd;
  }
  return out;
}
export async function restoreBackup(json, onProgress) {
  if (json?.app !== 'jamsune') throw new Error('잠수네 앱 백업 파일이 아니에요.');
  const fam = { ...json.family };
  // 접근 권한·소유자는 현재 가족 정보를 유지
  fam.ownerUid = S.family.ownerUid; fam.ownerEmail = S.family.ownerEmail; fam.access = S.family.access;
  await S.store.set(P.fam(), fam);
  for (const [id, d] of Object.entries(json.books || {})) await S.store.set(`${P.books()}/${id}`, d);
  const kids = Object.entries(json.kids || {});
  let i = 0;
  for (const [k, kd] of kids) {
    onProgress?.(`${++i}/${kids.length} 아이 복원 중…`);
    if (kd.doc) await S.store.set(P.kid(k), kd.doc);
    for (const [ym, m] of Object.entries(kd.months || {})) await S.store.set(P.month(ym, k), m);
    for (const [pid, p] of Object.entries(kd.photos || {})) await S.store.set(P.photo(pid, k), p);
  }
}

// ---------- CSV 내보내기 (엑셀에서 열림) ----------
function csv(rows) {
  const q = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return '﻿' + rows.map(r => r.map(q).join(',')).join('\r\n');
}
export function exportReadsCsv(kidName) {
  const rows = [['아이', '날짜', '구분', '제목', '저자', '레벨', '시리즈', 'ISBN', '학습영역', '시간(분)', '시작쪽', '끝쪽', '쪽수', '상태', '별점', '메모']];
  for (const r of allReads(S.months)) {
    const b = bookOf(S.books, r);
    rows.push([kidName, r.date, b.kind === 'video' ? '영상' : b.kind === 'audio' ? '오디오' : (b.lang === 'en' ? '영어책' : '한글책'), b.title, b.author, b.level, b.series, b.isbn,
      areaInfo(S.kid, r.areaId).name, r.min, r.pFrom || '', r.pTo || '', readPages(r), r.status === 'done' ? '완독' : '읽는 중', r.rating || '', r.memo]);
  }
  download(`${kidName}_독서기록_${today()}.csv`, csv(rows), 'text/csv');
}
export function exportStudyCsv(kidName) {
  const areas = sortedAreas(S.kid, { inactive: true, deleted: true });
  const rows = [['아이', '날짜', '상태', ...areas.map(a => a.name + '(분)'), '영어합계', '영어외합계', '전체', '메모']];
  const dates = new Set();
  for (const m of Object.values(S.months)) { Object.keys(m.days || {}).forEach(d => dates.add(d)); Object.values(m.reads || {}).forEach(r => dates.add(r.date)); }
  for (const d of [...dates].sort()) {
    const reads = readsOn(S.months, d); const day = getDay(S.months, d);
    let en = 0, etc = 0;
    const vals = areas.map(a => {
      const e = day?.entries?.[a.id]; const t = (e?.skip ? 0 : Number(e?.min || 0)) + reads.filter(r => r.areaId === a.id).reduce((s, r) => s + Number(r.min || 0), 0);
      if (a.group === 'en') en += t; else etc += t; return t || '';
    });
    rows.push([kidName, d, day?.status === 'done' ? '완료' : '작성중', ...vals, en, etc, en + etc, htmlToText(day?.memo || '')]);
  }
  download(`${kidName}_학습시간_${today()}.csv`, csv(rows), 'text/csv');
}
