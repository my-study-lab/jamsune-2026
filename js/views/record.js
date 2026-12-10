// 책 기록하기: 바코드/ISBN/검색/내 책/직접 등록 → 독서 기록 입력
import { S, settings, canEditKid } from '../state.js';
import { ready, go, openModal, confirmBox, choiceBox } from '../app.js';
import { esc, today, addDays, fmtDate, fmtMin, toast, compressImage } from '../util.js';
import { readsOn, sortedAreas, areaInfo, allReads, shelf, bookOf, readRound, areaLabel, bookProgress } from '../model.js';
import { saveRead, deleteRead, deleteReads, upsertBook } from '../data.js';
import { coverImg, bookLine, kindLabel } from '../render.js';
import { lookupIsbn, lookupPages, searchBooks, isIsbn, toIsbn13, cleanIsbn, bookIdFor, guessLang, PAGE_SRC } from '../books.js';
import { CONFIG } from '../config.js';
const bookServer = () => settings().bookServer || CONFIG.bookServer || '';
import { scanIsbn } from '../scanner.js';
import { startTimer, timerState, elapsedSec, resetTimer, setTimerStopHandler } from '../timer.js';

let curDate = today();

const pctTag = id => { const p = bookProgress(S.months, S.books, id); return p.pct != null && !p.done ? ` · ${p.pct}%` : ''; };
const pbar = id => { const p = bookProgress(S.months, S.books, id); return p.pct != null && !p.done ? `<span class="pbar"><i style="width:${p.pct}%"></i></span>` : ''; };
export function mount(root, params) {
  if (params.d) curDate = params.d;
  const draw = () => {
    if (!ready()) { root.innerHTML = '<div class="loading">불러오는 중…</div>'; return; }
    const reads = readsOn(S.months, curDate);
    const reading = shelf(S.months, S.books).filter(s => s.status === 'reading').slice(0, 10);
    root.innerHTML = `
      <div class="card">
        <div class="datebar"><button class="btn icon" data-d="-1" aria-label="이전 날">◀</button><input type="date" id="rd-date" value="${curDate}"><button class="btn icon" data-d="1" aria-label="다음 날">▶</button><button class="btn small" data-d="0">오늘</button></div>
        <div class="addgrid">
          <button class="btn primary" data-add="scan">📷 바코드 스캔</button>
          <button class="btn" data-add="isbn">ISBN 입력</button>
          <button class="btn" data-add="search">제목·저자 검색</button>
          <button class="btn" data-add="mine">내 책에서 선택</button>
          <button class="btn" data-add="manual">직접 등록</button>
          <button class="btn" data-add="timer">⏱ 타이머</button>
        </div>
      </div>
      ${reading.length ? `<div class="card"><div class="ch">읽는 중인 책 <span class="dim small">눌러서 이어 기록</span></div><div class="hscroll">${reading.map(s => `<button class="bk" data-book="${esc(s.bookId)}">${coverImg(s.book)}<span>${esc(s.book.title)}</span><small>${kindLabel(s.book)}${pctTag(s.bookId)}</small>${pbar(s.bookId)}</button>`).join('')}</div></div>` : ''}
      <div class="card"><div class="ch">${fmtDate(curDate)} 독서·듣기 기록 <span class="dim small">${reads.length}건 · ${fmtMin(reads.reduce((s, r) => s + r.min, 0), '0분')}</span></div>
        ${reads.length ? `<ul class="rlist">${reads.map(r => `<li data-read="${r.id}">${coverImg(bookOf(S.books, r), 'cov sm')}<div><div class="dim small">${esc(areaLabel(areaInfo(S.kid, r.areaId)))}</div>${bookLine(r)}</div><span class="chev">›</span></li>`).join('')}</ul>`
          : '<div class="empty">이 날의 기록이 없어요. 위에서 책을 추가해 보세요.</div>'}
        <div class="note">여기 기록한 내용은 같은 날짜의 포트폴리오 해당 영역에 자동으로 표시돼요. <a href="#/write?d=${curDate}">포트폴리오 보기 ›</a></div>
      </div>`;
    root.querySelector('#rd-date').onchange = e => { curDate = e.target.value || today(); draw(); };
    root.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { const n = Number(b.dataset.d); curDate = n ? addDays(curDate, n) : today(); draw(); });
    root.querySelectorAll('[data-add]').forEach(b => b.onclick = () => addFlow(b.dataset.add, curDate));
    root.querySelectorAll('[data-book]').forEach(b => b.onclick = () => openReadForm({ bookId: b.dataset.book, date: curDate }));
    root.querySelectorAll('[data-read]').forEach(li => li.onclick = () => { const r = reads.find(x => x.id === li.dataset.read); openReadForm({ rec: r }); });
  };
  draw();
  return { update: draw };
}

