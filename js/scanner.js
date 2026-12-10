// 카메라로 ISBN 바코드 읽기.
// - 화면 가운데 가로로 긴 사각형(바코드 모양) 안쪽만 잘라서 크게 읽어요 → 작은 바코드도 잘 읽힘
// - 고해상도 + 자동 초점(지원 기기) + 손전등 버튼(지원 기기)
// - 안드로이드 크롬은 내장 BarcodeDetector, 아이폰 등은 ZXing 라이브러리
import { isIsbn, cleanIsbn } from './books.js';

// 안내 사각형 크기(영상 대비 비율). CSS .scanframe 과 같게 유지
export const FRAME = { w: 0.8, h: 0.42 };

export async function scanIsbn(videoEl, onStatus, { onTorch } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('이 브라우저에서는 카메라를 쓸 수 없어요.');
  let stopped = false, stream = null, timer = null;
  const stop = () => {
    stopped = true; clearTimeout(timer);
    if (stream) stream.getTracks().forEach(t => t.stop());
    videoEl.srcObject = null;
  };
  const result = new Promise(async (resolve, reject) => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false,
      });
      if (stopped) return stop();
      const track = stream.getVideoTracks()[0];
      const caps = track.getCapabilities?.() || {};
      // 계속 초점 맞추기(지원하는 기기만)
      if ((caps.focusMode || []).includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => { });
      // 손전등(지원하는 기기만)
      if (caps.torch && onTorch) {
        let on = false;
        onTorch(async () => { on = !on; try { await track.applyConstraints({ advanced: [{ torch: on }] }); } catch { on = !on; } return on; });
      }
      videoEl.srcObject = stream; videoEl.setAttribute('playsinline', ''); videoEl.muted = true;
      await videoEl.play();

      // 읽는 도구 준비
      let detect;
      if ('BarcodeDetector' in window && (await window.BarcodeDetector.getSupportedFormats?.() || []).includes('ean_13')) {
        const det = new window.BarcodeDetector({ formats: ['ean_13'] });
        detect = async c => (await det.detect(c)).map(x => x.rawValue);
      } else {
        onStatus?.('카메라 준비 중…');
        const { BrowserMultiFormatReader, BarcodeFormat, DecodeHintType } = await import('../vendor/zxing.js');
        const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13]], [DecodeHintType.TRY_HARDER, true]]);
        const reader = new BrowserMultiFormatReader(hints);
        detect = async c => { try { return [reader.decodeFromCanvas(c).getText()]; } catch { return []; } };
      }
      if (stopped) return;
      onStatus?.('바코드를 빨간 선에 맞춰 가로로 비춰 주세요');

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      let n = 0;
      const tick = async () => {
        if (stopped) return;
        const vw = videoEl.videoWidth, vh = videoEl.videoHeight;
        if (vw && vh) {
          try {
            // 화면에 보이는 부분(object-fit: cover)을 기준으로 안내 사각형 영역만 잘라 읽기
            const bw = videoEl.clientWidth || vw, bh = videoEl.clientHeight || vh;
            const scale = Math.max(bw / vw, bh / vh);
            const visW = bw / scale, visH = bh / scale;
            const full = n++ % 4 === 3; // 가끔은 전체 화면도 읽기
            const cw = full ? vw : visW * FRAME.w, ch = full ? vh : visH * FRAME.h;
            const sx = (vw - cw) / 2, sy = (vh - ch) / 2;
            const k = Math.min(1, 1600 / cw);
            canvas.width = Math.round(cw * k); canvas.height = Math.round(ch * k);
            ctx.drawImage(videoEl, sx, sy, cw, ch, 0, 0, canvas.width, canvas.height);
            const hit = (await detect(canvas)).map(cleanIsbn).find(v => isIsbn(v) && /^97[89]/.test(v));
            if (hit) { stop(); resolve(hit); return; }
          } catch { }
        }
        if (n === 60) onStatus?.('잘 안 되면: 책을 10~15cm 떨어뜨리고, 밝은 곳에서, 바코드가 흔들리지 않게 잡아 주세요');
        timer = setTimeout(tick, 120);
      };
      tick();
    } catch (e) {
      stop();
      reject(new Error(e?.name === 'NotAllowedError' ? '카메라 사용이 허용되지 않았어요. 설정에서 카메라 권한을 켜거나 ISBN을 직접 입력해 주세요.' : '카메라를 열 수 없어요. ISBN을 직접 입력해 주세요.'));
    }
  });
  return { result, stop };
}
