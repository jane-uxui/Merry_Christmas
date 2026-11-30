# 편지 비공개 적용

- `trees/{id}/letters/{letterId}`: 작성자 이름과 편지 내용. Google로 로그인한 트리 주인 또는 해당 편지를 작성한 Firebase UID만 개별 조회 가능. 목록 조회는 주인만 가능.
- `trees/{id}/ornaments/{letterId}`: 장식 종류·위치·작성자 UID·시간만 공개. 작성자 이름과 본문은 저장하지 않음.
- 새 편지는 두 문서를 한 배치로 저장. 이동은 공개 장식 위치만 갱신. 삭제 시 두 문서를 함께 삭제.
- 기존 편지는 삭제하지 않음. 배포 후 각 트리 주인이 자신의 트리에 접속하면 공개 장식 정보를 자동으로 복사. 완료된 트리는 `ornamentsReady: true`로 표시. 이전 장식의 방문자 노출은 이 전환이 끝나야 복구됨.
- 익명 작성자는 같은 브라우저의 Firebase 인증 정보로 식별. 로그아웃, 브라우저 데이터 삭제, 다른 기기에서는 동일 작성자로 식별할 수 없음.

## 배포

프런트엔드 변경과 Firebase 규칙을 함께 배포해야 함. 둘 중 하나만 배포한 상태에서는 편지 조회/작성이 실패할 수 있음. 규칙 배포 전까지는 기존 공개 읽기 권한이 남아 있으므로 화면 변경만으로 비공개 적용이 완료되지 않음.

1. 이 폴더의 변경을 GitHub에 push하고 Vercel 배포를 준비.
2. Firebase 인증이 만료됐다면 `firebase login --reauth` 실행.
3. `firebase deploy --only firestore:rules --project x-mas-tree-4557e` 실행하고 Vercel 배포도 완료.
4. 트리 주인으로 한 번 접속해서 기존 장식 전환. 다른 브라우저에서 장식은 보이지만 편지 내용이 열리지 않는지 확인.

## 검증

`node --test create-tree.test.mjs delete-tree.test.mjs share.test.mjs`

`firebase emulators:exec --only firestore --project demo-sobok --config firebase.test.json "node --test privacy-rules.test.mjs"`

문서 단위 읽기 제한 때문에 공개/비공개 데이터를 분리함: https://firebase.google.com/docs/firestore/security/rules-fields
