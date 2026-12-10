// 카메라로 ISBN 바코드 읽기.
// - 화면 가운데 가로로 긴 사각형(바코드 모양) 안쪽만 잘라서 크게 읽어요 → 작은 바코드도 잘 읽힘
// - 고해상도 + 자동 초점(지원 기기) + 손전등 버튼(지원 기기)
// - 안드로이드 크롬은 내장 BarcodeDetector, 아이폰 등은 ZXing 라이브러리
import { isIsbn, cleanIsbn } from './books.js';

// 안내 사각형 크기(영상 대비 비율). CSS .scanframe 과 같게 유지
export const FRAME = { w: 0.8, h: 0.42 };

// 기기마다 받아 주는 카메라 설정이 달라서, 좋은 설정부터 차례로 시도해요
const CAMERA_TRIES = [
  { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
  { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
  { facingMode: { ideal: 'environment' } },
  true,
];
let lastError = null;
async function openCamera() {
  lastError = null;
  for (const video of CAMERA_TRIES) {
    try { return await navigator.mediaDevices.getUserMedia({ video, audio: false }); }
    catch (e) {
      lastError = e;
      if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') throw e; // 권한 거부는 다시 시도해도 같음
    }
  }
  throw lastError || new Error('camera');
}

export async function scanIsbn(videoEl, onStatus, { onTorch, onZoom } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('이 브라우저에서는 카메라를 쓸 수 없어요.');
  let stopped = false, stream = null, timer = null;
  const stop = () => {
    stopped = true; clearTimeout(timer);
    if (stream) stream.getTracks().forEach(t => t.stop());
    videoEl.srcObject = null;
  };
  const result = new Promise(async (resolve, reject) => {
    try {
      stream = await openCamera();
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
      // 카메라 확대(지원 기기): 작은 바코드는 가까이 대면 초점이 안 맞아서, 조금 떨어져서 확대해 찍는 게 잘 읽혀요
      let digital = 1; // 확대를 지원하지 않는 기기는 화면 가운데를 잘라 키워서 읽어요
      if (onZoom) {
        const z = caps.zoom;
        const steps = z?.max > 1 ? [1, 2, 3].filter(v => v >= (z.min || 1) && v <= z.max) : [1, 2, 3];
        let i = 0;
        onZoom(async () => {
          i = (i + 1) % steps.length; const v = steps[i];
          if (z?.max > 1) { try { await track.applyConstraints({ advanced: [{ zoom: v }] }); } catch { } videoEl.style.transform = ''; }
          else { digital = v; videoEl.style.transform = `scale(${v})`; }
          return v;
        });
      }
      videoEl.srcObject = stream; videoEl.setAttribute('playsinline', ''); videoEl.muted = true;
      try { await videoEl.play(); } catch (e) { if (e?.name !== 'AbortError') throw e; }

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
            // 차례로: 안내 사각형 → 가운데 작은 부분 2배 확대(작은 바코드용) → 전체 화면
            const pass = n++ % 3;
            const fw = FRAME.w / digital, fh = FRAME.h / digital;
            const cw = pass === 2 ? vw : visW * (pass === 1 ? fw * 0.55 : fw), ch = pass === 2 ? vh : visH * (pass === 1 ? fh * 0.6 : fh);
            const sx = (vw - cw) / 2, sy = (vh - ch) / 2;
            const k = pass === 1 ? Math.min(2.5, 1400 / cw) : Math.min(1, 1600 / cw);
            canvas.width = Math.round(cw * k); canvas.height = Math.round(ch * k);
            ctx.drawImage(videoEl, sx, sy, cw, ch, 0, 0, canvas.width, canvas.height);
            const hit = (await detect(canvas)).map(cleanIsbn).find(v => isIsbn(v) && /^97[89]/.test(v));
            if (hit) { stop(); resolve(hit); return; }
          } catch { }
        }
        if (n === 60) onStatus?.('작은 바코드는 너무 가까이 대지 말고 15cm쯤 떨어져서 🔍 확대를 눌러 보세요');
        timer = setTimeout(tick, 90);
      };
      tick();
    } catch (e) {
      stop();
      const name = e?.name || '';
      const msg = name === 'NotAllowedError' || name === 'SecurityError' ? '카메라 사용이 허용되지 않았어요. 브라우저 주소창 옆 자물쇠 › 권한에서 카메라를 허용하거나 ISBN을 직접 입력해 주세요.'
        : name === 'NotReadableError' || name === 'AbortError' ? '다른 앱이나 탭이 카메라를 쓰고 있어요. 카메라 앱·다른 탭을 닫고 다시 눌러 주세요.'
        : name === 'NotFoundError' || name === 'OverconstrainedError' ? '쓸 수 있는 카메라를 찾지 못했어요. ISBN을 직접 입력해 주세요.'
        : '카메라를 열 수 없어요. ISBN을 직접 입력해 주세요.';
      reject(new Error(msg + (name ? ` (${name})` : '')));
    }
  });
  return { result, stop };
}
