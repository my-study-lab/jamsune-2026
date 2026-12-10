// ★ Firebase 설정을 여기에 붙여넣으세요 (안내서 3단계).
// 이 값들은 비밀번호가 아니라 '주소' 같은 정보라서 공개 저장소에 있어도 괜찮아요.
// 데이터 보호는 Firestore 보안 규칙(firestore.rules)이 담당해요.
// apiKey가 비어 있으면 앱은 '체험 모드'(이 기기에만 저장)로 실행돼요.
export const CONFIG = {
  firebase: {
    apiKey: "AIzaSyBh4ix90WT66fXz95dKO3Rma7U79UVxLyU",
    authDomain: "jamsune-goes-on.firebaseapp.com",
    projectId: "jamsune-goes-on",
    storageBucket: "jamsune-goes-on.firebasestorage.app",
    messagingSenderId: "620491506216",
    appId: "1:620491506216:web:29ddee4114a40e3e2aab1d",
  },
  // (선택) 쪽수 자동 입력 중계 서버 주소. 앱 설정 화면에서 넣어도 돼요(그쪽이 우선).
  bookServer: "",
};
