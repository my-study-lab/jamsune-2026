// 앱 시작, 로그인, 상단 아이 탭, 하단 메뉴, 화면 이동
import { S, P, changed, onChange, kidsList, canViewKid, isParent } from './state.js';
import { createStore } from './store.js';
import { createFamily } from './data.js';
import { $, esc, toast, today } from './util.js';
import { CONFIG } from './config.js';

export const VERSION = '1.1.2';

const VIEWS = {
  home: { title: '홈', nav: '홈', load: () => import('./views/home.js') },
  record: { title: '책 기록하기', nav: '책기록', load: () => import('./views/record.js') },
  write: { title: '포트폴리오 작성', nav: '작성', load: () => import('./views/write.js') },
  view: { title: '포트폴리오 조회', nav: '조회', load: () => import('./views/view.js') },
  shelf: { title: '나의 책장', nav: '책장', load: () => import('./views/shelf.js') },
  stats: { title: '누적 통계', nav: '통계', load: () => import('./views/stats.js') },
  settings: { title: '환경설정', nav: '설정', load: () => import('./views/settings.js') },
  print: { title: '인쇄', nav: null, load: () => import('./views/print.js') },
};

let current = null; // { name, mod, inst }
const unsubs = { family: null, books: null, kid: null, months: null };

// ---------- 시작 ----------
async function boot() {
  const cfg = { ...CONFIG };
  const qs = new URLSearchParams(location.search);
  if (qs.get('demo') === '1') cfg.forceLocal = true;
  if (qs.get('emu') && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) { // 개발자 시험용(에뮬레이터)
    cfg.emulator = { auth: '127.0.0.1:9099', firestore: '127.0.0.1:8080' };
    if (!cfg.firebase?.apiKey) cfg.firebase = { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-jamsune', appId: 'demo' };
  }
  S.config = cfg;
  try { S.store = await createStore(cfg); }
  catch (e) { console.error(e); fatal('앱을 시작하지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.<br><small>' + esc(e.message) + '</small>'); return; }
  document.body.classList.toggle('demo', S.store.mode === 'local');
  S.store.status.on(renderSaveStatus);
  S.store.onAuth(async user => {
    S.user = user;
    if (!user) { teardown(); showLogin(); return; }
    await enterFamily();
    import('./views/record.js'); // 독서 타이머 [기록] 버튼 연결
  });
  window.addEventListener('hashchange', route);
  onChange(what => current?.inst?.update?.(what));
  registerSW();
}

function fatal(html) { $('#view').innerHTML = `<div class="card center">${html}</div>`; }

function teardown() { Object.keys(unsubs).forEach(k => { unsubs[k]?.(); unsubs[k] = null; }); S.fid = null; S.family = null; S.kid = null; S.months = {}; S.books = {}; }

// ---------- 로그인 화면 ----------
function showLogin(msg = '') {
  document.body.classList.add('auth');
  const local = S.store.mode === 'local';
  $('#view').innerHTML = `<div class="login card">
    <h1>엄마와 계속되는 잠수네</h1>
    ${local && window.top !== window ? '<p class="note">미리보기 창 안에서는 카메라·인쇄·파일 받기·책 검색이 막혀 있어요. 실제 주소(GitHub Pages)에서는 모두 동작해요.</p>' : ''}
    ${local ? `<p class="dim">지금은 <b>체험 모드</b>예요. 기록이 이 기기에만 저장돼요.<br>여러 기기에서 함께 쓰려면 안내서의 Firebase 설정을 해 주세요.</p>
      <button class="btn primary wide" id="lg-local">체험 시작하기</button>` : `
    <form id="lg-form">
      <label>이메일<input type="email" id="lg-email" autocomplete="username" required></label>
      <label>비밀번호<input type="password" id="lg-pw" autocomplete="current-password" minlength="6" required></label>
      <div class="err">${esc(msg)}</div>
      <button class="btn primary wide" type="submit">로그인</button>
    </form>
    <div class="row gap"><button class="btn" id="lg-signup">처음이에요(가입)</button><button class="btn" id="lg-reset">비밀번호 찾기</button></div>
    <div class="or">또는</div>
    <button class="btn wide" id="lg-google">Google 계정으로 로그인</button>
    <p class="dim small">한 번 로그인하면 로그아웃하기 전까지 로그인 상태가 유지돼요.</p>`}
  </div>`;
  $('#kidtabs').innerHTML = ''; $('#nav').innerHTML = '';
  if (local) { $('#lg-local').onclick = () => S.store.signInLocal(); return; }
  const em = () => $('#lg-email').value, pw = () => $('#lg-pw').value;
  const err = e => { const m = authMsg(e); $('.login .err').textContent = m; };
  $('#lg-form').onsubmit = async ev => { ev.preventDefault(); try { await S.store.signIn(em(), pw()); } catch (e) { err(e); } };
  $('#lg-signup').onclick = async () => {
    if (!$('#lg-form').reportValidity()) return;
    try { await S.store.signUp(em(), pw()); try { await S.store.sendVerify(); } catch { } } catch (e) { err(e); }
  };
  $('#lg-reset').onclick = async () => { if (!em()) return err({ code: 'need-email' }); try { await S.store.resetPw(em()); toast('비밀번호 재설정 메일을 보냈어요.'); } catch (e) { err(e); } };
  $('#lg-google').onclick = async () => { try { await S.store.signInGoogle(); } catch (e) { err(e); } };
}
function authMsg(e) {
  const c = e?.code || '';
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return '이메일 또는 비밀번호가 맞지 않아요.';
  if (c.includes('email-already-in-use')) return '이미 가입된 이메일이에요. 로그인해 주세요.';
  if (c.includes('weak-password')) return '비밀번호는 6자 이상으로 해 주세요.';
  if (c.includes('invalid-email')) return '이메일 형식을 확인해 주세요.';
  if (c.includes('popup')) return '로그인 창이 닫혔어요. 다시 시도하거나 이메일로 로그인해 주세요.';
  if (c.includes('unauthorized-domain')) return '이 주소가 Firebase 로그인 허용 도메인에 없어요. 안내서 4단계를 확인해 주세요.';
  if (c === 'need-email') return '이메일을 먼저 입력해 주세요.';
  if (c.includes('network')) return '인터넷 연결을 확인해 주세요.';
  return '로그인하지 못했어요. (' + (c || e?.message || '') + ')';
}

// ---------- 가족 찾기 / 만들기 ----------
async function tryGet(path) { try { return await S.store.get(path); } catch { return null; } }
async function enterFamily() {
  document.body.classList.remove('auth');
  const u = S.user;
  $('#view').innerHTML = '<div class="loading">불러오는 중…</div>';
  let fid = null;
  if (S.store.mode === 'local') {
    fid = 'local';
    if (!(await tryGet('families/local'))) { S.fid = 'local'; await createFamily('local', u, '체험 가족'); }
  } else {
    const saved = localStorage.getItem('fid:' + u.uid);
    if (saved && await tryGet(`families/${saved}`)) fid = saved;
    if (!fid && u.email) { const inv = await tryGet(P.invite(u.email)); if (inv?.fid && await tryGet(`families/${inv.fid}`)) fid = inv.fid; }
    if (!fid && await tryGet(`families/${u.uid}`)) fid = u.uid;
  }
  if (!fid) return showNoFamily();
  localStorage.setItem('fid:' + u.uid, fid);
  S.fid = fid;
  unsubs.family = S.store.watchDoc(P.fam(), fam => {
    if (!fam) { showNoFamily(); return; }
    const first = !S.family; S.family = fam;
    if (first) { pickKid(); unsubs.books = S.store.watchCol(P.books(), docs => { const b = {}; docs.forEach(d => Object.assign(b, d.data.b || {})); S.books = b; S.ready.books = true; changed('books'); }); route(); }
    renderKidTabs(); changed('family');
  });
}
async function showNoFamily() {
  const u = S.user;
  $('#kidtabs').innerHTML = ''; $('#nav').innerHTML = '';
  const needVerify = u.email && !u.emailVerified;
  $('#view').innerHTML = `<div class="card login">
    <h2>가족 공간 연결</h2>
    <p><b>${esc(u.email || '')}</b> 계정으로 로그인했어요.</p>
    <p>엄마(관리자)라면 가족 공간을 새로 만들어 주세요. 세 아이(하용이·엘엘이·기쁨이)와 기본 학습 영역이 준비돼요.</p>
    <button class="btn primary wide" id="nf-create">우리 가족 공간 만들기</button>
    <hr>
    <p class="dim">가족에게 초대받은 경우: 엄마가 환경설정 &gt; 가족 계정에서 이 이메일을 추가하면 연결돼요.${needVerify ? '<br><b>초대받은 계정은 이메일 인증이 필요해요.</b>' : ''}</p>
    ${needVerify ? '<button class="btn wide" id="nf-verify">인증 메일 다시 보내기</button>' : ''}
    <button class="btn wide" id="nf-retry">다시 확인</button>
    <button class="btn wide ghost" id="nf-out">로그아웃</button></div>`;
  $('#nf-create').onclick = async () => {
    $('#nf-create').disabled = true;
    try { S.fid = u.uid; await createFamily(u.uid, u); await enterFamily(); }
    catch (e) { console.error(e); toast('만들지 못했어요: ' + e.message, 4000); $('#nf-create').disabled = false; }
  };
  $('#nf-retry').onclick = async () => { try { await S.store.reloadUser?.(); } catch { } S.user = { ...S.user, emailVerified: S.store.auth?.currentUser?.emailVerified ?? S.user.emailVerified }; enterFamily(); };
  $('#nf-out').onclick = () => S.store.signOut();
  if ($('#nf-verify')) $('#nf-verify').onclick = async () => { try { await S.store.sendVerify(); toast('인증 메일을 보냈어요. 메일의 링크를 누른 뒤 "다시 확인"을 눌러 주세요.', 4000); } catch (e) { toast('보내지 못했어요: ' + e.message); } };
}

// ---------- 아이 선택 ----------
function pickKid() {
  const kids = kidsList().filter(k => canViewKid(k.id));
  const saved = localStorage.getItem('kid:' + S.fid);
  const k = kids.find(x => x.id === saved) || kids[0];
  if (k) selectKid(k.id, false);
}
export function selectKid(k, rerender = true) {
  if (S.kidId === k && S.kid) return;
  unsubs.kid?.(); unsubs.months?.();
  S.kidId = k; S.kid = null; S.months = {}; S.ready.kid = S.ready.months = false;
  localStorage.setItem('kid:' + S.fid, k);
  unsubs.kid = S.store.watchDoc(P.kid(k), d => { S.kid = d || { areas: {}, plans: {} }; S.ready.kid = true; changed('kid'); });
  unsubs.months = S.store.watchCol(P.months(k), docs => { const m = {}; docs.forEach(d => m[d.id] = d.data); S.months = m; S.ready.months = true; changed('months'); });
  renderKidTabs();
  if (rerender) route();
}
function renderKidTabs() {
  const kids = kidsList();
  $('#kidtabs').innerHTML = kids.map(k => `<button class="kt${k.id === S.kidId ? ' on' : ''}" data-kid="${k.id}" ${canViewKid(k.id) ? '' : 'disabled'}>${esc(k.name)}</button>`).join('');
  $('#kidtabs').style.setProperty('--n', kids.length || 1);
  $('#kidtabs').onclick = e => { const b = e.target.closest('[data-kid]'); if (b && !b.disabled) selectKid(b.dataset.kid); };
}

// ---------- 화면 이동 ----------
export function go(name, params = {}) {
  const q = new URLSearchParams(params).toString();
  location.hash = `#/${name}${q ? '?' + q : ''}`;
}
function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, q] = h.split('?');
  return { name: VIEWS[name] ? name : 'home', params: Object.fromEntries(new URLSearchParams(q || '')) };
}
async function route() {
  if (!S.family || !S.kidId) return;
  const { name, params } = parseHash();
  current?.inst?.unmount?.();
  const def = VIEWS[name];
  document.body.dataset.view = name;
  $('#pagetitle').textContent = def.title;
  renderNav(name);
  const root = $('#view'); root.innerHTML = '<div class="loading">불러오는 중…</div>'; root.scrollTop = 0; window.scrollTo(0, 0);
  const mod = await def.load();
  if (parseHash().name !== name) return;
  root.innerHTML = '';
  current = { name, mod, inst: mod.mount(root, params) || {} };
}
function renderNav(active) {
  $('#nav').innerHTML = Object.entries(VIEWS).filter(([, v]) => v.nav).map(([k, v]) => `<a href="#/${k}" class="${k === active ? 'on' : ''}" data-nav="${k}">${v.nav}</a>`).join('');
}
export function ready() { return S.ready.kid && S.ready.months && S.kid; }

