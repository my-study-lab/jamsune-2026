// 앱 전체가 함께 쓰는 상태
export const S = {
  store: null, config: null,
  user: null, fid: null, family: null,
  kidId: null, kid: null, months: {}, books: {},
  ready: { kid: false, months: false, books: false },
};

const listeners = new Set();
export function onChange(cb) { listeners.add(cb); return () => listeners.delete(cb); }
let scheduled = false;
export function changed(what) {
  if (scheduled) return; scheduled = true;
  requestAnimationFrame(() => { scheduled = false; listeners.forEach(cb => cb(what)); });
}

export const P = {
  fam: () => `families/${S.fid}`,
  kid: (k = S.kidId) => `families/${S.fid}/kids/${k}`,
  month: (ym, k = S.kidId) => `families/${S.fid}/kids/${k}/months/${ym}`,
  months: (k = S.kidId) => `families/${S.fid}/kids/${k}/months`,
  photos: (k = S.kidId) => `families/${S.fid}/kids/${k}/photos`,
  photo: (id, k = S.kidId) => `families/${S.fid}/kids/${k}/photos/${id}`,
  books: () => `families/${S.fid}/books`,
  shard: id => `families/${S.fid}/books/s${shardOf(id)}`,
  invite: email => `invites/${email.toLowerCase()}`,
};
export function shardOf(id) { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 8; }

export function myAccess() {
  if (!S.family || !S.user) return null;
  if (S.user.local || S.family.ownerUid === S.user.uid) return { role: 'parent' };
  return S.family.access?.[S.user.email] || null;
}
export function isParent() { return myAccess()?.role === 'parent'; }
export function canViewKid(k) { const a = myAccess(); return !!a && (a.role === 'parent' || a.kid === k || a.canView); }
export function canEditKid(k) { const a = myAccess(); return !!a && (a.role === 'parent' || a.kid === k || a.canEdit); }
export function kidsList() {
  return Object.entries(S.family?.kids || {}).filter(([, v]) => !v.hidden).sort((a, b) => (a[1].order ?? 0) - (b[1].order ?? 0)).map(([id, v]) => ({ id, ...v }));
}
export function settings() { return S.family?.settings || {}; }
