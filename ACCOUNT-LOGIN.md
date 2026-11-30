# 아이디·비밀번호 로그인

사용자는 이메일 없이 아이디(1~32자)와 비밀번호(4~128자)를 설정한다. 아이디는 NFC 정규화 및 앞뒤 공백 제거, 대소문자는 구분한다. 비밀번호는 공백을 포함해 그대로 사용한다. 아이디만 중복된 계정은 허용하고 전체 조합의 중복은 Firebase에서 원자적으로 거부한다. 비밀번호 찾기·변경·복구는 제공하지 않는다.

Firebase Email/Password는 고유 이메일 및 6자 이상을 요구하므로 앱 입력을 그대로 전달하지 않는다. `public/credentials.js`의 PBKDF2-SHA256(600,000회, 버전·아이디를 salt에 포함) 결과 64바이트를 분리해 내부용 `.invalid` 주소와 Firebase 인증 비밀값으로 사용한다. 원문 비밀번호/아이디 조합을 Firestore나 localStorage에 별도로 저장하지 않는다. Firebase는 전달받은 인증 비밀값을 자체 비밀번호 저장 방식으로 관리한다. 짧은 비밀번호의 추측 가능성 자체가 사라지는 것은 아니다.

이 파생 알고리즘·문자 정규화·반복 횟수·주소 도메인은 계정 식별의 일부이므로 기존 계정 이전 설계 없이 변경하지 않는다. 이메일 발송/인증 및 비밀번호 재설정은 호출하지 않는다. 사용자에게 내부 주소를 노출하지 않는다.

익명 사용자가 가입하면 Firebase 계정을 연결해 기존 편지의 작성자 UID를 보존한다. 이미 존재하는 다른 계정으로 로그인하는 경우에는 이전 익명 UID가 그 계정에 합쳐지지 않는다. 기존 Google 계정은 로그인 화면의 '기존 Google 트리 연결하기'에서 본인 확인 후 비밀번호 계정을 연결해 동일한 트리를 유지한다.

Firebase Email/Password 및 Anonymous를 활성화하고 `firestore.rules`의 password 제공자 소유권 규칙을 배포해야 한다. Google은 기존 트리 이전용으로 유지한다. 프런트엔드는 Vercel에 별도로 재배포한다.

검증: `node --test credentials.test.mjs create-tree.test.mjs delete-tree.test.mjs share.test.mjs`

통합 검증: `firebase emulators:exec --only auth,firestore --project demo-sobok --config firebase.test.json "node --test account-auth.test.mjs privacy-rules.test.mjs"`