// ---------- 책 추가 흐름 ----------
export function addFlow(kind, date = today()) {
  if (!canEditKid(S.kidId)) return toast('이 아이의 기록을 수정할 권한이 없어요.');
  if (kind === 'scan') return scanFlow(date);
  if (kind === 'isbn') return isbnFlow(date);
  if (kind === 'search') return searchFlow(date);
  if (kind === 'mine') return mineFlow(date);
  if (kind === 'manual') return openBookForm({}, b => openReadForm({ bookId: b, date }));
  if (kind === 'timer') {
    if (timerState()) return toast('타이머가 이미 화면 아래에서 돌아가고 있어요.');
    startTimer({}); toast('타이머 시작! 다 읽으면 아래 [기록]을 누르세요.');
  }
}

async function fromIsbn(isbn, date, modal) {
  isbn = toIsbn13(isbn);
  const id = 'i' + isbn;
  if (S.books[id]) {
    modal?.close();
    // 이미 등록된 책: 저장된 정보를 그대로 쓰고, 쪽수만 비어 있으면 쪽수만 찾아서 채워요
    if (!S.books[id].pages && !S.books[id].pagesChecked) {
      lookupPages(isbn, bookServer()).then(p => {
        if (p?.fail) return; // 서버 한도 초과·미설정이면 기록하지 않고 다음에 다시 시도
        const patch = p ? { pages: p.pages, pagesSrc: p.pagesSrc } : { pagesChecked: today() };
        S.books[id] = { ...S.books[id], ...patch };
        upsertBook(id, patch).catch(() => { });
        if (p) toast(`전체 쪽수 ${p.pages}쪽을 찾아서 채웠어요 (${PAGE_SRC[p.pagesSrc]}).`, 3000);
      }).catch(() => { });
    }
    return openReadForm({ bookId: id, date });
  }
  if (modal) modal.el.innerHTML = '<div class="loading">도서 정보를 찾는 중…</div>';
  let found = null;
  try { found = await lookupIsbn(isbn, settings().kakaoKey, bookServer()); } catch { }
  modal?.close();
  if (!found) toast('도서 정보를 찾지 못했어요. 직접 입력해 주세요.', 3000);
  else if (found.serverFail && !found.pages) toast('지금은 쪽수 서버를 쓸 수 없어요(오늘 무료 한도 초과 또는 점검). 쪽수는 직접 적어 주세요.', 4000);
  openBookForm(found || { isbn, lang: guessLang({ isbn }) }, bid => openReadForm({ bookId: bid, date }));
}

