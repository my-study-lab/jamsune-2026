// 포트폴리오 작성: 영역별 학습 내용·시간·사진·자료 + 메모 + Today/Weekly 결과분석 (자동 저장)
import { S, settings, canEditKid } from '../state.js';
import { ready, go, openModal, confirmBox, showPhoto } from '../app.js';
import { $, esc, today, addDays, fmtDate, fmtMin, toast, debounce, sanitizeHtml, compressImage, copyRich, isEmptyHtml } from '../util.js';
import { areasForDay, areaMinutes, getDay, readsOn, bookOf, areaLabel, dayStatus } from '../model.js';
import { saveEntry, saveDayFields, setDayStatus, addPhoto, removePhoto, photosForDay, cachedPhotos } from '../data.js';
import { coverImg, bookLine, todayTable, weeklyTable, areaCopy, portfolioCopy, tableCopy, kindLabel } from '../render.js';
import { openReadForm, addFlow } from './record.js';

let date = today();
const draftKey = (aId) => `draft:${S.fid}:${S.kidId}:${date}:${aId}`;

export function mount(root, params) {
  date = params.d || date || today();
  const savers = new Map();
  let photos = cachedPhotos(date) || {};
  let lastKid = S.kidId;

  const editorHtml = (key, html, ph) => `
    <div class="editor" data-key="${key}">
      <div class="tb"><button data-cmd="bold" title="굵게"><b>B</b></button><button data-cmd="italic" title="기울임"><i>I</i></button><button data-cmd="underline" title="밑줄"><u>U</u></button>
        <button data-cmd="foreColor" data-v="#1e5bd8" title="파랑"><span class="sw" style="background:#1e5bd8"></span></button><button data-cmd="foreColor" data-v="#d32f2f" title="빨강"><span class="sw" style="background:#d32f2f"></span></button><button data-cmd="foreColor" data-v="#222222" title="검정"><span class="sw" style="background:#222"></span></button>
        <button data-cmd="insertUnorderedList" title="목록">•</button><button data-cmd="removeFormat" title="서식 지우기">⌫</button></div>
      <div class="ed" contenteditable="${canEditKid(S.kidId)}" data-ph="${esc(ph)}">${html || ''}</div>
    </div>`;

  const areaCard = (a) => {
    return `<section class="wa" data-a="${a.id}" style="--ac:${a.color}">
      <div class="wa-h"><span class="wa-n">${esc(areaLabel(a))}</span><span class="wa-t" data-part="total"></span>
        <span class="wa-menu"><button class="btn tiny" data-act="copy" title="이 영역 복사">복사</button><button class="btn tiny" data-act="prev" title="전날 내용 가져오기">전날</button></span></div>
      <div class="wa-time">
        <span class="hm"><span class="dim small">직접 입력</span> <input type="number" min="0" max="23" data-f="h" aria-label="시간">시간 <input type="number" min="0" max="59" data-f="m" aria-label="분">분</span>
        <span class="quick"><button data-q="5">5분</button><button data-q="15">15분</button><button data-q="30">30분</button><button data-q="60">1시간</button><button data-act="skip" class="skipbtn">안 함</button><button data-act="fix">정정</button></span>
      </div>
      <div data-part="reads"></div>
      ${editorHtml(a.id, '', '학습 내용을 자유롭게 적어 주세요')}
      <div data-part="links"></div>
      <div data-part="photos" class="photos"></div>
      <div class="wa-f"><label class="btn tiny">📷 사진<input type="file" accept="image/*" multiple hidden data-act="photo"></label>${a.book ? '<button class="btn tiny" data-act="addbook">+ 책·영상 기록</button>' : ''}<button class="btn tiny" data-act="link">자료 연결</button></div>
    </section>`;
  };

  function draw() {
    if (!ready()) { root.innerHTML = '<div class="loading">불러오는 중…</div>'; return; }
    const areas = areasForDay(S.kid, S.months, date);
    const st = dayStatus(S.months, date);
    root.innerHTML = `
      <div class="card sticky-top">
        <div class="datebar"><button class="btn icon" data-d="-1" aria-label="이전 날">◀</button><input type="date" id="wr-date" value="${date}"><button class="btn icon" data-d="1" aria-label="다음 날">▶</button><button class="btn small" data-d="0">오늘</button>
        <span class="grow"></span><span class="tag ${st}" id="wr-st"></span></div>
      </div>
      <div class="wr-title">${esc(S.family.kids[S.kidId]?.name)}의 포트폴리오 · ${fmtDate(date)}</div>
      ${canEditKid(S.kidId) ? '' : '<div class="note">보기 전용이에요. 이 아이의 기록을 수정할 권한이 없어요.</div>'}
      <div id="wr-areas">${areas.map(areaCard).join('')}</div>
      <section class="wa memo"><div class="wa-h"><span class="wa-n">메모</span><span class="dim small">복사·인쇄에 포함</span></div>${editorHtml('memo', '', '오늘의 한마디, 칭찬, 다짐…')}</section>
      <section class="wa memo"><div class="wa-h"><span class="wa-n">비공개 메모</span><span class="dim small">복사에 포함되지 않아요</span></div>${editorHtml('pmemo', '', '엄마만 보는 메모')}</section>
      <div class="row gap wrap mt donebar"><button class="btn primary" id="wr-done"></button>
        <button class="btn" data-copy="en">영어 영역 복사</button><button class="btn" data-copy="all">전체 복사</button><button class="btn" id="wr-view">조회 화면</button><button class="btn" id="wr-print">인쇄</button></div>
      <div class="card mt"><div class="ch">Today 결과분석 <button class="btn tiny" data-tcopy="today">복사</button></div><div id="wr-today"></div></div>
      <div class="card"><div class="ch">Weekly 결과분석 <button class="btn tiny" data-tcopy="weekly">복사</button></div><div id="wr-weekly"></div></div>`;
    bind();
    update(true);
    loadPhotos();
  }

  async function loadPhotos() {
    const ids = Object.values(getDay(S.months, date)?.entries || {}).flatMap(e => e.photos || []);
    if (!ids.length || ids.every(id => photos[id])) return;
    try { photos = await photosForDay(date); updateParts(); } catch (e) { console.warn(e); }
  }

  // 자동 저장(입력 0.7초 뒤, 화면을 벗어날 때 즉시)
  function saverFor(key) {
    if (savers.has(key)) return savers.get(key);
    const d0 = date;
    const fn = debounce((html) => {
      const clean = sanitizeHtml(html);
      const p = key === 'memo' || key === 'pmemo' ? saveDayFields(d0, { [key]: clean }) : saveEntry(d0, key, { html: clean });
      p.then(() => { const k = `draft:${S.fid}:${S.kidId}:${d0}:${key}`; const dr = JSON.parse(localStorage.getItem(k) || 'null'); if (dr && dr.html === html) localStorage.removeItem(k); }).catch(() => { });
    }, 700);
    savers.set(key, fn); return fn;
  }
  const flushAll = () => { root.querySelectorAll('.ed').forEach(ed => { const s = savers.get(ed.closest('.editor').dataset.key); if (s && ed.dataset.dirty === '1') { s.flush(ed.innerHTML); ed.dataset.dirty = '0'; } }); };

  function bind() {
    root.querySelector('#wr-date').onchange = e => { flushAll(); go('write', { d: e.target.value || today() }); };
    root.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { flushAll(); const n = Number(b.dataset.d); go('write', { d: n ? addDays(date, n) : today() }); });
    root.querySelectorAll('.editor').forEach(ed => {
      const key = ed.dataset.key, box = ed.querySelector('.ed');
      ed.querySelector('.tb').addEventListener('mousedown', e => e.preventDefault());
      ed.querySelector('.tb').onclick = e => {
        const b = e.target.closest('[data-cmd]'); if (!b) return;
        box.focus(); document.execCommand(b.dataset.cmd, false, b.dataset.v || null);
        box.dispatchEvent(new Event('input'));
      };
      box.addEventListener('input', () => {
        box.dataset.dirty = '1';
        localStorage.setItem(`draft:${S.fid}:${S.kidId}:${date}:${key}`, JSON.stringify({ html: box.innerHTML, ts: Date.now() }));
        saverFor(key)(box.innerHTML);
      });
      box.addEventListener('blur', () => { if (box.dataset.dirty === '1') { saverFor(key).flush(box.innerHTML); box.dataset.dirty = '0'; } });
      box.addEventListener('paste', e => { // 붙여넣기는 글자만
        e.preventDefault(); const t = (e.clipboardData || window.clipboardData).getData('text/plain');
        document.execCommand('insertText', false, t);
      });
    });
    root.querySelector('#wr-areas').addEventListener('click', onAreaClick);
    root.querySelector('#wr-areas').addEventListener('change', onAreaChange);
    root.querySelector('#wr-done').onclick = async () => {
      flushAll();
      const st = getDay(S.months, date)?.status;
      if (st === 'done') { await setDayStatus(date, 'draft'); toast('완료를 취소했어요. 계속 수정할 수 있어요.'); }
      else { setDayStatus(date, 'done').catch(() => { }); toast('작성 완료! 달력에 완료 표시가 생겨요.'); }
    };
    root.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => { flushAll(); const c = portfolioCopy(date, { onlyEn: b.dataset.copy === 'en' }); copyRich(c.html, c.text); });
    root.querySelectorAll('[data-tcopy]').forEach(b => b.onclick = () => { const t = root.querySelector(`table[data-copy="${b.dataset.tcopy}"]`); if (t) { const c = tableCopy(t); copyRich(c.html, c.text); } });
    root.querySelector('#wr-view').onclick = () => { flushAll(); go('view', { d: date }); };
    root.querySelector('#wr-print').onclick = () => { flushAll(); go('print', { from: date, to: date }); };
  }

  function minutesInputs(sec) { return [sec.querySelector('[data-f="h"]'), sec.querySelector('[data-f="m"]')]; }
  function readInputs(sec) { const [h, m] = minutesInputs(sec); return Number(h.value || 0) * 60 + Number(m.value || 0); }

  async function onAreaClick(e) {
    const sec = e.target.closest('.wa'); if (!sec) return;
    const aId = sec.dataset.a;
    const q = e.target.closest('[data-q]');
    const act = e.target.closest('[data-act]')?.dataset.act;
    const entry = getDay(S.months, date)?.entries?.[aId] || {};
    if (!canEditKid(S.kidId) && (q || ['skip', 'fix', 'photo', 'addbook', 'link', 'prev'].includes(act))) return toast('수정 권한이 없어요.');
    if (q) { const v = (entry.min || 0) + Number(q.dataset.q); saveEntry(date, aId, { min: v, skip: false }); return; }
    if (act === 'skip') { // 안 함: 직접 적은 시간(시간·분 칸 모두)도 비워요
      const on = !entry.skip;
      const [h, mm] = minutesInputs(sec);
      if (on) { h.value = ''; mm.value = ''; if (document.activeElement === h || document.activeElement === mm) document.activeElement.blur(); }
      saveEntry(date, aId, on ? { skip: true, min: 0 } : { skip: false }); return;
    }
    if (act === 'fix') { // 정정: 시간·분 칸을 모두 비우고 다시 입력
      saveEntry(date, aId, { min: 0 });
      const [h, mm] = minutesInputs(sec); h.value = ''; mm.value = ''; h.focus();
      toast('시간을 0으로 되돌렸어요. 다시 눌러 쌓거나 직접 적어 주세요.', 3000); return;
    }
    if (act === 'copy') { const c = areaCopy(date, aId); copyRich(c.html, c.text); return; }
    if (act === 'prev') {
      const prev = getDay(S.months, addDays(date, -1))?.entries?.[aId];
      if (!prev || isEmptyHtml(prev.html)) return toast('전날 이 영역에 적은 내용이 없어요.');
      if (!isEmptyHtml(entry.html) && !(await confirmBox('지금 적힌 내용을 전날 내용으로 바꿀까요?', '바꾸기'))) return;
      saveEntry(date, aId, { html: prev.html }); return;
    }
    if (act === 'addbook') { addFlow('mine', date); return; }
    if (act === 'link') { linkFlow(aId); return; }
    const rli = e.target.closest('[data-read]');
    if (rli) { const r = readsOn(S.months, date).find(x => x.id === rli.dataset.read); if (r) openReadForm({ rec: r }); return; }
    const ph = e.target.closest('[data-photo]');
    if (ph) {
      const del = e.target.closest('.phx');
      if (del) { if (await confirmBox('이 사진을 삭제할까요?', '삭제')) { removePhoto(date, aId, ph.dataset.photo).catch(() => { }); } return; }
      if (photos[ph.dataset.photo]) showPhoto(photos[ph.dataset.photo]);
      return;
    }
    const lx = e.target.closest('[data-unlink]');
    if (lx) { saveEntry(date, aId, { links: (entry.links || []).filter(x => x !== lx.dataset.unlink) }); }
  }

  async function onAreaChange(e) {
    const sec = e.target.closest('.wa'); if (!sec) return;
    const aId = sec.dataset.a;
    if (e.target.matches('[data-f]')) { saveEntry(date, aId, { min: readInputs(sec), skip: false }); return; }
    if (e.target.matches('[data-act="photo"]')) {
      const files = Array.from(e.target.files || []); e.target.value = '';
      for (const f of files) {
        toast('사진 줄이는 중…');
        try {
          const img = await compressImage(f);
          const id = await addPhoto(date, aId, img);
          photos[id] = img.data; updateParts();
          toast('사진을 저장했어요.');
        } catch (err) { console.error(err); toast('사진을 저장하지 못했어요.'); }
      }
    }
  }

  function linkFlow(aId) {
    const m = openModal({ title: '자료 연결 (시간 없이 표시만)', body: `<p class="dim small">책·영상 자료를 이 영역에 표시만 해요. 읽은 쪽·완독·별점까지 남기려면 '+ 책·영상 기록'을 사용하세요.</p><input id="lk-q" placeholder="제목 찾기"><ul class="results mt" id="lk-l"></ul>` });
    const draw = () => {
      const q = m.el.querySelector('#lk-q').value.trim().toLowerCase();
      const list = Object.entries(S.books).filter(([, b]) => !q || (b.title || '').toLowerCase().includes(q)).slice(0, 100);
      m.el.querySelector('#lk-l').innerHTML = list.map(([id, b]) => `<li data-b="${esc(id)}">${coverImg(b, 'cov sm')}<div><b>${esc(b.title)}</b><div class="dim small">${kindLabel(b)}</div></div></li>`).join('') || '<div class="empty">등록된 자료가 없어요. 책 기록하기 &gt; 직접 등록으로 추가할 수 있어요.</div>';
    };
    m.el.querySelector('#lk-q').oninput = draw;
    m.el.querySelector('#lk-l').onclick = e => {
      const li = e.target.closest('[data-b]'); if (!li) return;
      const e0 = getDay(S.months, date)?.entries?.[aId] || {};
      if (!(e0.links || []).includes(li.dataset.b)) saveEntry(date, aId, { links: [...(e0.links || []), li.dataset.b] });
      m.close();
    };
    draw();
  }

  // 데이터가 바뀌면 편집 중이 아닌 부분만 새로 그림
  function updateParts() {
    const day = getDay(S.months, date);
    const reads = readsOn(S.months, date);
    for (const sec of root.querySelectorAll('.wa[data-a]')) {
      const aId = sec.dataset.a;
      const m = areaMinutes(S.months, date, aId, reads);
      const e = day?.entries?.[aId] || {};
      sec.querySelector('[data-part="total"]').innerHTML = m.skip && !m.total ? '<span class="tag">안 함</span>' : `<b>${fmtMin(m.total, '0분')}</b>${m.readMin && m.manual ? ` <small class="dim">(책 ${fmtMin(m.readMin)} + 직접 ${fmtMin(m.manual)})</small>` : m.readMin ? ' <small class="dim">(책 기록)</small>' : ''}`;
      sec.classList.toggle('skipped', m.skip);
      sec.querySelector('.skipbtn').classList.toggle('on', m.skip);
      const [h, mm] = minutesInputs(sec);
      if (document.activeElement !== h && document.activeElement !== mm) { const v = e.min || 0; h.value = Math.floor(v / 60) || ''; mm.value = v % 60 || ''; }
      sec.querySelector('[data-part="reads"]').innerHTML = m.reads.length ? `<div class="covers">${m.reads.map(r => coverImg(bookOf(S.books, r))).join('')}</div><ul class="blist click">${m.reads.map(r => `<li data-read="${r.id}">${bookLine(r)}</li>`).join('')}</ul>` : '';
      const links = (e.links || []).map(id => [id, S.books[id]]).filter(x => x[1]);
      sec.querySelector('[data-part="links"]').innerHTML = links.length ? `<div class="links">연결 자료: ${links.map(([id, b]) => `<span class="chip">${esc(b.title)} <button data-unlink="${esc(id)}" aria-label="연결 해제">✕</button></span>`).join(' ')}</div>` : '';
      sec.querySelector('[data-part="photos"]').innerHTML = (e.photos || []).map(id => `<span class="phw" data-photo="${id}">${photos[id] ? `<img class="ph" src="${photos[id]}" alt="">` : '<span class="ph ph-wait">사진</span>'}<button class="phx" aria-label="사진 삭제">✕</button></span>`).join('');
      const ed = sec.querySelector('.ed');
      if (document.activeElement !== ed && ed.dataset.dirty !== '1' && ed.innerHTML !== (e.html || '')) ed.innerHTML = e.html || '';
    }
    for (const key of ['memo', 'pmemo']) {
      const ed = root.querySelector(`.editor[data-key="${key}"] .ed`);
      if (ed && document.activeElement !== ed && ed.dataset.dirty !== '1' && ed.innerHTML !== (day?.[key] || '')) ed.innerHTML = day?.[key] || '';
    }
    const st = dayStatus(S.months, date);
    const stEl = root.querySelector('#wr-st'); stEl.className = 'tag ' + st; stEl.textContent = st === 'done' ? '작성 완료' : st === 'draft' ? '작성 중' : '미작성';
    root.querySelector('#wr-done').textContent = day?.status === 'done' ? '완료 취소' : '포트폴리오 작성 완료';
    root.querySelector('#wr-today').innerHTML = todayTable(date);
    root.querySelector('#wr-weekly').innerHTML = weeklyTable(date, settings().avgMode || 'recorded');
  }

  // 저장되지 못한 임시 글 복구
  function recoverDrafts() {
    const day = getDay(S.months, date);
    const prefix = `draft:${S.fid}:${S.kidId}:${date}:`;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i); if (!k?.startsWith(prefix)) continue;
      const key = k.slice(prefix.length);
      const dr = JSON.parse(localStorage.getItem(k) || 'null'); if (!dr) continue;
      const cur = key === 'memo' || key === 'pmemo' ? day?.[key] : day?.entries?.[key]?.html;
      if (sanitizeHtml(dr.html) === (cur || '')) { localStorage.removeItem(k); continue; }
      if (!day || (day.upd || 0) < dr.ts) {
        const ed = root.querySelector(`.editor[data-key="${key}"] .ed`);
        if (ed) { ed.innerHTML = dr.html; ed.dataset.dirty = '1'; saverFor(key)(dr.html); toast('저장되지 않았던 글을 복구했어요.'); }
      } else localStorage.removeItem(k);
    }
  }

  let drawn = false;
  function update(first = false) {
    if (!ready()) return;
    if (!drawn || lastKid !== S.kidId) { drawn = true; lastKid = S.kidId; draw(); recoverDrafts(); return; }
    // 영역 구성이 바뀌었으면 다시 그림
    const ids = areasForDay(S.kid, S.months, date).map(a => a.id).join(',');
    const shown = Array.from(root.querySelectorAll('.wa[data-a]')).map(s => s.dataset.a).join(',');
    if (ids !== shown && !root.querySelector('.ed:focus')) { flushAll(); draw(); return; }
    updateParts();
    loadPhotos();
  }
  const onHide = () => flushAll();
  window.addEventListener('pagehide', onHide);
  document.addEventListener('visibilitychange', onHide);
  if (ready()) { drawn = true; draw(); recoverDrafts(); } else root.innerHTML = '<div class="loading">불러오는 중…</div>';
  return {
    update: () => update(),
    unmount: () => { flushAll(); window.removeEventListener('pagehide', onHide); document.removeEventListener('visibilitychange', onHide); },
  };
}
