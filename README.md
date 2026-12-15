# 양희본 · Heebon Yang

양희본의 홈페이지입니다. https://heebonyang.com (예전 주소 heebonyang.web.app · heebonyang.firebaseapp.com 으로 들어오면 같은 경로로 heebonyang.com 에 넘어감)

탭 없이 한 페이지(0집 → 발매곡 → 라운지(공지 / 방명록) → 문의)로 보여 주고, 관리자 페이지(`/admin`)가 있습니다. 0집 CD 구매는 0집 페이지(https://heebonmd.web.app)에서 하고, 예전 주소 `/shop`도 그리로 연결됩니다.

## 실행

```bash
npm ci
npm run dev     # 개발 서버 (http://localhost:3000)
npm run lint    # 코드 검사
npm run build   # out/ 폴더에 정적 사이트 생성 (검사도 함께 실행)
```

로컬 개발 서버에서는 Firebase에 연결되지 않아 데이터베이스 대신 코드에 적힌 기본 내용이 보여요.

## 배포

`main`에 푸시하면 GitHub Actions(`.github/workflows/deploy.yml`)가 사이트를 빌드해 Firebase Hosting(프로젝트 `heebonyang`)에 올리고, `firestore.rules`도 함께 반영합니다.
필요한 비밀값: 저장소 Settings › Secrets › `FIREBASE_SERVICE_ACCOUNT` (서비스 계정 키 JSON).

## 내용 고치는 곳

대부분은 사이트의 **`/admin`** 에서 관리자 구글 계정으로 로그인해 고칩니다.

| 관리자 페이지 메뉴 | 바뀌는 곳 |
| --- | --- |
| 머리글 | 맨 위 한 줄 소개, 라운지 구역 한 줄 소개 |
| 링크 | 음악 탭 머리글 옆 로고 링크 (멜론 등, PNG 로고 업로드) |
| 0집 CD | 남은 수량 / 전체 수량 (사이트에는 보이지 않음) |
| 0집 페이지 | 0집 판매 페이지(heebonmd.web.app)의 모든 문구 · 자켓 · 계좌 (Firestore `settings/albumPage`) |
| 공연 예매 | 0집 페이지 예매서로 들어온 좌석 예매 (입금 확인 · 취소하면 좌석이 다시 풀림 · CSV) |
| 음원 | 발매 음원 (표지, 미리듣기 음원은 파일을 끌어다 놓아 올림) |
| 팀 프로젝트 | 팀 이름과 순서 |
| 공지 | 라운지 공지 (고정 가능) |
| 방명록 | 방명록 글 삭제 |

코드에서 고치는 것:

| 파일 | 내용 |
| --- | --- |
| `app/music.ts` 맨 위 `MUSIC_PROFILE` | 공연 · 협업 문의 이메일 |
| `app/shop.ts` `ALBUM0` | 0집 가격, 0집 페이지 주소 |
| `app/SocialLinks.tsx` `SOCIAL` | 상단 유튜브 · 인스타그램 주소 |
| `public/audio`, `public/images` | 음원 파일, 앨범 표지 |

## 0집 새 주문 · 공연 새 예매 메일 알림

`tools/order-alert/`의 Google Apps Script가 5분마다 새 CD 주문과 새 공연 예매를 확인해 Gmail로 알려 줘요 (무료 요금제 그대로).
홈페이지와 0집 페이지 주문 모두 해당하고, 주문·예매는 스크립트를 만든 구글 계정(Firebase 프로젝트 주인)의 권한으로 읽어요.
이미 설치했다면 `Code.gs` 내용만 새로 바꿔 붙여넣고 저장하면 공연 예매 알림도 함께 와요 (다시 `setup` 할 필요 없음).

1. https://script.google.com 에서 새 프로젝트 → `Code.gs` 내용 붙여넣기
2. 프로젝트 설정(톱니바퀴) › "편집기에서 appsscript.json 매니페스트 파일 표시" 체크 → `appsscript.json` 내용 붙여넣기
3. 편집기에서 함수 `setup` 실행 → 권한 허용

## 파일 구성

| 파일 | 역할 |
| --- | --- |
| `app/ProfileTabs.tsx` | 첫 화면: 상단 바(이름 · SNS)와 한 페이지 구성 (음악 → 라운지 → 문의) |
| `app/MusicPanel.tsx` | 음악 탭: 머리글 · 로고 링크, 0집 배너, 대표곡 플레이어, 발매곡(솔로 / 팀), 문의 |
| `app/AlbumBanner.tsx`, `app/LimitedStock.tsx` | 0집 판매 배너 (남은 수량은 화면에 보이지 않고 품절·주문 가능 수량에만 씀) |
| `app/Lounge.tsx`, `app/Guestbook.tsx` | 라운지: 공지와 방명록 (비밀번호로 직접 삭제, 이름 무지개색) |
| `app/admin/AdminApp.tsx` | 관리자 페이지 (`/admin`, 구글 로그인) |
| `app/home/day100.ts` | Day 100 앱(프로젝트 `nonalcohol-f1fe7`)이 홈페이지용으로 남기는 공개 요약(`public/day100`, 쉼표 날짜만)을 읽어, 쉬는 날이면 LIVE 카운트다운이 오늘 방송을 건너뜀 (금주 기록은 보여 주지 않음) |
| `app/firebase.ts` | Firebase 연결 (`/__/firebase/init.json`에서 설정을 읽음) |
| `app/siteSettings.ts` | 머리글 · 링크 · 0집 수량 설정 (`settings/site`) |
| `app/musicData.ts`, `app/notices.ts` | 음원 · 팀 · 공지 불러오기 (데이터베이스가 비면 코드의 기본값) |
| `app/music.ts`, `app/shop.ts` | 기본 음원 · 팀 데이터, 0집 판매 정보 |
| `app/audioStore.ts` | 관리자 페이지에서 올린 음원: 무료 요금제라 900KB 조각으로 나눠 데이터베이스(`audioFiles`)에 저장, 15MB 이하 |
| `firestore.rules` | 데이터베이스 보안 규칙: 누구나 읽기, 쓰기는 관리자만 (방명록은 비밀번호 확인) |
| `firebase.json` | 호스팅 설정 (캐시: 페이지는 항상 새로, `/_next/static`은 오래) |

## 개발 기록

1. **10/23 첫 버전** — 음악 / 치과 탭으로 나뉜 개인 홈페이지, Firebase Hosting 자동 배포.
   음악 탭을 발매 음원 중심으로, 디스코그래피를 솔로 / 팀 프로젝트로 나눔.
   관리자 페이지와 방명록 → 라운지(공지 / 방명록)로 확장.
2. **10/24 음원 · SNS** — 싱글 'Day 3', '내 남은 초록을 모두 그대에게' 미리듣기 추가.
   상단에 유튜브 · 인스타그램 아이콘, 공연 · 협업 문의는 이메일 하나로.
3. **10/27 데이터베이스 · 0집** — 방명록 비밀번호 작성 / 삭제, 공지 '세로 라이브 100일' 고정.
   데이터베이스가 비면 기본 내용을 보여 주고 관리자 페이지에서 가져오기.
   항상 최신 화면을 받도록 캐시 설정.
   0집 CD 한정판 500장 배너와 구매 페이지(`/shop`), 팀 이름만으로 저장, 팀 순서 조정.
4. **10/28 방명록 디자인** — 카드형 글, 작성 칸을 아래로, 아이콘 대신 이름 색.
5. **10/29 머리글 통일** — 이름 앞에 탭 색으로 직업 표시, 음악 · 치과 · 라운지 머리글 크기와 탭 폭 통일.
   머리글을 관리자 페이지에서 수정, 방명록 이름 무지개 7색.
6. **10/30 링크 · 수량 관리** — 멜론 로고 링크, 관리자 페이지 '링크'에서 로고 링크 관리, About 삭제.
   관리자 페이지 '0집 CD'에서 남은 수량 조절.
   휴대폰에서 글자를 키워도 상단 탭이 잘리지 않게 수정.
7. **10/31 코드 정리** — 코드 검사(ESLint) 설정 추가와 경고 정리, README 정리.
