// 데이터 저장소: Firebase(실제 사용) 또는 이 기기 안(체험 모드) 중 하나를 같은 방식으로 사용합니다.
export const DEL = { __del: true };

function isPlain(o) { return o && typeof o === 'object' && !Array.isArray(o) && o !== DEL; }
function clone(o) { return o === undefined ? undefined : JSON.parse(JSON.stringify(o)); }
export function deepMerge(target, src) {
  const out = isPlain(target) ? { ...target } : {};
  for (const [k, v] of Object.entries(src)) {
    if (v === DEL || (v && v.__del)) delete out[k];
    else if (isPlain(v)) out[k] = deepMerge(out[k], v);
    else out[k] = clone(v);
  }
  return out;
}
function parentOf(path) { const p = path.split('/'); p.pop(); return p.join('/'); }
function idOf(path) { return path.split('/').pop(); }

// ---------- 저장 상태 표시 ----------
class StatusTracker {
  constructor() { this.pending = 0; this.failed = false; this.listeners = new Set(); }
  on(cb) { this.listeners.add(cb); cb(this.state()); return () => this.listeners.delete(cb); }
  state() {
    if (this.failed) return 'fail';
    if (this.pending > 0) return navigator.onLine === false ? 'offline' : 'saving';
    return 'saved';
  }
  emit() { const s = this.state(); this.listeners.forEach(cb => cb(s)); }
  track(promise) {
    this.pending++; this.failed = false; this.emit();
    return promise.then(r => { this.pending--; this.emit(); return r; },
      e => { this.pending--; this.failed = true; this.emit(); console.error('저장 실패', e); throw e; });
  }
}

function localStorage_get(k) { try { return localStorage.getItem(k); } catch { return null; } }
function localStorage_set(k, v) { try { localStorage.setItem(k, v); } catch { } }