function scanFlow(date) {
  const m = openModal({ title: '바코드 스캔', body: `<div class="scanbox"><video id="sc-v" muted playsinline></video><div class="scanframe"><i></i><i></i><i></i><i></i><div class="scanline"></div></div><div class="scanbtns"><button class="btn small" id="sc-zoom" hidden>🔍 확대 1배</button><button class="btn small" id="sc-torch" hidden>🔦 불 켜기</button></div></div>
    <div class="dim small center" id="sc-s">카메라를 여는 중…</div>
    <div class="row gap mt"><input id="sc-in" inputmode="numeric" placeholder="ISBN 직접 입력 (13자리)"><button class="btn" id="sc-go">찾기</button></div>`, onClose: () => ctl?.stop() });
  let ctl = null;
  const v = m.el.querySelector('#sc-v');
  m.el.querySelector('#sc-go').onclick = () => { const x = m.el.querySelector('#sc-in').value; if (!isIsbn(x)) return toast('ISBN 번호를 확인해 주세요.'); ctl?.stop(); fromIsbn(x, date, m); };
  const onTorch = toggle => { const b = m.el.querySelector('#sc-torch'); if (!b) return; b.hidden = false; b.onclick = async () => { const on = await toggle(); b.textContent = on ? '🔦 불 끄기' : '🔦 불 켜기'; }; };
  const onZoom = next => { const b = m.el.querySelector('#sc-zoom'); if (!b) return; b.hidden = false; b.onclick = async () => { const v = await next(); b.textContent = `🔍 확대 ${v}배`; }; };
  scanIsbn(v, s => { const el = m.el.querySelector('#sc-s'); if (el) el.textContent = s; }, { onTorch, onZoom }).then(c => {
    ctl = c;
    c.result.then(code => { navigator.vibrate?.(80); fromIsbn(code, date, m); }).catch(e => { const el = m.el.querySelector('#sc-s'); if (el) el.textContent = e.message; });
  }).catch(e => { const el = m.el.querySelector('#sc-s'); if (el) el.textContent = e.message; });
}

function isbnFlow(date) {
  const m = openModal({ title: 'ISBN 입력', body: `<p class="dim small">책 뒷면 바코드 아래의 13자리 숫자(978… 또는 979…)를 입력하세요.</p>
    <div class="row gap"><input id="is-in" inputmode="numeric" autofocus placeholder="9788936433598"><button class="btn primary" id="is-go">찾기</button></div>` });
  const go2 = () => { const x = cleanIsbn(m.el.querySelector('#is-in').value); if (!isIsbn(x)) return toast('ISBN 번호가 올바르지 않아요. 다시 확인해 주세요.'); fromIsbn(x, date, m); };
  m.el.querySelector('#is-go').onclick = go2;
  m.el.querySelector('#is-in').onkeydown = e => { if (e.key === 'Enter') go2(); };
}

