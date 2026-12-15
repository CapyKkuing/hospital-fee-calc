# 작업 기록

이 파일은 `TASKS.md`에서 빠진 이전 작업 기록을 보관한다.

## AdSense 심사 준비: 광고 제거·404·이용약관·면책 고지 (2026-11-22)

- 홈의 "AdSense 승인 전 운영 안내" 블록, 계산기 주변 광고 칸, 결과 확인 광고 dialog, 안내 페이지 12개의 Kakao AdFit·쿠팡 파트너스 광고 칸과 스크립트를 제거했다. `ads.txt`는 그대로다.
- 광고 레일 열이 없어져 `.app-main` 그리드를 단일 열로 바꿨다. 홈·서비스 소개·개인정보 처리 안내 문구는 "현재 광고 미게재"로 고쳤다.
- 광고 복구 방법: 광고 제거 커밋(제목 `AdSense 심사 준비: Kakao AdFit·쿠팡 파트너스 광고와 운영자용 광고 안내 제거`)을 `git revert` 하면 마크업·스크립트·CSS·테스트가 함께 돌아온다. 로더 `frontend/assets/js/adfit-ads.js`, `coupang-ads.js`와 광고용 CSS는 지우지 않고 미연결 상태로 보관했다. 복구할 때는 `privacy.html`의 광고 안내 문구와 홈·서비스 소개의 "광고를 게재하지 않습니다" 문구도 함께 고쳐야 한다.
- soft 404 원인: `_redirects`·`_routes.json`·catch-all function은 없었고, 출력 폴더에 `404.html`이 없으면 Cloudflare Pages가 SPA로 간주해 없는 주소에 홈을 200으로 돌려준다. `frontend/404.html`(noindex, 절대 경로 자산)을 추가했다.
- `/terms`, `/disclaimer`를 추가하고 공개 페이지 17개 하단, `sitemap.xml`, `llms.txt`에 연결했다. 면책 고지의 기준일(급여 수가 2026-05-01, 비급여 수집 2026-05-23)은 데이터 파일과 일치하는지 테스트가 확인하므로 데이터를 갱신하면 `disclaimer.html`도 함께 고친다.
- 이용약관·면책 고지는 법률 검토를 받지 않은 초안이다. 운영 주체·연락처는 저장소에 없어 적지 않았다.

## 무결과 검색어 공식 급여 수가 연결 (2026-10-16)

- 무결과 검색어 8개 중 공식 급여 코드가 확인된 것만 운영 검색에 연결했다 (간섬유화·섬유화 → FEE_D1980, 주사치료 → FEE_KK010·KK020·KK090).
- 보류: 복부섬유·섬유(비급여), 자가골수(비급여), 혈답(오타 판단 불가), 안면마비(질환명).
- 운영 D1 반영(백업 후), PR #17로 `main` 병합. 화면 검색 확인은 통계 동의가 필요해 검증 못함.
- 백업·되돌리기: `C:\Users\giro0\Desktop\AI-Workspace-PC\Claude\backup\2026-10-16-medicost-search-candidates\README.md`.

## 무결과 검색어 공식 수가 매핑·운영 반영 (2026-09-12)

- 11개 검색어 중 가격 근거가 있는 8개 검색군을 HIRA 코드에 가산형 별칭으로 연결했다.
- 체온열검사 3개(EZ776)는 가격 근거 부족으로 보류했다.
- 운영 D1 미결과 목록은 11개에서 보류 3개로 줄었다.

## 관리자 통계 페이지 회귀 복구·영구 반영

- 목표: PC 계산기 폭 수정은 유지하면서 구형으로 돌아간 관리자 통계 화면을 최신 4탭 운영 화면으로 복구하고, 이후 Git 자동 배포에서도 다시 덮이지 않도록 원격 `main`에 영구 반영한다.
- 회귀 원인: 관리자 통계 최신판은 Production 직접 배포만 됐고 원격 Git에 저장되지 않아, 후속 PC 레이아웃 Git 배포가 구형 파일로 덮었다.
- 복구 기준: 이전 Production에서 자동 테스트·Pages 빌드·실제 Chrome·자산 해시까지 확인한 격리 릴리스 복사본이다.
- PC 계산기 `.calculator-workspace` 레이아웃과 관리자 `검색 운영` 4탭을 함께 보존한다.
- 운영 D1의 `visitor_daily_stats`는 이미 적용된 상태이며, 이번 복구에서 데이터 삭제·초기화·추가 migration은 하지 않는다.