// ---------- 체험 모드: 이 기기의 IndexedDB에 저장 ----------
class LocalBackend {
  constructor() {
    this.mode = 'local';
    this.docs = new Map();
    this.watchers = new Set();
    this.status = new StatusTracker();
    this.authCbs = new Set();
    this.user = null;
  }
  async init() {
    try { await this._open(); } catch (e) { console.warn('이 기기 저장소를 쓸 수 없어 임시 메모리로 실행합니다', e); this.db = null; }
    this.user = localStorage_get('local-signed-in') === '0' ? null : { uid: 'local', email: 'demo@local', emailVerified: true, local: true };
  }
  async _open() {
    this.db = await new Promise((res, rej) => {
      const r = indexedDB.open('jamsune-local', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('docs');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    await new Promise((res, rej) => {
      const tx = this.db.transaction('docs', 'readonly');
      const st = tx.objectStore('docs');
      const req = st.openCursor();
      req.onsuccess = () => { const c = req.result; if (c) { this.docs.set(c.key, c.value); c.continue(); } else res(); };
      req.onerror = () => rej(req.error);
    });
  }
  _persist(path) {
    if (!this.db) return Promise.resolve();
    return new Promise((res, rej) => {
      const tx = this.db.transaction('docs', 'readwrite');
      const st = tx.objectStore('docs');
      if (this.docs.has(path)) st.put(this.docs.get(path), path); else st.delete(path);
      tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
    });
  }
  _notify(path) {
    const parent = parentOf(path);
    for (const w of this.watchers) {
      if (w.type === 'doc' && w.path === path) queueMicrotask(() => w.fire());
      if (w.type === 'col' && w.path === parent) queueMicrotask(() => w.fire());
    }
  }
  watchDoc(path, cb) {
    const w = { type: 'doc', path, fire: () => cb(clone(this.docs.get(path)) ?? null) };
    this.watchers.add(w); queueMicrotask(w.fire);
    return () => this.watchers.delete(w);
  }
  _col(path, eq) {
    const out = [];
    for (const [p, d] of this.docs) {
      if (parentOf(p) === path && (!eq || d[eq[0]] === eq[1])) out.push({ id: idOf(p), data: clone(d) });
    }
    return out;
  }
  watchCol(path, cb, eq) {
    const w = { type: 'col', path, fire: () => cb(this._col(path, eq)) };
    this.watchers.add(w); queueMicrotask(w.fire);
    return () => this.watchers.delete(w);
  }
  async get(path) { return clone(this.docs.get(path)) ?? null; }
  async getCol(path, eq) { return this._col(path, eq); }
  merge(path, obj) {
    this.docs.set(path, deepMerge(this.docs.get(path), obj));
    this._notify(path);
    return this.status.track(this._persist(path));
  }
  set(path, obj) {
    this.docs.set(path, deepMerge({}, obj));
    this._notify(path);
    return this.status.track(this._persist(path));
  }
  del(path) {
    this.docs.delete(path); this._notify(path);
    return this.status.track(this._persist(path));
  }
  // 체험 모드 로그인(가짜)
  onAuth(cb) { this.authCbs.add(cb); queueMicrotask(() => cb(this.user)); return () => this.authCbs.delete(cb); }
  async signOut() { localStorage_set('local-signed-in', '0'); this.user = null; this.authCbs.forEach(cb => cb(null)); }
  async signInLocal() { localStorage_set('local-signed-in', '1'); this.user = { uid: 'local', email: 'demo@local', emailVerified: true, local: true }; this.authCbs.forEach(cb => cb(this.user)); }
  async wipeAll() {
    const paths = [...this.docs.keys()];
    this.docs.clear();
    if (this.db) await new Promise(res => { const tx = this.db.transaction('docs', 'readwrite'); tx.objectStore('docs').clear(); tx.oncomplete = res; });
    paths.forEach(p => this._notify(p));
  }
}

// ---------- 실제 사용: Firebase ----------
class FirebaseBackend {
  constructor(config) { this.mode = 'firebase'; this.config = config; this.status = new StatusTracker(); }
  async init() {
    const fb = this.fb = await import('../vendor/firebase.js');
    const app = fb.initializeApp(this.config.firebase);
    this.auth = fb.getAuth(app);
    try {
      this.db = fb.initializeFirestore(app, { localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() }) });
    } catch (e) {
      console.warn('오프라인 저장소를 쓸 수 없어 기본 모드로 실행합니다', e);
      this.db = fb.initializeFirestore(app, {});
    }
    if (this.config.emulator) {
      fb.connectAuthEmulator(this.auth, `http://${this.config.emulator.auth}`, { disableWarnings: true });
      const [h, p] = this.config.emulator.firestore.split(':');
      fb.connectFirestoreEmulator(this.db, h, Number(p));
    }
    window.addEventListener('online', () => this.status.emit());
    window.addEventListener('offline', () => this.status.emit());
  }
  _ref(path) { return this.fb.doc(this.db, path); }
  _conv(v) {
    if (v === DEL || (v && v.__del)) return this.fb.deleteField();
    if (isPlain(v)) { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = this._conv(x); return o; }
    return v;
  }
  watchDoc(path, cb, onErr) {
    return this.fb.onSnapshot(this._ref(path), s => cb(s.exists() ? s.data() : null), e => { console.error(path, e); onErr ? onErr(e) : cb(null); });
  }
  watchCol(path, cb, eq, onErr) {
    let q = this.fb.collection(this.db, path);
    if (eq) q = this.fb.query(q, this.fb.where(eq[0], '==', eq[1]));
    return this.fb.onSnapshot(q, s => cb(s.docs.map(d => ({ id: d.id, data: d.data() }))), e => { console.error(path, e); onErr ? onErr(e) : cb([]); });
  }
  async get(path) { const s = await this.fb.getDoc(this._ref(path)); return s.exists() ? s.data() : null; }
  async getCol(path, eq) {
    let q = this.fb.collection(this.db, path);
    if (eq) q = this.fb.query(q, this.fb.where(eq[0], '==', eq[1]));
    const s = await this.fb.getDocs(q); return s.docs.map(d => ({ id: d.id, data: d.data() }));
  }
  merge(path, obj) { return this.status.track(this.fb.setDoc(this._ref(path), this._conv(obj), { merge: true })); }
  set(path, obj) { return this.status.track(this.fb.setDoc(this._ref(path), this._conv(obj))); }
  del(path) { return this.status.track(this.fb.deleteDoc(this._ref(path))); }

  onAuth(cb) { return this.fb.onAuthStateChanged(this.auth, u => cb(u ? { uid: u.uid, email: (u.email || '').toLowerCase(), emailVerified: u.emailVerified, raw: u } : null)); }
  signIn(email, pw) { return this.fb.signInWithEmailAndPassword(this.auth, email.trim(), pw); }
  signUp(email, pw) { return this.fb.createUserWithEmailAndPassword(this.auth, email.trim(), pw); }
  signInGoogle() { return this.fb.signInWithPopup(this.auth, new this.fb.GoogleAuthProvider()); }
  resetPw(email) { return this.fb.sendPasswordResetEmail(this.auth, email.trim()); }
  sendVerify() { return this.fb.sendEmailVerification(this.auth.currentUser); }
  async reloadUser() { await this.auth.currentUser?.reload(); await this.auth.currentUser?.getIdToken(true); return this.auth.currentUser; }
  signOut() { return this.fb.signOut(this.auth); }
}

export async function createStore(config) {
  const useFirebase = config && config.firebase && config.firebase.apiKey && !config.forceLocal;
  const s = useFirebase ? new FirebaseBackend(config) : new LocalBackend();
  await s.init();
  return s;
}
