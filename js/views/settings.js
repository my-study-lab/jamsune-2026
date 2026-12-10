// 환경설정: 아이, 학습 영역, 학습 계획, 가족 계정·권한, 도서 검색 키, 백업·복원·내보내기
import { S, P, isParent, kidsList, settings } from '../state.js';
import { ready, openModal, confirmBox, selectKid, VERSION } from '../app.js';
import { esc, today, toast, download, uid, fmtMin } from '../util.js';
import { sortedAreas, planFor, COLORS } from '../model.js';
import { saveArea, savePlan, deletePlan, addKid, makeBackup, restoreBackup, exportReadsCsv, exportStudyCsv, deleteSampleData, addSampleData } from '../data.js';
import { DEL } from '../store.js';
import { searchBooks } from '../books.js';

const MODES = [['none', '계획 없음'], ['daily', '매일 같게'], ['weekday', '요일별'], ['weekly', '주간 목표']];

export function mount(root) {
  let planFrom = today();
  function draw() {
    if (!ready()) { root.innerHTML = '<div class="loading">불러오는 중…</div>'; return; }
    // 다시 그려도 펼쳐 둔 항목·스크롤 위치 유지
    const openState = new Map(Array.from(root.querySelectorAll('details')).map(d => [d.querySelector('summary')?.textContent, d.open]));
    const sy = window.scrollY;
    const parent = isParent();
    const kidName = S.family.kids[S.kidId]?.name;
    const areas = sortedAreas(S.kid, { inactive: true });
    const cur = planFor(S.kid, planFrom);
    const plans = Object.entries(S.kid.plans || {}).map(([id, p]) => ({ id, ...p })).sort((a, b) => b.from.localeCompare(a.from));
    const access = Object.entries(S.family.access || {});
    const local = S.store.mode === 'local';
    root.innerHTML = `
    ${parent ? `<details class="card" open><summary class="ch">아이 이름</summary>
      ${kidsList().map(k => `<div class="row gap mt"><input data-kidname="${k.id}" value="${esc(k.name)}"></div>`).join('')}
      <div class="row gap mt"><button class="btn small" id="kid-add">+ 아이 추가</button></div></details>` : ''}

    <details class="card" open><summary class="ch">${esc(kidName)}의 학습 영역</summary>
      <div class="note">영역 이름·순서를 바꾸거나 지워도 예전 포트폴리오와 통계는 그대로 남아요. (예전 기록에는 그때의 이름이 보여요)</div>
      <ul class="arealist">${areas.map((a, i) => `<li data-a="${a.id}" class="${a.active === false ? 'off' : ''}">
        <input type="color" value="${a.color}" data-f="color" aria-label="색상">
        <input value="${esc(a.name)}" data-f="name" aria-label="이름">
        <select data-f="group"><option value="en"${a.group === 'en' ? ' selected' : ''}>영어</option><option value="etc"${a.group !== 'en' ? ' selected' : ''}>영어 외</option></select>
        <label class="chk"><input type="checkbox" data-f="book"${a.book ? ' checked' : ''}>책·영상 연결</label>
        <label class="chk"><input type="checkbox" data-f="active"${a.active !== false ? ' checked' : ''}>사용</label>
        <span class="ord"><button data-mv="-1" ${i === 0 ? 'disabled' : ''} aria-label="위로">▲</button><button data-mv="1" ${i === areas.length - 1 ? 'disabled' : ''} aria-label="아래로">▼</button><button data-del aria-label="삭제">삭제</button></span></li>`).join('')}</ul>
      <div class="row gap wrap mt"><button class="btn small" id="area-add">+ 영역 추가</button><button class="btn small" id="area-copy">다른 아이 영역 가져오기</button></div>
    </details>

    <details class="card" open><summary class="ch">${esc(kidName)}의 학습 계획 (목표 시간)</summary>
      <div class="note">새 계획은 '적용 시작일'부터 반영돼요. 그 전 날짜의 달성률은 바뀌지 않아요. 계획이 없는 영역은 달성률 계산에서 빠져요.</div>
      <div class="row gap wrap"><label class="inline">적용 시작일 <input type="date" id="pl-from" value="${planFrom}"></label><span class="dim small">${cur ? `현재 보이는 값: ${cur.from}부터 적용된 계획` : '아직 계획이 없어요'}</span></div>
      <div class="tbl-wrap scroll-x"><table class="plan"><thead><tr><th>영역</th><th>방식</th><th>목표(분)</th></tr></thead><tbody>
      ${sortedAreas(S.kid).map(a => { const t = cur?.t?.[a.id] || { mode: 'none' }; return `<tr data-a="${a.id}"><th>${esc(a.name)}</th><td><select data-pm>${MODES.map(([k, v]) => `<option value="${k}"${t.mode === k ? ' selected' : ''}>${v}</option>`).join('')}</select></td>
        <td class="pv">${planInputs(t)}</td></tr>`; }).join('')}
      </tbody></table></div>
      <div class="row gap wrap mt"><button class="btn primary" id="pl-save">계획 저장</button></div>
      ${plans.length ? `<div class="ch small mt">계획 변경 기록</div><ul class="plist">${plans.map(p => `<li><span>${p.from}부터 ${p.sample ? '<span class="tag sample">예시</span>' : ''}</span><span class="dim small">${Object.entries(p.t || {}).filter(([, t]) => t.mode !== 'none').length}개 영역</span><button class="btn tiny" data-pload="${p.from}">보기</button><button class="btn tiny" data-pdel="${p.id}">삭제</button></li>`).join('')}</ul>` : ''}
    </details>

    <details class="card"><summary class="ch">결과분석 설정</summary>
      <div class="fl">Weekly 일평균 기준</div>
      <div class="seg" id="avg"><button data-v="recorded" class="${(settings().avgMode || 'recorded') === 'recorded' ? 'on' : ''}">기록한 날 기준</button><button data-v="all" class="${settings().avgMode === 'all' ? 'on' : ''}">전체 기간 기준</button></div>
    </details>

    ${parent && !local ? `<details class="card"><summary class="ch">가족 계정과 권한</summary>
      <div class="note">이메일을 추가하면 그 사람이 앱에 가입(또는 Google 로그인)했을 때 이 가족 기록에 연결돼요. 이메일 인증이 된 계정만 들어올 수 있어요.</div>
      <ul class="plist">${access.map(([em, a]) => `<li><span>${esc(em)}${em === S.family.ownerEmail ? ' (관리자)' : ''}</span><span class="dim small">${a.role === 'parent' ? '부모(모두 관리)' : `아이: ${esc(S.family.kids[a.kid]?.name || '')}${a.canView ? ' · 형제 보기' : ''}${a.canEdit ? ' · 형제 수정' : ''}`}</span>${em === S.family.ownerEmail ? '' : `<button class="btn tiny" data-unacc="${esc(em)}">삭제</button>`}</li>`).join('')}</ul>
      <div class="grid2 mt"><label>이메일<input id="ac-em" type="email" placeholder="example@gmail.com"></label>
        <label>역할<select id="ac-role"><option value="parent">부모(모든 아이 관리)</option><option value="child">아이</option></select></label>
        <label>아이 선택<select id="ac-kid">${kidsList().map(k => `<option value="${k.id}">${esc(k.name)}</option>`).join('')}</select></label>
        <label class="chk"><input type="checkbox" id="ac-view">다른 형제 기록 보기 허용</label>
        <label class="chk"><input type="checkbox" id="ac-edit">다른 형제 기록 수정 허용</label></div>
      <button class="btn small mt" id="ac-add">추가</button></details>` : ''}

    ${parent ? `<details class="card"><summary class="ch">도서 검색 설정 (카카오 키 · 쪽수 서버)</summary>
      <div class="note">한글책 검색·바코드 조회 정확도를 높여요. 키는 앱 저장소가 아니라 가족 데이터베이스에만 저장돼요. 발급 방법은 안내서 7번을 보세요.</div>
      <div class="row gap"><input id="kk" value="${esc(settings().kakaoKey || '')}" placeholder="카카오 REST API 키"><button class="btn small" id="kk-save">저장</button><button class="btn small" id="kk-test">시험</button></div>
      <div class="ch small mt">쪽수 자동 입력 서버 (국립중앙도서관)</div>
      <div class="note">안내서 7-2번대로 만든 중계 서버 주소를 넣으면, 바코드를 찍을 때 국립중앙도서관에서 전체 쪽수를 가져와요. 인증키는 서버에만 있고 앱에는 주소만 저장돼요.</div>
      <div class="row gap"><input id="bs" value="${esc(settings().bookServer || '')}" placeholder="https://jamsune-book.이름.workers.dev"><button class="btn small" id="bs-save">저장</button><button class="btn small" id="bs-test">시험</button></div></details>` : ''}

    <details class="card"><summary class="ch">데이터 백업·복원·내보내기</summary>
      <div class="row gap wrap"><button class="btn small" id="bk-full">전체 백업(사진 포함)</button><button class="btn small" id="bk-lite">전체 백업(사진 제외)</button>
        ${parent ? '<label class="btn small">백업 파일로 복원<input type="file" id="bk-restore" accept=".json,application/json" hidden></label>' : ''}</div>
      <div class="row gap wrap mt"><button class="btn small" id="csv-r">${esc(kidName)} 독서 기록 CSV(엑셀)</button><button class="btn small" id="csv-s">${esc(kidName)} 학습시간 CSV(엑셀)</button></div>
      <div class="row gap wrap mt"><button class="btn small" id="smp-add">예시 데이터 넣기</button><button class="btn small danger" id="smp-del">예시 데이터 모두 지우기</button>${local ? '<button class="btn small danger" id="wipe">체험 데이터 전부 지우기</button>' : ''}</div>
      <div class="note">백업 파일(.json)은 휴대폰·PC에 저장돼요. 한 달에 한 번 정도 받아 두면 안전해요.</div></details>

    <div class="card"><div class="row between wrap gap"><span class="small">${local ? '체험 모드(이 기기에만 저장)' : esc(S.user.email || '')} · 버전 ${VERSION}</span>
      <span class="row gap"><button class="btn small" id="upd">업데이트 확인</button><button class="btn small" id="logout">${local ? '체험 종료' : '로그아웃'}</button></span></div></div>`;
    root.querySelectorAll('details').forEach(d => { const k = d.querySelector('summary')?.textContent; if (openState.has(k)) d.open = openState.get(k); });
    window.scrollTo(0, sy);
    bind();
  }

  function planInputs(t) {
    if (t.mode === 'daily') return `<input type="number" min="0" step="5" data-pd value="${t.d || ''}" class="w70">분`;
    if (t.mode === 'weekday') return `<span class="wk">${'월화수목금토일'.split('').map((w, i) => `<label>${w}<input type="number" min="0" step="5" data-pw="${i}" value="${(t.w || [])[i] || ''}"></label>`).join('')}</span><button class="btn tiny" data-fill="wd">평일=월</button><button class="btn tiny" data-fill="we">주말=토</button>`;
    if (t.mode === 'weekly') return `주 <input type="number" min="0" step="10" data-pk value="${t.wk || ''}" class="w70">분`;
    return '<span class="dim">-</span>';
  }

  function bind() {
    const q = s => root.querySelector(s);
    root.querySelectorAll('[data-kidname]').forEach(i => i.onchange = () => { const v = i.value.trim(); if (v) S.store.merge(P.fam(), { kids: { [i.dataset.kidname]: { name: v } } }); });
    q('#kid-add') && (q('#kid-add').onclick = async () => {
      const m = openModal({ title: '아이 추가', body: '<input id="nk" placeholder="이름"><div class="row end mt"><button class="btn primary" id="nk-ok">추가</button></div>' });
      m.el.querySelector('#nk-ok').onclick = async () => { const v = m.el.querySelector('#nk').value.trim(); if (!v) return; m.close(); const id = await addKid(v); toast('추가했어요.'); selectKid(id); };
    });
    // 영역
    root.querySelectorAll('.arealist li').forEach(li => {
      const id = li.dataset.a;
      li.querySelectorAll('[data-f]').forEach(inp => inp.onchange = () => {
        const f = inp.dataset.f; let v = inp.type === 'checkbox' ? inp.checked : inp.value;
        if (f === 'name') { v = v.trim(); if (!v) return; }
        saveArea(id, { [f]: v });
      });
      li.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => {
        const list = sortedAreas(S.kid, { inactive: true });
        const i = list.findIndex(a => a.id === id), j = i + Number(b.dataset.mv);
        if (j < 0 || j >= list.length) return;
        [list[i], list[j]] = [list[j], list[i]];
        const patch = {}; list.forEach((a, k) => patch[a.id] = { order: k });
        S.store.merge(P.kid(), { areas: patch });
      });
      li.querySelector('[data-del]').onclick = async () => {
        if (await confirmBox('이 영역을 목록에서 지울까요? 예전 기록과 통계는 그대로 보관돼요.', '지우기')) saveArea(id, { deleted: true, active: false });
      };
    });
    q('#area-add').onclick = () => {
      const m = openModal({ title: '영역 추가', body: `<div class="grid2"><label class="full">이름<input id="na-n" placeholder="예: 국어, 피아노"></label><label>분류<select id="na-g"><option value="etc">영어 외</option><option value="en">영어</option></select></label><label class="chk"><input type="checkbox" id="na-b">책·영상 연결</label></div><div class="row end mt"><button class="btn primary" id="na-ok">추가</button></div>` });
      m.el.querySelector('#na-ok').onclick = () => {
        const n = m.el.querySelector('#na-n').value.trim(); if (!n) return;
        const all = sortedAreas(S.kid, { inactive: true, deleted: true });
        saveArea(uid('a'), { name: n, group: m.el.querySelector('#na-g').value, book: m.el.querySelector('#na-b').checked, order: all.length, color: COLORS[all.length % COLORS.length], active: true, deleted: false });
        m.close();
      };
    };
    q('#area-copy').onclick = () => {
      const others = kidsList().filter(k => k.id !== S.kidId);
      const m = openModal({ title: '다른 아이 영역 가져오기', body: `<p class="dim small">선택한 아이의 영역 중 없는 것만 추가해요.</p>${others.map(k => `<button class="btn wide mt" data-k="${k.id}">${esc(k.name)}</button>`).join('')}` });
      m.el.onclick = async e => {
        const b = e.target.closest('[data-k]'); if (!b) return;
        const other = await S.store.get(P.kid(b.dataset.k));
        const mine = new Set(sortedAreas(S.kid, { inactive: true, deleted: true }).map(a => a.name));
        const add = {}; let n = sortedAreas(S.kid, { inactive: true, deleted: true }).length;
        for (const [id, a] of Object.entries(other?.areas || {})) if (!a.deleted && !mine.has(a.name)) add[S.kid.areas[id] ? uid('a') : id] = { ...a, order: n++ };
        if (Object.keys(add).length) await S.store.merge(P.kid(), { areas: add });
        m.close(); toast(`${Object.keys(add).length}개 영역을 가져왔어요.`);
      };
    };
    // 계획
    q('#pl-from').onchange = e => { planFrom = e.target.value || today(); draw(); };
    root.querySelectorAll('table.plan tr[data-a]').forEach(tr => {
      tr.querySelector('[data-pm]').onchange = e => { tr.querySelector('.pv').innerHTML = planInputs({ mode: e.target.value }); bindFill(tr); };
      bindFill(tr);
    });
    q('#pl-save').onclick = async () => {
      const t = {};
      root.querySelectorAll('table.plan tr[data-a]').forEach(tr => {
        const mode = tr.querySelector('[data-pm]').value; const id = tr.dataset.a;
        if (mode === 'daily') t[id] = { mode, d: Number(tr.querySelector('[data-pd]').value || 0) };
        else if (mode === 'weekday') t[id] = { mode, w: Array.from({ length: 7 }, (_, i) => Number(tr.querySelector(`[data-pw="${i}"]`).value || 0)) };
        else if (mode === 'weekly') t[id] = { mode, wk: Number(tr.querySelector('[data-pk]').value || 0) };
        else t[id] = { mode: 'none' };
      });
      const same = Object.entries(S.kid.plans || {}).find(([, p]) => p.from === planFrom);
      if (planFrom < today() && !(await confirmBox(`적용 시작일(${planFrom})이 오늘보다 앞이에요. 그 날부터의 달성률이 새 계획으로 다시 계산돼요. 저장할까요?`, '저장'))) return;
      await savePlan(same ? same[0] : uid('pl'), { from: planFrom, ts: Date.now(), t });
      toast(`${planFrom}부터 적용되는 계획을 저장했어요.`);
    };
    root.querySelectorAll('[data-pload]').forEach(b => b.onclick = () => { planFrom = b.dataset.pload; draw(); });
    root.querySelectorAll('[data-pdel]').forEach(b => b.onclick = async () => { if (await confirmBox('이 계획 기록을 지울까요? 그 기간의 달성률이 이전 계획 기준으로 바뀌어요.', '지우기')) deletePlan(b.dataset.pdel); });
    // 일평균
    q('#avg').onclick = e => { const b = e.target.closest('[data-v]'); if (b) S.store.merge(P.fam(), { settings: { avgMode: b.dataset.v } }); };
    // 가족 계정
    if (q('#ac-add')) {
      q('#ac-add').onclick = async () => {
        const em = q('#ac-em').value.trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return toast('이메일을 확인해 주세요.');
        const role = q('#ac-role').value;
        const a = role === 'parent' ? { role } : { role, kid: q('#ac-kid').value, canView: q('#ac-view').checked, canEdit: q('#ac-edit').checked };
        try {
          await S.store.merge(P.invite(em), { fid: S.fid, role, by: S.user.email, ts: Date.now() });
          await S.store.merge(P.fam(), { access: { [em]: a } });
          toast('추가했어요. 그 이메일로 가입·로그인하면 연결돼요.', 3000);
        } catch (e) { toast('추가하지 못했어요: ' + e.message, 4000); }
      };
      root.querySelectorAll('[data-unacc]').forEach(b => b.onclick = async () => {
        const em = b.dataset.unacc;
        if (!(await confirmBox(`${em} 계정의 접근을 없앨까요?`, '삭제'))) return;
        await S.store.merge(P.fam(), { access: { [em]: DEL } });
        S.store.del(P.invite(em)).catch(() => { });
      });
    }
    // 카카오 키
    if (q('#kk-save')) {
      q('#kk-save').onclick = () => { S.store.merge(P.fam(), { settings: { kakaoKey: q('#kk').value.trim() } }); toast('저장했어요.'); };
      q('#kk-test').onclick = async () => {
        const key = q('#kk').value.trim(); if (!key) return toast('키를 먼저 입력해 주세요.');
        try {
          const r = await fetch('https://dapi.kakao.com/v3/search/book?size=1&query=' + encodeURIComponent('어린왕자'), { headers: { Authorization: 'KakaoAK ' + key } });
          toast(r.ok ? '카카오 책 검색이 잘 돼요!' : `키가 맞지 않아요 (오류 ${r.status})`, 3000);
        } catch { toast('연결하지 못했어요. 인터넷을 확인해 주세요.'); }
      };
    }
    // 쪽수 서버
    if (q('#bs-save')) {
      const clean = () => q('#bs').value.trim().replace(/\/+$/, '');
      q('#bs-save').onclick = () => {
        const v = clean(); if (v && !/^https:\/\/[^\s/]+/.test(v)) return toast('https:// 로 시작하는 주소를 넣어 주세요.');
        S.store.merge(P.fam(), { settings: { bookServer: v } }); toast('저장했어요.');
      };
      q('#bs-test').onclick = async () => {
        const v = clean(); if (!v) return toast('서버 주소를 먼저 입력해 주세요.');
        try {
          const r = await fetch(v + '/isbn?isbn=9788936434120');
          if (r.status === 403) return toast('서버가 이 앱 주소를 허용하지 않아요. ALLOWED_ORIGINS를 확인해 주세요.', 4000);
          const j = await r.json();
          if (j.nlError === 'no-key') return toast('서버에 NL_KEY(국립중앙도서관 키)가 없어요.', 4000);
          if (j.nlError) return toast('국립중앙도서관 연결 오류: ' + j.nlError, 4000);
          toast(j.nl ? `잘 돼요! 「${j.nl.title}」 ${j.nl.pageText || '쪽수 정보 없음'}` : '서버는 연결됐지만 시험 책을 찾지 못했어요.', 4000);
        } catch { toast('서버에 연결하지 못했어요. 주소를 확인해 주세요.', 3000); }
      };
    }
    // 백업
    const backup = async withPhotos => { toast('백업 파일 만드는 중…'); try { const j = await makeBackup(withPhotos); download(`잠수네_백업_${today()}${withPhotos ? '' : '_사진제외'}.json`, JSON.stringify(j), 'application/json'); } catch (e) { toast('백업 실패: ' + e.message, 4000); } };
    q('#bk-full').onclick = () => backup(true);
    q('#bk-lite').onclick = () => backup(false);
    if (q('#bk-restore')) q('#bk-restore').onchange = async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      let j; try { j = JSON.parse(await f.text()); } catch { return toast('백업 파일을 읽지 못했어요.'); }
      if (!(await confirmBox(`${j.exported?.slice(0, 10) || ''} 백업으로 복원할까요? 백업에 있는 날짜·책·설정이 백업 내용으로 덮어써져요. (백업에 없는 새 기록은 남아요)`, '복원'))) return;
      try { await restoreBackup(j, msg => toast(msg)); toast('복원을 마쳤어요.'); } catch (err) { toast('복원 실패: ' + err.message, 4000); }
    };
    q('#csv-r').onclick = () => exportReadsCsv(S.family.kids[S.kidId]?.name || '');
    q('#csv-s').onclick = () => exportStudyCsv(S.family.kids[S.kidId]?.name || '');
    q('#smp-add').onclick = async () => { await addSampleData(); toast('예시 데이터를 넣었어요. (예시 표시)'); };
    q('#smp-del').onclick = async () => { if (!(await confirmBox('예시 데이터를 모두 지울까요? 직접 입력한 기록은 지워지지 않아요.', '지우기'))) return; const n = await deleteSampleData(); toast(`예시 데이터 ${n}개를 지웠어요.`); };
    if (q('#wipe')) q('#wipe').onclick = async () => { if (await confirmBox('이 기기의 체험 데이터를 전부 지울까요?', '전부 지우기')) { await S.store.wipeAll(); location.reload(); } };
    q('#upd').onclick = async () => {
      const reg = await navigator.serviceWorker?.getRegistration?.();
      if (!reg) return toast('최신 버전이에요.');
      await reg.update(); toast(reg.installing || reg.waiting ? '새 버전을 받는 중이에요. 잠시 후 업데이트 버튼이 보여요.' : '최신 버전이에요.');
    };
    q('#logout').onclick = async () => { if (await confirmBox(S.store.mode === 'local' ? '체험을 종료할까요? (데이터는 이 기기에 남아요)' : '로그아웃할까요?', '확인')) S.store.signOut(); };
  }
  function bindFill(tr) {
    tr.querySelectorAll('[data-fill]').forEach(b => b.onclick = () => {
      const ins = Array.from({ length: 7 }, (_, i) => tr.querySelector(`[data-pw="${i}"]`));
      if (b.dataset.fill === 'wd') for (let i = 1; i < 5; i++) ins[i].value = ins[0].value;
      else ins[6].value = ins[5].value;
    });
  }
  draw();
  // 글자를 입력하는 중에는 다시 그리지 않음(입력 내용 보호)
  return { update: () => { const a = document.activeElement; if (!(root.contains(a) && a.matches('input:not([type=checkbox]):not([type=color]), select, textarea'))) draw(); } };
}