function searchFlow(date) {
  const hasKakao = !!(settings().kakaoKey || bookServer());
  const m = openModal({ title: '책 검색', wide: true, body: `<div class="row gap"><input id="sr-q" placeholder="제목 또는 저자" autofocus><button class="btn primary" id="sr-go">검색</button></div>
    ${hasKakao ? '' : '<div class="note">한글책 검색을 더 잘 하려면 환경설정에서 카카오 키를 넣어 주세요. (지금은 Google 도서에서 찾아요)</div>'}
    <div id="sr-res" class="mt"></div><div class="row end mt"><button class="btn" id="sr-manual">찾는 책이 없어요 · 직접 등록</button></div>` });
  const res = m.el.querySelector('#sr-res');
  // 먼저 가족 책 목록에서 찾기
  const local = q => Object.entries(S.books).filter(([, b]) => (b.title + ' ' + (b.author || '') + ' ' + (b.series || '')).toLowerCase().includes(q.toLowerCase())).slice(0, 10);
  const run = async () => {
    const q = m.el.querySelector('#sr-q').value.trim(); if (!q) return;
    const mine = local(q);
    res.innerHTML = (mine.length ? `<div class="ch small">우리 집 책</div><ul class="results">${mine.map(([id, b]) => `<li data-mine="${esc(id)}">${coverImg(b, 'cov sm')}<div><b>${esc(b.title)}</b><div class="dim small">${esc(b.author || '')} · ${kindLabel(b)}</div></div></li>`).join('')}</ul>` : '') + '<div class="loading">검색 중…</div>';
    let list = [];
    try { list = await searchBooks(q, settings().kakaoKey, bookServer()); } catch { }
    res.querySelector('.loading')?.remove();
    res.insertAdjacentHTML('beforeend', list.length ? `<div class="ch small">검색 결과</div><ul class="results">${list.map((b, i) => `<li data-i="${i}">${coverImg(b, 'cov sm')}<div><b>${esc(b.title)}</b><div class="dim small">${esc(b.author)} · ${esc(b.publisher)} ${b.isbn ? '· ' + b.isbn : ''}</div></div></li>`).join('')}</ul>` : '<div class="empty">검색 결과가 없어요. 직접 등록해 주세요.</div>');
    res.onclick = e => {
      const li = e.target.closest('li'); if (!li) return;
      if (li.dataset.mine) { m.close(); return openReadForm({ bookId: li.dataset.mine, date }); }
      const b = list[Number(li.dataset.i)]; m.close();
      if (b.isbn && S.books['i' + b.isbn]) return openReadForm({ bookId: 'i' + b.isbn, date });
      openBookForm(b, bid => openReadForm({ bookId: bid, date }));
    };
  };
  m.el.querySelector('#sr-go').onclick = run;
  m.el.querySelector('#sr-q').onkeydown = e => { if (e.key === 'Enter') run(); };
  m.el.querySelector('#sr-manual').onclick = () => { const q = m.el.querySelector('#sr-q').value; m.close(); openBookForm({ title: q }, bid => openReadForm({ bookId: bid, date })); };
}

function mineFlow(date) {
  const items = shelf(S.months, S.books);
  const seen = new Set(items.map(s => s.bookId));
  const others = Object.entries(S.books).filter(([id]) => !seen.has(id)).map(([id, b]) => ({ bookId: id, book: b, status: 'new' }));
  const all = [...items, ...others];
  const m = openModal({ title: '내 책에서 선택', wide: true, body: `<input id="mn-q" placeholder="제목·저자·시리즈로 찾기">
    <div class="seg mt" id="mn-f"><button class="on" data-f="all">전체</button><button data-f="reading">읽는 중</button><button data-f="done">완독</button><button data-f="new">다른 가족 책</button></div>
    <ul class="results mt" id="mn-l"></ul>` });
  let f = 'all';
  const draw = () => {
    const q = m.el.querySelector('#mn-q').value.trim().toLowerCase();
    const list = all.filter(s => (f === 'all' || s.status === f) && (!q || (s.book.title + ' ' + (s.book.author || '') + ' ' + (s.book.series || '')).toLowerCase().includes(q))).slice(0, 200);
    m.el.querySelector('#mn-l').innerHTML = list.length ? list.map(s => `<li data-b="${esc(s.bookId)}">${coverImg(s.book, 'cov sm')}<div><b>${esc(s.book.title)}</b><div class="dim small">${kindLabel(s.book)}${s.status === 'reading' ? ' · 읽는 중' : s.status === 'done' ? ' · 완독' : ''}${s.min ? ' · ' + fmtMin(s.min) : ''}</div></div></li>`).join('') : '<div class="empty">책이 없어요.</div>';
  };
  m.el.querySelector('#mn-q').oninput = draw;
  m.el.querySelector('#mn-f').onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; f = b.dataset.f; m.el.querySelectorAll('#mn-f button').forEach(x => x.classList.toggle('on', x === b)); draw(); };
  m.el.querySelector('#mn-l').onclick = e => { const li = e.target.closest('[data-b]'); if (li) { m.close(); openReadForm({ bookId: li.dataset.b, date }); } };
  draw();
}

