// 도서 정보 검색: 카카오(한글책) + 국립중앙도서관(쪽수, 중계 서버 경유) + Google Books + Open Library

export function cleanIsbn(s) { return String(s || '').replace(/[^0-9Xx]/g, '').toUpperCase(); }
export function isIsbn(s) {
  const v = cleanIsbn(s);
  if (v.length === 13) { let sum = 0; for (let i = 0; i < 12; i++) sum += Number(v[i]) * (i % 2 ? 3 : 1); return (10 - sum % 10) % 10 === Number(v[12]); }
  if (v.length === 10) { let sum = 0; for (let i = 0; i < 10; i++) sum += (v[i] === 'X' ? 10 : Number(v[i])) * (10 - i); return sum % 11 === 0; }
  return false;
}
export function toIsbn13(s) {
  const v = cleanIsbn(s);
  if (v.length !== 10) return v;
  const core = '978' + v.slice(0, 9); let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(core[i]) * (i % 2 ? 3 : 1);
  return core + ((10 - sum % 10) % 10);
}
const hasHangul = s => /[가-힣]/.test(s || '');
export function guessLang(b) {
  if (hasHangul(b.title)) return 'ko';
  if (b.isbn && /^979(11|12)|^97889/.test(b.isbn)) return 'ko'; // 한국 ISBN 접두
  return 'en';
}
export function bookIdFor(b) { return b.isbn ? 'i' + b.isbn : 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

async function getJson(url, opts = {}, ms = 8000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { ...opts, signal: ctl.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
const https = u => (u || '').replace(/^http:/, 'https:');

function fromKakao(d) {
  const isbns = (d.isbn || '').split(' ').filter(Boolean);
  const isbn = isbns.find(x => x.length === 13) || (isbns[0] ? toIsbn13(isbns[0]) : '');
  return { title: d.title, author: (d.authors || []).join(', '), publisher: d.publisher || '', isbn, cover: https(d.thumbnail), pages: 0, src: 'kakao' };
}
function fromGoogle(it) {
  const v = it.volumeInfo || {};
  const ids = v.industryIdentifiers || [];
  const isbn = (ids.find(i => i.type === 'ISBN_13') || ids.find(i => i.type === 'ISBN_10') || {}).identifier || '';
  const img = v.imageLinks?.thumbnail || v.imageLinks?.smallThumbnail || '';
  return { title: v.title + (v.subtitle ? ': ' + v.subtitle : ''), author: (v.authors || []).join(', '), publisher: v.publisher || '', isbn: isbn ? toIsbn13(isbn) : '', cover: https(img), pages: v.pageCount || 0, src: 'google', langCode: v.language };
}

async function kakao(key, params) {
  if (!key) return [];
  const url = 'https://dapi.kakao.com/v3/search/book?' + new URLSearchParams({ size: '20', ...params });
  const j = await getJson(url, { headers: { Authorization: 'KakaoAK ' + key } });
  return (j.documents || []).map(fromKakao);
}
async function google(q) {
  const j = await getJson('https://www.googleapis.com/books/v1/volumes?' + new URLSearchParams({ q, maxResults: '20', printType: 'books' }));
  return (j.items || []).map(fromGoogle);
}
async function openLibraryIsbn(isbn) {
  const j = await getJson(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`);
  const d = j[`ISBN:${isbn}`]; if (!d) return null;
  return { title: d.title + (d.subtitle ? ': ' + d.subtitle : ''), author: (d.authors || []).map(a => a.name).join(', '), publisher: (d.publishers || []).map(p => p.name).join(', '), isbn, cover: https(d.cover?.medium || d.cover?.small || ''), pages: d.number_of_pages || 0, src: 'openlibrary' };
}

// 쪽수 글자 → 숫자. "320", "320쪽", "320 p.", "xii, 320 p."만 받아요.
// "2책", "320, 15 p.", "1 v." 처럼 애매한 값은 계산하지 않고 0(모름)으로 둬요.
export function parsePages(v) {
  if (typeof v === 'number') return Number.isInteger(v) && v > 0 && v < 10000 ? v : 0;
  const s = String(v || '').trim().replace(/\s+/g, ' ');
  if (!s) return 0;
  const m = s.match(/^(?:\[?[ivxlcdm]+\]?\s*,\s*)?\[?(\d{1,5})\]?\s*(?:p\.?|pp\.?|pages?|쪽|페이지|면)?\s*[.;]?$/i);
  if (!m) return 0;
  const n = Number(m[1]);
  return n > 0 && n < 10000 ? n : 0;
}

// 중계 서버(국립중앙도서관 + 카카오). 주소가 없으면 건너뜀
export async function serverIsbn(server, isbn) {
  if (!server) return null;
  return getJson(server.replace(/\/$/, '') + '/isbn?isbn=' + isbn, {}, 9000);
}
async function serverSearch(server, q) {
  if (!server) return [];
  const j = await getJson(server.replace(/\/$/, '') + '/search?q=' + encodeURIComponent(q), {}, 9000);
  return (j.documents || []).map(fromKakao);
}
const sameIsbn = (a, isbn) => a && toIsbn13(a) === isbn;

// ISBN으로 찾기
// 1) 카카오(기본 정보) + 국립중앙도서관(쪽수)  2) 쪽수가 없으면 Google Books → Open Library
// 모든 결과는 ISBN이 정확히 같은 책만 써요.
export async function lookupIsbn(raw, kakaoKey, server = '') {
  const isbn = toIsbn13(raw);
  let serverFail = false; // 서버 한도 초과(무료 하루 10만 번)·고장이면 건너뛰고 직접 입력으로
  const [srv, kDirect] = await Promise.all([
    serverIsbn(server, isbn).catch(() => (serverFail = true, null)),
    (server && !kakaoKey) ? Promise.resolve(null) : kakao(kakaoKey, { target: 'isbn', query: isbn }).then(r => r.find(b => sameIsbn(b.isbn, isbn)) || null).catch(() => null),
  ]);
  const k = kDirect || (srv?.kakao ? fromKakao(srv.kakao) : null);
  const k2 = k && sameIsbn(k.isbn, isbn) ? k : null;
  const nl = srv?.nl ? { title: srv.nl.title, author: srv.nl.author, publisher: srv.nl.publisher, cover: https(srv.nl.cover), pages: parsePages(srv.nl.pageText), src: 'nl' } : null;
  const found = [k2, nl];
  let pagesSrc = nl?.pages ? 'nl' : '';
  if (!pagesSrc || !(k2?.title || nl?.title)) {
    const [g, o] = await Promise.all([
      google('isbn:' + isbn).then(r => r.find(b => sameIsbn(b.isbn, isbn)) || null).catch(() => null),
      openLibraryIsbn(isbn).catch(() => null),
    ]);
    if (g) g.pages = parsePages(g.pages);
    if (o) o.pages = parsePages(o.pages);
    found.push(g, o);
    if (!pagesSrc) pagesSrc = g?.pages ? 'google' : o?.pages ? 'openlibrary' : '';
  }
  const list = found.filter(Boolean);
  if (!list.length) return null;
  const merged = { isbn, title: '', author: '', publisher: '', cover: '', pages: 0 };
  for (const f of list) for (const key of ['title', 'author', 'publisher', 'cover']) if (!merged[key] && f[key]) merged[key] = f[key];
  const pg = list.find(f => f.src === pagesSrc);
  merged.pages = pg ? pg.pages : 0;
  merged.pagesSrc = merged.pages ? pagesSrc : '';
  merged.lang = (k2 || nl) ? 'ko' : guessLang(merged);
  if (serverFail) merged.serverFail = true;
  return merged.title || merged.pages ? merged : null;
}

// 이미 등록된 책에 쪽수만 없을 때: 쪽수만 찾아요(국립중앙도서관 → Google → Open Library)
export async function lookupPages(isbn, server = '') {
  isbn = toIsbn13(isbn);
  let fail = false;
  const srv = await serverIsbn(server, isbn).catch(() => { fail = true; return null; });
  const n = parsePages(srv?.nl?.pageText);
  if (n) return { pages: n, pagesSrc: 'nl' };
  const g = await google('isbn:' + isbn).then(r => r.find(b => sameIsbn(b.isbn, isbn)) || null).catch(() => null);
  if (parsePages(g?.pages)) return { pages: parsePages(g.pages), pagesSrc: 'google' };
  const o = await openLibraryIsbn(isbn).catch(() => null);
  if (parsePages(o?.pages)) return { pages: parsePages(o.pages), pagesSrc: 'openlibrary' };
  return fail || !server || srv?.nlError ? { fail: true } : null; // 서버를 못 썼으면 다음에 다시 찾아봄
}

export const PAGE_SRC = { nl: '국립중앙도서관', google: 'Google Books', openlibrary: 'Open Library' };

// 제목·저자 검색
export async function searchBooks(q, kakaoKey, server = '') {
  q = q.trim(); if (!q) return [];
  if (isIsbn(q)) { const b = await lookupIsbn(q, kakaoKey, server); return b ? [b] : []; }
  const [k, g] = await Promise.all([
    (kakaoKey ? kakao(kakaoKey, { query: q }) : serverSearch(server, q)).catch(() => []),
    google(q).catch(() => []),
  ]);
  const seen = new Set(); const out = [];
  for (const b of [...k, ...g]) {
    const key = b.isbn || (b.title + '|' + b.author);
    if (seen.has(key)) continue; seen.add(key);
    b.lang = b.src === 'kakao' ? 'ko' : (b.langCode === 'ko' ? 'ko' : guessLang(b));
    out.push(b);
  }
  return out;
}
