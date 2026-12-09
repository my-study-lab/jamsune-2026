// 인쇄·PDF 저장 화면 (A4). 메뉴·탭·버튼은 인쇄에서 빠짐
import { S, settings } from '../state.js';
import { ready } from '../app.js';
import { esc, today, dateRange, fmtDate } from '../util.js';
import { hasRecord } from '../model.js';
import { portfolioHtml, todayTable, weeklyTable } from '../render.js';
import { photosForDay } from '../data.js';

export function mount(root, params) {
  const from = params.from || today(), to = params.to || from;
  let opt = { analysis: from === to, photos: true, priv: false };
  async function draw() {
    if (!ready()) { root.innerHTML = '<div class="loading">불러오는 중…</div>'; return; }
    const dates = dateRange(from, to).filter(d => hasRecord(S.months, d) || from === to);
    root.innerHTML = `<div class="card noprint">
      <div class="row gap wrap"><b>${from === to ? fmtDate(from) : `${from} ~ ${to}`} 인쇄 (${dates.length}일)</b></div>
      <div class="row gap wrap mt"><label class="chk"><input type="checkbox" id="o-a"${opt.analysis ? ' checked' : ''}>결과분석 표 포함</label><label class="chk"><input type="checkbox" id="o-p"${opt.photos ? ' checked' : ''}>사진 포함</label><label class="chk"><input type="checkbox" id="o-v"${opt.priv ? ' checked' : ''}>비공개 메모 포함</label></div>
      <div class="row gap mt"><button class="btn primary" id="pr-go">인쇄 / PDF 저장</button><button class="btn" id="pr-back">돌아가기</button></div>
      <div class="note">PDF로 저장하려면 인쇄 창에서 프린터를 'PDF로 저장'으로 고르세요. (아이폰: 공유 › 프린트 › 두 손가락으로 미리보기 확대 › 공유로 PDF 저장)</div></div>
      <div class="printarea"><div class="print-title">${esc(S.family.kids[S.kidId]?.name)}의 포트폴리오 · 엄마와 계속되는 잠수네</div>
      ${dates.map(d => `<div class="print-day">${portfolioHtml(d, { showPrivate: opt.priv })}${opt.analysis ? `<div class="ch">Today 결과분석</div>${todayTable(d)}<div class="ch">Weekly 결과분석</div>${weeklyTable(d, settings().avgMode || 'recorded')}` : ''}</div>`).join('') || '<div class="empty">기록이 없어요.</div>'}</div>`;
    root.querySelector('#o-a').onchange = e => { opt.analysis = e.target.checked; draw(); };
    root.querySelector('#o-p').onchange = e => { opt.photos = e.target.checked; draw(); };
    root.querySelector('#o-v').onchange = e => { opt.priv = e.target.checked; draw(); };
    root.querySelector('#pr-go').onclick = () => window.print();
    root.querySelector('#pr-back').onclick = () => history.back();
    if (opt.photos) {
      for (const d of dates) {
        const els = root.querySelectorAll(`.pf[data-date="${d}"] [data-photo]`); if (!els.length) continue;
        const map = await photosForDay(d).catch(() => ({}));
        els.forEach(p => { if (map[p.dataset.photo] && p.tagName !== 'IMG') p.outerHTML = `<img class="ph" src="${map[p.dataset.photo]}" alt="">`; });
      }
    } else root.querySelectorAll('.photos').forEach(p => p.remove());
  }
  draw();
  return {};
}