// ---------- 책 정보 입력/수정 ----------
export function openBookForm(b = {}, onSaved, existingId = null) {
  b = { lang: 'ko', kind: 'book', ...b };
  if (!b.lang) b.lang = guessLang(b);
  const m = openModal({ title: existingId ? '책 정보 수정' : '책 정보 확인', body: `
    <div class="bookform">
      <div class="bf-cover" id="bf-cov">${coverImg(b)}</div>
      <div class="grid2">
        <label class="full">제목<input id="bf-title" value="${esc(b.title || '')}" required></label>
        <label>저자<input id="bf-author" value="${esc(b.author || '')}"></label>
        <label>출판사<input id="bf-pub" value="${esc(b.publisher || '')}"></label>
        <label>ISBN<input id="bf-isbn" inputmode="numeric" value="${esc(b.isbn || '')}"></label>
        <label>전체 쪽수<input id="bf-pages" type="number" min="0" inputmode="numeric" value="${b.pages || ''}" placeholder="직접 입력"><small class="dim" id="bf-psrc">${b.pages && b.pagesSrc ? `${PAGE_SRC[b.pagesSrc] || ''}에서 가져옴 · 고칠 수 있어요` : (b.isbn && !b.pages ? (b.serverFail ? '쪽수 서버를 쓸 수 없어요 · 직접 적어 주세요' : '자동으로 찾지 못했어요 · 직접 적어 주세요') : '')}</small></label>
        <label>구분<select id="bf-lang"><option value="ko"${b.lang === 'ko' ? ' selected' : ''}>한글</option><option value="en"${b.lang === 'en' ? ' selected' : ''}>영어</option></select></label>
        <label>종류<select id="bf-kind"><option value="book">책</option><option value="audio"${b.kind === 'audio' ? ' selected' : ''}>오디오(흘려·집중듣기)</option><option value="video"${b.kind === 'video' ? ' selected' : ''}>영상</option></select></label>
        <label>레벨(선택)<input id="bf-level" value="${esc(b.level || '')}" placeholder="예: J3"></label>
        <label>시리즈(선택)<input id="bf-series" value="${esc(b.series || '')}"></label>
        <label class="full">표지 이미지 주소<input id="bf-cover" value="${esc(b.cover || '')}" placeholder="https://… (비워도 돼요)"></label>
        <label class="full">또는 표지 사진 <input type="file" id="bf-file" accept="image/*"></label>
      </div>
      <div class="row end gap mt"><button class="btn" id="bf-cancel">취소</button><button class="btn primary" id="bf-save">${existingId ? '저장' : '저장하고 기록하기'}</button></div>
    </div>` });
  const $f = s => m.el.querySelector(s);
  $f('#bf-file').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    const { thumb } = await compressImage(f, 240, 60000);
    const { data } = await compressImage(f, 300, 45000);
    $f('#bf-cover').value = data || thumb; $f('#bf-cov').innerHTML = `<img class="cov" src="${data}">`;
  };
  $f('#bf-cancel').onclick = () => m.close();
  $f('#bf-save').onclick = async () => {
    const title = $f('#bf-title').value.trim(); if (!title) return toast('제목을 입력해 주세요.');
    const isbnRaw = cleanIsbn($f('#bf-isbn').value);
    const isbn = isbnRaw && isIsbn(isbnRaw) ? toIsbn13(isbnRaw) : '';
    const data = { title, author: $f('#bf-author').value.trim(), publisher: $f('#bf-pub').value.trim(), isbn, pages: Math.max(0, Math.round(Number($f('#bf-pages').value || 0))),
      pagesSrc: Number($f('#bf-pages').value || 0) === Number(b.pages || 0) ? (b.pagesSrc || '') : 'manual',
      lang: $f('#bf-lang').value, kind: $f('#bf-kind').value, level: $f('#bf-level').value.trim(), series: $f('#bf-series').value.trim(), cover: $f('#bf-cover').value.trim() };
    const id = existingId || bookIdFor(data);
    $f('#bf-save').disabled = true;
    S.books[id] = { ...(S.books[id] || {}), ...data }; // 화면에 바로 반영
    upsertBook(id, data).catch(() => toast('책 저장 실패. 인터넷을 확인해 주세요.'));
    m.close(); onSaved?.(id);
  };
}