## 2026-09-02 PC 계산기 폭 회귀 수정

- 숨긴 광고 열이 입력 카드를 11.5rem 폭으로 밀어 넣던 원인을 수정했다.
- 입력·결과를 `.calculator-workspace`로 묶고, 좌우 광고 레일과 분리했다.
- 1440px와 1280px 운영 화면에서 계산기 폭과 가로 넘침을 확인했다.
- PR #13을 `main`에 병합하고 Cloudflare Pages Production에 배포했다.

## 검색 운영 관리자·익명 통계 운영 배포

- 미결과·추가 완료·전체 검색어·방문자 통계 4개 탭으로 관리자 화면을 단순화했다.
- 실제 검색어 통계와 동의한 익명 방문 통계를 분리하고 30일 보유 계약을 적용했다.
- 자동 테스트, Pages Functions 빌드, 운영 D1, 실제 Chrome과 배포 자산 해시를 확인했다.
- 당시 Production 직접 배포만 완료하고 원격 Git `main`에는 저장하지 않아 후속 배포 시 회귀 위험이 남았다.

## main 대상 PR 생성 및 GitHub 동기화

- commit(커밋): `5310e06 feat: add calculation logs and result gate`
- push(푸시): `origin/feature-search-log`
- PR(변경 요청): GitHub에서 생성 후 `main`에 merge(병합)
- 로컬 `main`은 GitHub 최신 `origin/main` 기준으로 덮어쓰기 완료

## TASKS 최근 3개 작업 유지 규칙 적용

- 기존에는 최근 3개 작업만 `TASKS.md`에 남기도록 변경했다.
- 이번 작업에서 다시 변경: `TASKS.md`에는 마지막 작업 하나만 남기고, 이전 기록은 이 파일에 보관한다.

## 로컬 관리자 토큰 임시 파일 삭제 확인

- `.dev.vars` 파일은 프로젝트 폴더에 존재하지 않았다.
- 관리자 토큰값이 들어간 로컬 환경 파일도 발견되지 않았다.
- `.gitignore`에 `.dev.vars`, `.env`, `.env.*` 제외 설정을 유지했다.
## 병원 종별가산 항목 자동 산정 표시

- 목표: 상급종합병원가산 등 병원 등급별 가산이 자동 계산되도록 정리하고, 결과 상세 내역에 가산 항목을 별도로 표시.
- 확인: `DB.HOSPITAL_CLASS`에 의원 15%, 병원 20%, 종합병원 25%, 상급종합병원 30% 가산율 존재.
- 변경: 급여 항목의 가산 전/후 차이를 계산 상세와 결과 요약에서 확인 가능하게 처리.
- 검증: `node --check frontend\assets\js\script.js`, `node tests\test_runner.js`, `git diff --check` 통과 기록.

## 구글 애드센스 소유권 확인 코드 삽입

- 목표: AdSense(애드센스) 사이트 검토를 위해 배포되는 HTML 페이지의 `<head>`에 애드센스 코드 snippet(스니펫)을 삽입하고 `ads.txt`를 실제 publisher id(게시자 ID)로 갱신.
- 범위: 공개 HTML 페이지에 애드센스 스크립트 삽입, `ads.txt` publisher id 갱신, 삽입 검증 및 Git 상태 확인.
- 메모: 애드센스 client id는 `ca-pub-1927730301151401`.

## 관리자 검색 통계 대시보드 시안 및 기능 추가

- 목표: 관리자 페이지에서 방문자 검색 통계를 기간별로 확인하고, 검색 결과가 없어 새로 추가한 항목도 확인할 수 있는 시안용 HTML과 API 기능 추가.
- 완료: 오늘, 24시간, 3일, 7일, 30일, 90일 기간 필터.
- 완료: 시안 2번 기준 관리자 대시보드 HTML.
- 완료: 무결과 후 추가한 항목 저장/조회 기능.
- 검증: `node tests/test_runner.js`, HTML 내장 스크립트 `node --check`, `git diff --check`.
- 검증 못함: 로컬 `tsc` 부재로 TypeScript 타입 체크 미실행.

## 무결과 검색어 실제 DB 반영·주간 자동 점검

- 승인된 의료 항목을 D1 검색 DB와 공개 계산기에 반영했다.
- 최근 7일 무결과 검색어를 매주 월요일 오전 9시(KST)에 후보화하도록 구성했다.
- 완료 후보 키워드와 하지 MRI 부위별 공식 코드·가격 preset을 추가했다.
- 회귀 테스트, 브라우저 확인, 원격 D1 적용과 배포까지 완료했다.

