// 잠수네 도서 검색 중계 서버 (Cloudflare Workers, 무료 플랜)
// - 국립중앙도서관 ISBN 서지정보 API(쪽수)와 카카오 책 검색 API를 대신 불러 줘요.
// - 인증키는 이 코드에 적지 않고, Cloudflare 설정의 "비밀(Secret)" 환경변수에만 넣어요.
//     NL_KEY          국립중앙도서관 Open API 인증키 (필수)
//     KAKAO_KEY       카카오 REST API 키 (선택: 넣으면 앱에 카카오 키를 따로 넣지 않아도 돼요)
//     ALLOWED_ORIGINS 앱 주소. 예: https://my-study-lab.github.io  (쉼표로 여러 개)
// - 앱 주소가 아닌 곳에서 부르면 거절하고, ISBN 13자리·짧은 검색어만 받아요.

const NL_URL = 'https://www.nl.go.kr/seoji/SearchApi.do';
const KAKAO_URL = 'https://dapi.kakao.com/v3/search/book';
const CACHE_SEC = 60 * 60 * 24 * 7; // 같은 ISBN은 7일 동안 다시 묻지 않음

export default {
  async fetch(req, env, ctx) {
    const origin = req.headers.get('Origin') || '';
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
    const okOrigin = allowed.includes(origin) || (allowed.includes('http://localhost') && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
    const cors = okOrigin ? { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin' } : {};
    const json = (obj, status = 200, extra = {}) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors, ...extra } });

    if (req.method === 'OPTIONS') return new Response(null, { status: okOrigin ? 204 : 403, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' } });
    if (req.method !== 'GET') return json({ error: 'method' }, 405);
    if (!okOrigin) return json({ error: 'origin' }, 403);

    const url = new URL(req.url);
    try {
      if (url.pathname === '/isbn') {
        const isbn = (url.searchParams.get('isbn') || '').replace(/[^0-9]/g, '');
        if (!/^97[89]\d{10}$/.test(isbn)) return json({ error: 'isbn' }, 400);
        const cache = caches.default;
        const key = new Request(`https://cache.local/isbn/${isbn}`);
        const hit = await cache.match(key);
        if (hit) { const body = await hit.text(); return new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors, 'X-Cache': 'HIT' } }); }
        const [nl, kakao] = await Promise.all([nlLookup(env, isbn), kakaoSearch(env, { target: 'isbn', query: isbn }).then(r => r ? r.find(d => isbnList(d.isbn).includes(isbn)) || null : null)]);
        const out = { isbn, nl: nl.book, nlError: nl.error || null, kakao: kakao || null, kakaoEnabled: !!env.KAKAO_KEY };
        const body = JSON.stringify(out);
        if (!nl.error) ctx?.waitUntil?.(cache.put(key, new Response(body, { headers: { 'Cache-Control': `max-age=${CACHE_SEC}` } })));
        return new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors } });
      }
      if (url.pathname === '/search') {
        const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
        if (!q) return json({ documents: [] });
        const docs = await kakaoSearch(env, { query: q, size: '20' });
        return json({ documents: docs || [], kakaoEnabled: !!env.KAKAO_KEY });
      }
      if (url.pathname === '/ping') return json({ ok: true, nl: !!env.NL_KEY, kakao: !!env.KAKAO_KEY });
      return json({ error: 'not found' }, 404);
    } catch (e) {
      return json({ error: 'server' }, 502);
    }
  },
};

function isbnList(s) { return String(s || '').split(/\s+/).filter(Boolean); }

async function timed(url, opts = {}, ms = 7000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctl.signal }); } finally { clearTimeout(t); }
}

// 국립중앙도서관 ISBN 서지정보: EA_ISBN이 정확히 같은 책만 사용
async function nlLookup(env, isbn) {
  if (!env.NL_KEY) return { book: null, error: 'no-key' };
  const q = new URLSearchParams({ cert_key: env.NL_KEY, result_style: 'json', page_no: '1', page_size: '10', isbn });
  let r;
  try { r = await timed(`${NL_URL}?${q}`); } catch { return { book: null, error: 'timeout' }; }
  if (!r.ok) return { book: null, error: 'http-' + r.status };
  let j; try { j = await r.json(); } catch { return { book: null, error: 'format' }; }
  if (j.RESULT === 'ERROR' || j.ERR_CODE) return { book: null, error: 'nl-' + (j.ERR_CODE || 'error') };
  const docs = Array.isArray(j.docs) ? j.docs : Array.isArray(j.DOCS) ? j.DOCS : [];
  const d = docs.find(x => String(x.EA_ISBN || '').replace(/[^0-9]/g, '') === isbn);
  if (!d) return { book: null };
  return { book: {
    title: d.TITLE || '', author: d.AUTHOR || '', publisher: d.PUBLISHER || '',
    pageText: d.PAGE || '', cover: d.TITLE_URL || '', isbn,
  } };
}

async function kakaoSearch(env, params) {
  if (!env.KAKAO_KEY) return null;
  const r = await timed(`${KAKAO_URL}?${new URLSearchParams(params)}`, { headers: { Authorization: 'KakaoAK ' + env.KAKAO_KEY } });
  if (!r.ok) return null;
  const j = await r.json();
  return (j.documents || []).map(d => ({ title: d.title, authors: d.authors, publisher: d.publisher, isbn: d.isbn, thumbnail: d.thumbnail }));
}
