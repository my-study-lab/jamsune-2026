// 카메라로 ISBN 바코드 읽기. 안드로이드 크롬은 내장 기능, 아이폰 등은 ZXing 라이브러리 사용.
import { isIsbn, cleanIsbn } from './books.js';

export async function scanIsbn(videoEl, onStatus) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('이 브라우저에서는 카메라를 쓸 수 없어요.');
  let stopped = false, stream = null, zxControls = null;
  const stop = () => {
    stopped = true;
    try { zxControls?.stop(); } catch { }
    if (stream) stream.getTracks().forEach(t => t.stop());
    videoEl.srcObject = null;
  };
  const result = new Promise(async (resolve, reject) => {
    try {
      if ('BarcodeDetector' in window && (await window.BarcodeDetector.getSupportedFormats?.() || []).includes('ean_13')) {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
        videoEl.srcObject = stream; videoEl.setAttribute('playsinline', ''); await videoEl.play();
        const det = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a'] });
        onStatus?.('바코드를 화면 가운데에 맞춰 주세요');
        const tick = async () => {
          if (stopped) return;
          try {
            const codes = await det.detect(videoEl);
            const hit = codes.map(c => cleanIsbn(c.rawValue)).find(v => isIsbn(v) && /^97[89]/.test(v));
            if (hit) { stop(); resolve(hit); return; }
          } catch { }
          setTimeout(tick, 200);
        };
        tick();
      } else {
        onStatus?.('카메라 준비 중…');
        const { BrowserMultiFormatReader, BarcodeFormat, DecodeHintType } = await import('../vendor/zxing.js');
        const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A]]]);
        const reader = new BrowserMultiFormatReader(hints);
        videoEl.setAttribute('playsinline', '');
        zxControls = await reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } } }, videoEl, (res) => {
          if (stopped || !res) return;
          const v = cleanIsbn(res.getText());
          if (isIsbn(v) && /^97[89]/.test(v)) { stop(); resolve(v); }
        });
        onStatus?.('바코드를 화면 가운데에 맞춰 주세요');
      }
    } catch (e) {
      stop();
      reject(new Error(e?.name === 'NotAllowedError' ? '카메라 사용이 허용되지 않았어요. 설정에서 카메라 권한을 켜거나 ISBN을 직접 입력해 주세요.' : '카메라를 열 수 없어요. ISBN을 직접 입력해 주세요.'));
    }
  });
  return { result, stop };
}