## MEDICost v3.0 메인 페이지 고도화

- 밝고 신뢰감 있는 소개형 메인과 3단계 계산 흐름을 구축했다.
- 계산 데이터 지연 로드, 분석·광고 동의 후 로드, 지원 페이지 복구를 완료했다.
- 기존 계산 공식, 의료 데이터, API, D1 schema를 유지했다.
- 계산·검색 회귀 테스트와 실제 Chrome 핵심 흐름을 확인했다.

## MEDICost 빠른 계산 사용성 개선 설계

- 빠른 결과 우선 흐름과 고급 항목 분리 방향을 확정했다.
- 설계 문서: `docs/superpowers/specs/2026-07-11-medicost-fast-calculation-design.md`.
- 이번 의료수가·마취 계산 작업에서 필요한 부분만 이어서 구현한다.

## 의료수가 검색·마취 자동 산정 운영 반영

- 관리자 문구·키워드 줄바꿈·기본 7일을 확인했다.
- MRI·엑스레이·골절·마취 공식 수가 406개와 검색 별칭 2,216개를 운영 D1에 반영했다.
- 안전하게 연결 가능한 승인대기 4건을 실제 수가 코드로 승인했다.
- 수술 마취 회차·유형·시간·연령·진정 여부 예상 계산을 추가했다.
- 자동 테스트·Chrome 검증·commit·push·Cloudflare Pages 운영 배포를 완료했다.

## Kakao AdFit 설치와 동의 분리

- 개인정보보호법·개인정보위 정책·AdFit 약관을 확인했다.
- 광고 동의 항목을 제거하고 Google Analytics 분석 동의를 분리했다.
- 정적 안내 페이지 7곳에 Kakao AdFit 스크립트를 직접 설치했다.
- 개인정보 처리 안내와 관련 테스트를 갱신했다.
- Node.js와 실제 Chrome 자동 검증을 완료했다.
- 메인 계산기·사용자 입력·계산 결과 화면에는 광고를 배치하지 않았다.

## 2026-10-17 검색 유입용 비용 안내 페이지 5개

- 복부·간 초음파, 도수치료, 무릎 MRI, 수면내시경, 병원 종류별 본인부담률 안내 페이지 5개를 추가했다.
- 자동 테스트·로컬 모바일 화면 확인 완료. commit·PR·배포는 2026-10-17 사용자 승인으로 진행.
- 남은 일: 2~4주 뒤 서치콘솔·네이버 노출 확인 후 나머지 주제 진행.

## 2026-11-03 주간 무결과 검색어 정리 (첫 회)

- pending 21건 전부 제외 판정(약품·KCD·비급여·단어 조각). SQL: `database/search-aliases-2026-11-03.sql`.
- 2026-11-11 운영 D1 조회 기준 상태: approved 27, rejected 22, pending 2(11-08 새 검색어).

## 2026-11-11 주간 무결과 검색어 정리 (11-09 예약분)

- pending 2건. 사용자 답변(2026-11-11)대로 반영: `요소검사` → FEE_D2300 요소질소 + FEE_D5896 요소호흡검사 승인, `방사선촬영` → 부위 미특정으로 제외.
- SQL: `database/search-aliases-2026-11-11.sql`, 테스트 추가(`tests/unmatched_search_aliases.test.js`), 전체 테스트 통과.
- 백업 `C:/Users/giro0/Desktop/AI-Workspace-PC/Claude/backup/2026-11-11-search-analytics-db.sql` → 로컬 사본 미리 실행(재실행 중복 없음) → 운영 적용.
- 적용 후: approved 29, rejected 23, pending 0. `/api/search-aliases`에 요소검사 2건 확인, 운영 수가표에 두 코드 존재 확인. 화면 검색창은 통계 동의가 필요해 직접 검색은 검증 못함.
- commit 안 함(승인 대기).

## 2026-11-16 주간 무결과 검색어 정리 (11-15 수집분)