// ---------- 저장 상태 ----------
function renderSaveStatus(st) {
  const el = $('#savestat'); if (!el) return;
  const map = { saved: ['저장 완료', 'ok'], saving: ['저장 중…', 'ing'], offline: ['오프라인 · 기기에 임시저장', 'off'], fail: ['저장 실패 · 다시 시도해 주세요', 'bad'] };
  const [t, c] = map[st] || map.saved;
  el.textContent = (S.store?.mode === 'local' ? '체험 모드 · ' : '') + t; el.className = c;
}

// ---------- 모달(아래에서 올라오는 창) ----------
export function openModal({ title, body, wide = false, onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-bg';
  wrap.innerHTML = `<div class="modal${wide ? ' wide' : ''}" role="dialog"><div class="mh"><b>${esc(title || '')}</b><button class="x" aria-label="닫기">✕</button></div><div class="mb">${body || ''}</div></div>`;
  document.body.appendChild(wrap);
  document.body.classList.add('modal-open');
  const close = () => { wrap.remove(); if (!document.querySelector('.modal-bg')) document.body.classList.remove('modal-open'); onClose?.(); };
  wrap.querySelector('.x').onclick = close;
  wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
  return { el: wrap.querySelector('.mb'), root: wrap, close };
}
export function confirmBox(msg, okText = '확인') {
  return new Promise(res => {
    const m = openModal({ title: '확인', body: `<p>${msg}</p><div class="row end gap"><button class="btn" data-a="0">취소</button><button class="btn primary" data-a="1">${esc(okText)}</button></div>`, onClose: () => res(false) });
    m.el.onclick = e => { const b = e.target.closest('[data-a]'); if (b) { const v = b.dataset.a === '1'; m.root.remove(); document.body.classList.remove('modal-open'); res(v); } };
  });
}
export function choiceBox(msg, options) {
  return new Promise(res => {
    const m = openModal({ title: '확인', body: `<p>${msg}</p><div class="col gap">${options.map(([v, t]) => `<button class="btn ${v === options[0][0] ? '' : 'danger'}" data-c="${esc(v)}">${esc(t)}</button>`).join('')}<button class="btn" data-c="">취소</button></div>`, onClose: () => res(null) });
    m.el.onclick = e => { const b = e.target.closest('[data-c]'); if (b) { m.root.remove(); document.body.classList.remove('modal-open'); res(b.dataset.c || null); } };
  });
}
export function showPhoto(src) {
  const m = openModal({ title: '사진', body: `<img src="${src}" class="photo-full" alt="">`, wide: true });
  return m;
}

// ---------- 앱 업데이트 ----------
let wantReload = false;
function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.register('./sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw?.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          const bar = document.createElement('div'); bar.className = 'update-bar';
          bar.innerHTML = '새 버전이 있어요. <button class="btn small primary">업데이트</button>';
          bar.querySelector('button').onclick = () => { wantReload = true; nw.postMessage('skip'); };
          document.body.appendChild(bar);
        }
      });
    });
    setInterval(() => reg.update().catch(() => { }), 60 * 60 * 1000);
  }).catch(e => console.warn('SW', e));
  let reloaded = false;
  // 사용자가 [업데이트]를 눌렀을 때만 새로고침 (처음 설치 때는 새로고침하지 않음)
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (wantReload && !reloaded) { reloaded = true; location.reload(); } });
}

export { today };
boot();
