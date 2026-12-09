// 도서 정보 검색: 카카오(한글책, 키 필요) + Google Books + Open Library(영어책, 키 불필요)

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

// ISBN으로 찾기: 여러 곳 결과를 합쳐 빈칸을 채움
export async function lookupIsbn(raw, kakaoKey) {
  const isbn = toIsbn13(raw);
  const tasks = [
    kakao(kakaoKey, { target: 'isbn', query: isbn }).then(r => r[0]).catch(() => null),
    google('isbn:' + isbn).then(r => r[0]).catch(() => null),
    openLibraryIsbn(isbn).catch(() => null),
  ];
  const [k, g, o] = await Promise.all(tasks);
  const found = [k, g, o].filter(Boolean);
  if (!found.length) return null;
  const merged = { isbn, title: '', author: '', publisher: '', cover: '', pages: 0 };
  for (const f of found) for (const key of ['title', 'author', 'publisher', 'cover', 'pages']) if (!merged[key] && f[key]) merged[key] = f[key];
  merged.lang = k ? 'ko' : guessLang(merged);
  return merged;
}

// 제목·저자 검색
export async function searchBooks(q, kakaoKey) {
  q = q.trim(); if (!q) return [];
  if (isIsbn(q)) { const b = await lookupIsbn(q, kakaoKey); return b ? [b] : []; }
  const [k, g] = await Promise.all([
    kakao(kakaoKey, { query: q }).catch(() => []),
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