- pending 2건. `해열제` → 약품 분류명이라 제외(rejected). `두통 수액` → 정맥내점적주사 급여 코드가 용량별 3개(FEE_KK051·KK052·KK053)이고 비급여 영양수액일 수도 있어 질문(C)으로 pending 유지.
- SQL: `database/search-aliases-2026-11-16.sql`(해열제 제외 UPDATE 1건), 테스트 추가(`tests/unmatched_search_aliases.test.js`), 전체 테스트 통과.
- 백업 `C:/Users/giro0/Desktop/AI-Workspace-PC/Claude/backup/2026-11-16-search-analytics-db.sql` → 임시 로컬 사본 미리 실행(2회, 결과 동일) → 운영 적용.
- 적용 후: approved 29, rejected 24, pending 1(두통 수액). `/api/search-aliases`는 적용 전후 동일(새 별칭 없음).
- 11-11 회차 파일은 커밋 a9bef352 로 저장됨. 이번 회차는 commit 안 함(승인 대기).
- 사용자 답변(2026-11-16) '제외' → `두통 수액`도 rejected. 같은 SQL 파일에 추가, 테스트 통과, 백업 `C:/Users/giro0/Desktop/AI-Workspace-PC/Claude/backup/2026-11-16b-search-analytics-db.sql` → 미리 실행 → 운영 적용. 최종: approved 29, rejected 25, pending 0. `/api/search-aliases` 변동 없음.

## 2026-12-07 주간 무결과 검색어 정리 (12-06 수집분)

- pending 8건. 승인(A) 0건.
- 제외 6건(rejected): `항생제`·`항생`(약품 분류명, 11-16 해열제와 같은 기준), `식중독`(진단명), `주시`(오타), `말초정`·`말초정맥용`(단어 조각. 같은 이용자가 말초정맥용 → 말초정맥 → 말초정 순서로 검색).
- 질문 1건(pending 유지): `말초정맥` → 후보 FEE_KK020 정맥내일시주사[1일당], FEE_KK059 정맥내유치침, FEE_KK051~KK053 정맥내점적주사. 하나로 정할 수 없어 사용자 답변 대기.
- 질문 1건(pending 유지): `pcr` → 정적 수가표(2026-05-01 고시)와 운영 `medical_items` 어디에도 PCR(핵산증폭) 검사 항목이 없음. 어떤 PCR 검사인지도 알 수 없어 코드 미정, 사용자 답변 대기.
- SQL: `database/search-aliases-2026-12-07.sql`(제외 UPDATE 1건), 테스트 추가(`tests/unmatched_search_aliases.test.js`), 전체 테스트 통과.
- 백업 `C:/Users/giro0/Desktop/AI-Workspace-PC/Claude/backup/2026-12-07-search-analytics-db.sql` → 임시 로컬 사본 미리 실행(2회, 결과 동일) → 운영 적용(changes 6).
- 적용 후: approved 29, rejected 31, pending 2(말초정맥, pcr). `/api/search-aliases`에 새 별칭 없음(예상대로).
- 참고: `디스크`가 12-06에 무결과 검색으로 1회 기록됨. 별칭은 `/api/search-aliases`에 있음(FEE_HA456). 원인 미확인, 수정 안 함.
- commit 안 함(승인 대기).
- 사용자 답변(2026-12-07) '제외' → `말초정맥`도 rejected. 같은 SQL 파일에 제외 UPDATE 추가(재실행 안전), 테스트 보강, 백업 `C:/Users/giro0/Desktop/AI-Workspace-PC/Claude/backup/2026-12-07b-search-analytics-db.sql` → 임시 로컬 사본 미리 실행(29/32/1) → 운영 적용(changes 1). 최종: approved 29, rejected 32, pending 1(`pcr`, 답 없음). `/api/search-aliases` 변동 없음(전후 응답 동일).
- 사용자 답변(2026-12-11)으로 위 '제외' 결정 변경: `말초정맥` → ② FEE_KK059 정맥내유치침 + ③ FEE_KK051·KK052·KK053 정맥내점적주사에 연결(① FEE_KK020 은 연결 안 함). `pcr` → 제외. 12-07 SQL은 이미 커밋·적용돼 새 파일 `database/search-aliases-2026-12-11.sql`로 작성(기존 rejected 행 id 57 을 KK059 승인으로 UPDATE + 승인 행 3개 INSERT + pcr 제외 UPDATE, 재실행 안전). 테스트 추가, 전체 테스트 통과. 백업 `C:/Users/giro0/Desktop/AI-Workspace-PC/Claude/backup/2026-12-11-search-analytics-db.sql` → 임시 로컬 사본 미리 실행(2회, 33/32/0, 65행) → 운영 적용(changes 5). 최종: approved 33, rejected 32, pending 0. `/api/search-aliases`에 말초정맥 → KK059·KK051·KK052·KK053 4건 확인(KK020 없음). medical_items 변동 없음(415). 12-07 분 파일은 45c75445·c1d98b47 로 이미 커밋·푸시돼 있었음. 12-11 분은 commit 안 함(승인 대기).