// ---------- 독서 기록 입력/수정 ----------
function defaultArea(book, bookId) {
  const last = [...allReads(S.months)].reverse().find(r => r.bookId === bookId && r.areaId && S.kid.areas[r.areaId] && !S.kid.areas[r.areaId].deleted);
  if (last) return last.areaId;
  const areas = sortedAreas(S.kid);
  const linked = areas.filter(a => a.book);
  const want = book.lang === 'en' ? 'en' : 'etc';
  const hint = book.kind === 'book' || !book.kind ? 'book' : 'audio';
  return (linked.find(a => a.group === want && a.hint === hint) || linked.find(a => a.group === want) || linked[0] || areas[0])?.id || '';
}

export function openReadForm({ rec = null, bookId = null, date = null, min = 0 } = {}) {
  if (!canEditKid(S.kidId)) return toast('이 아이의 기록을 수정할 권한이 없어요.');
  const editing = !!rec;
  const bid = rec?.bookId || bookId;
  const book = bookOf(S.books, rec || { bookId: bid });
  const d = rec?.date || date || today();
  const prev = [...allReads(S.months)].reverse().find(r => r.bookId === bid && (!rec || r.id !== rec.id) && r.date <= d);
  const r = rec ? { ...rec } : {
    date: d, bookId: bid, areaId: defaultArea(book, bid), min: min || 0, status: 'reading', rating: prev?.rating || 0, memo: '',
    pFrom: prev?.pTo ? prev.pTo + 1 : '', pTo: '', pages: '',
  };
  const round = readRound(S.months, bid, r.date);
  const areas = sortedAreas(S.kid);
  if (r.areaId && !areas.find(a => a.id === r.areaId)) areas.push(areaInfo(S.kid, r.areaId));
  const m = openModal({ title: editing ? '독서 기록 수정' : '독서 기록', body: `
    <div class="readhead">${coverImg(book)}<div><b>${esc(book.title || '')}</b><div class="dim small">${esc(book.author || '')} · ${kindLabel(book)}${book.pages ? ` · ${book.pages}쪽` : ''}</div>
      <div class="small">${round > 1 ? `<span class="tag">${round}회차(재독)</span>` : '<span class="tag">첫 읽기</span>'} <button class="link" id="rf-editbook">책 정보 수정</button></div></div></div>
    <div class="grid2">
      <label>날짜<input type="date" id="rf-date" value="${r.date}"></label>
      <label>학습 영역<select id="rf-area">${areas.map(a => `<option value="${a.id}"${a.id === r.areaId ? ' selected' : ''}>${esc(areaLabel(a))}</option>`).join('')}</select></label>
    </div>
    <div class="fl">시간</div>
    <div class="timebox"><input type="number" id="rf-h" min="0" max="23" value="${Math.floor((r.min || 0) / 60) || ''}" placeholder="0">시간 <input type="number" id="rf-m" min="0" max="59" value="${(r.min || 0) % 60 || ''}" placeholder="0">분
      <span class="quick"><button data-q="5">+5분</button><button data-q="15">+15분</button><button data-q="30">+30분</button><button data-q="60">+1시간</button><button data-q="0" class="fixbtn">정정</button></span>
      <button class="btn small" id="rf-timer">⏱ 타이머</button></div>
    <div class="fl">읽은 쪽 <span class="dim small">범위 또는 쪽수 중 하나</span></div>
    <div class="row gap wrap"><input type="number" id="rf-from" min="0" value="${r.pFrom || ''}" placeholder="시작" class="w70">~<input type="number" id="rf-to" min="0" value="${r.pTo || ''}" placeholder="끝" class="w70">쪽 <span class="dim">또는</span> <input type="number" id="rf-pages" min="0" value="${r.pages || ''}" placeholder="쪽수" class="w70">쪽</div>
    <div class="progress" id="rf-prog"></div>
    <div class="fl">상태</div>
    <div class="seg" id="rf-st"><button data-s="reading" class="${r.status !== 'done' ? 'on' : ''}">읽는 중</button><button data-s="done" class="${r.status === 'done' ? 'on' : ''}">완독</button></div>
    <div class="fl">별점</div>
    <div class="starsel" id="rf-star">${[1, 2, 3, 4, 5].map(i => `<button data-r="${i}" class="${i <= r.rating ? 'on' : ''}">★</button>`).join('')}<button data-r="0" class="clear">지우기</button></div>
    <div class="grid2 mt">
      <label>레벨(책 정보)<input id="rf-level" value="${esc(book.level || '')}" placeholder="예: J4"></label>
      <label>시리즈(책 정보)<input id="rf-series" value="${esc(book.series || '')}"></label>
    </div>
    <label class="mt">메모<textarea id="rf-memo" rows="2" placeholder="간단한 메모">${esc(r.memo || '')}</textarea></label>
    <div class="row between mt">${editing ? '<button class="btn danger" id="rf-del">삭제</button>' : '<span></span>'}<div class="row gap"><button class="btn" id="rf-cancel">취소</button><button class="btn primary" id="rf-save">저장</button></div></div>` });
  const $f = s => m.el.querySelector(s);
  let status = r.status || 'reading', rating = r.rating || 0;
  const getMin = () => Number($f('#rf-h').value || 0) * 60 + Number($f('#rf-m').value || 0);
  const setMin = v => { v = Math.max(0, v); $f('#rf-h').value = Math.floor(v / 60) || ''; $f('#rf-m').value = v % 60 || ''; };
  m.el.querySelector('.quick').onclick = e => { const b = e.target.closest('[data-q]'); if (!b) return; const q = Number(b.dataset.q); setMin(q ? getMin() + q : 0); if (!q) { $f('#rf-h').focus(); toast('시간을 0으로 되돌렸어요. 다시 눌러 쌓거나 직접 적어 주세요.'); } };
  let stTouched = editing;
  const setStatus = v => { status = v; m.el.querySelectorAll('#rf-st button').forEach(x => x.classList.toggle('on', x.dataset.s === v)); };
  $f('#rf-st').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; stTouched = true; setStatus(b.dataset.s); };
  // 독서 진행률: 이 기록을 뺀 지금 회차 진행 + 이번에 읽은 쪽
  const base = bookProgress(S.months, S.books, bid, { excludeId: rec?.id || null });
  const baseRead = base.done ? 0 : base.read;
  const drawProg = () => {
    const total = Number(S.books[bid]?.pages || book.pages || 0);
    const to = Number($f('#rf-to').value || 0), cnt = Number($f('#rf-pages').value || 0);
    let cur = to > 0 ? Math.max(baseRead, to) : baseRead + cnt;
    const el = $f('#rf-prog');
    if (!total) { el.innerHTML = '<span class="dim small">전체 쪽수를 넣으면 진행률이 보여요 (책 정보 수정).</span>'; return; }
    cur = Math.min(cur, total);
    const pct = Math.round(cur / total * 100);
    el.innerHTML = `<div class="pbar"><i style="width:${pct}%"></i></div><span class="small">읽은 쪽 <b>${cur}</b> / ${total}쪽 · 남은 쪽 <b>${total - cur}</b>쪽 · <b>${pct}%</b>${cur >= total ? ' · <b class="ok">끝까지 읽음</b>' : ''}</span>`;
    if (!stTouched && (to > 0 || cnt > 0)) setStatus(cur >= total ? 'done' : 'reading');
  };
  ['#rf-from', '#rf-to', '#rf-pages'].forEach(id => $f(id).addEventListener('input', drawProg));
  drawProg();
  $f('#rf-star').onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; rating = Number(b.dataset.r); m.el.querySelectorAll('#rf-star [data-r]').forEach(x => x.classList.toggle('on', Number(x.dataset.r) <= rating && x.dataset.r !== '0')); };
  $f('#rf-timer').onclick = () => {
    if (timerState()) return toast('타이머가 이미 돌아가고 있어요. 화면 아래를 확인하세요.');
    startTimer({ bookId: bid, title: book.title, date: $f('#rf-date').value }); m.close(); toast('타이머 시작! 다 읽으면 아래 [기록]을 누르세요.');
  };
  $f('#rf-editbook').onclick = () => { m.close(); openBookForm(S.books[bid] || book, () => openReadForm({ rec, bookId: bid, date: d, min: getMin() }), bid); };
  $f('#rf-cancel').onclick = () => m.close();
  if (editing) $f('#rf-del').onclick = async () => {
    const others = allReads(S.months).filter(x => x.bookId === bid && x.id !== rec.id);
    if (!others.length) {
      if (await confirmBox('이 독서 기록을 삭제할까요? 포트폴리오와 통계에서도 함께 빠져요.', '삭제')) { await deleteRead(rec).catch(() => { }); m.close(); toast('삭제했어요.'); }
      return;
    }
    const pick = await choiceBox(`이 책에는 다른 날 기록이 ${others.length}개 더 있어요.<br>이 기록만 지우면 남은 기록 때문에 책이 '읽는 중' 목록에 그대로 보여요.`,
      [['one', '이 기록만 삭제'], ['all', `이 책 기록 모두 삭제 (${others.length + 1}개)`]]);
    if (!pick) return;
    if (pick === 'one') await deleteRead(rec).catch(() => { });
    else await deleteReads([rec, ...others]).catch(() => { });
    m.close(); toast('삭제했어요.');
  };
  $f('#rf-save').onclick = async () => {
    const pFrom = Number($f('#rf-from').value || 0), pTo = Number($f('#rf-to').value || 0);
    if (pFrom && pTo && pTo < pFrom) return toast('끝 쪽이 시작 쪽보다 작아요.');
    const lv = $f('#rf-level').value.trim(), se = $f('#rf-series').value.trim();
    if (bid && (lv !== (book.level || '') || se !== (book.series || ''))) { S.books[bid] = { ...(S.books[bid] || book), level: lv, series: se }; upsertBook(bid, { ...(S.books[bid]) }).catch(() => { }); }
    const data = { ...r, date: $f('#rf-date').value || d, areaId: $f('#rf-area').value, min: getMin(), pFrom, pTo, pages: Number($f('#rf-pages').value || 0), status, rating, memo: $f('#rf-memo').value.trim() };
    m.close();
    saveRead(data, rec).catch(e => toast('저장 실패: ' + e.message, 4000));
    toast('저장했어요. 포트폴리오에 자동 반영돼요.');
  };
}

// 타이머 [기록] 버튼 → 기록 창 열기
setTimerStopHandler((min, t) => {
  resetTimer();
  if (t?.bookId) openReadForm({ bookId: t.bookId, date: t.date || today(), min });
  else {
    toast(`${min}분 측정했어요. 어떤 책인지 골라 주세요.`, 3000);
    pendingMin = min; mineFlowWithMin(t?.date || today(), min);
  }
});
let pendingMin = 0;
function mineFlowWithMin(date, min) {
  mineFlow(date);
  // 선택 후 열리는 기록 창에 시간 채우기
  const obs = new MutationObserver(() => {
    const h = document.querySelector('#rf-h'); const mm = document.querySelector('#rf-m');
    if (h && mm && pendingMin) { h.value = Math.floor(pendingMin / 60) || ''; mm.value = pendingMin % 60 || ''; pendingMin = 0; obs.disconnect(); }
  });
  obs.observe(document.body, { childList: true, subtree: true });
  setTimeout(() => obs.disconnect(), 120000);
}
