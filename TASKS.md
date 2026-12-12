# 작업 목록

## 운영 규칙

- 작업 목록 파일은 `TASKS.md` 하나만 사용한다.
- `TASKS.md`에는 현재 작업 하나만 기록한다.
- 이전 작업 기록은 `docs/TASK_HISTORY.md`에 보관한다.
- 상태 표기: `[ ]` 미완료, `[/]` 진행 중, `[x]` 완료

## 현재 작업: 2026-12-12 남은 급여 안내 7편 게시 (branch `claude/cost-guides-7`)

근거: PR #21(2026-11-23) 15편 중 8편은 2026-12-02 c51fa26 로 공식 비급여 값과 함께 이미 main 에 있음. 남은 7편은 급여 수가만 다루는 페이지라 출처 날짜 문구만 고쳐 새로 올림. 사용자 승인: 2026-12-12 "응 올려줘".

- [x] 7편(`abdominal-ct`, `brain-ct`, `chest-ct`, `spine-ct`, `pelvic-ultrasound`, `thyroid-ultrasound`, `pulmonary-function-test` `-cost`)을 PR #21 커밋 9935a25 에서 가져옴
- [x] 출처 문구 "2026년 5월 23일 조회분" → "2026년 11월 23일 조회분"(현재 비급여 공식자료 기준일), dateModified 2026-12-12
- [x] 홈 목록·llms.txt·sitemap.xml·CT 계산기 링크, 페이지 테스트 목록에 7편 추가
- [/] 전체 테스트 → main 병합·배포, PR #21 닫기

## 현재 작업: 2026-12-01 검색 유입 1차분 (A·B·C, 로컬만·커밋 안 함)

근거: 네이버 서치어드바이저·구글 서치 콘솔(2026-12-01 오케스트레이터 확인) 검색어 "응급실 mri 실비", "대학병원 입원비 계산", "2박3일 입원비용 계산방법".

- [x] 공식 자료로 제도·숫자 확인 (시행규칙 별표6, 시행령 별표2(2026-09-15), 응급의료수가기준, 심평원 2026-03 수가 책자(점수×단가, 사이트 26.5.1 수가 데이터와 일치), MRI 고시 제2023-134호, 금융위 2026-05-06·2021-06-29 보도자료)
- [x] A. 새 안내 페이지 `/er-mri-cost` (응급실 MRI 비용·실비) + er/mri 계산기와 서로 링크, sitemap·llms·홈 목록·페이지 테스트 목록
- [x] B. `/hospitalization-cost-calculator` 보강 (입원 본인부담, 2박 3일 입원료 일수, 대학병원 병실별 입원료) — 새 페이지 대신 기존 페이지 보강(이미 검색 노출 546·클릭 12, 얇은 중복 페이지 방지)
- [x] C. 첫 화면·`/er-cost-calculator` 제목·설명·og 개선
- [x] 전체 테스트(브라우저 테스트는 기존 /%를/ 실패만), PC·375px 화면 확인
- [x] 검수 반영: er-mri-cost 응급의료관리료 출처를 "2026-03 책자 점수×단가, 사이트 26.5.1 수가 데이터와 일치"로 수정, 뇌 MRI 근거를 최신 게시본 고시 제2024-159호로 갱신
- [ ] 오케스트레이터 검수 후 커밋·배포 (사용자 승인 필요)

## 현재 작업: 2026-12-01 검색 유입 2차분 — 항목별 비급여 안내 페이지 (로컬만·커밋 안 함)

급여 기준 근거(심평원 보험인정기준 원문, 2026-12-01 조회): MRI 일반 고시 제2022-51호(관절), 척추 MRI 제2023-293호, 뇌 MRI 제2024-159호, 심장 초음파 제2023-293호, 유방 초음파 제2021-183호, 관절조영 제2024-297호.

- [x] scripts/update-nonbenefit-pages.js 에 새 페이지 9개 항목(뇌는 2코드)과 er-mri-cost 본문 숫자 감시 추가
- [x] shoulder-mri-cost (어깨, HE1150000)
- [x] hip-mri-cost (고관절, HE1180000)
- [x] ankle-mri-cost (발목, HE1210000)
- [x] lumbar-mri-cost (허리=요천추, HE1110000)
- [x] cervical-mri-cost (목=경추, HE1090000)
- [x] brain-mri-cost (뇌 일반 HE1010001 + 조영 HE2010001)
- [x] heart-ultrasound-cost (경흉부 심초음파 일반, EB4320000)
- [x] breast-ultrasound-cost (유방·액와부 초음파 일반, EB4210000)
- [x] 관절외 하지 MRI(HE1230000)는 별도 페이지 없음 (찾는 말이 아님)
- [x] sitemap·llms·홈 목록·비급여 허브·무릎/복부/MRI 계산기 링크, 페이지 테스트 목록, 가짜 응답 테스트 복사 목록
- [x] 전체 테스트(브라우저 테스트는 기존 /%를/ 실패만), PC·375px 화면 확인
- [ ] 오케스트레이터 검수 후 커밋·배포 (사용자 승인 필요)

## 현재 작업: 2026-12-07 주간 무결과 검색어 정리

절차서: `docs/weekly-unmatched-routine.md`. 상세 기록: `docs/TASK_HISTORY.md` 2026-12-07 항목.

- [x] pending 8건 분류: 제외 6(`항생제`·`항생`·`식중독`·`주시`·`말초정`·`말초정맥용`), 질문 2(`말초정맥`, `pcr`)
- [x] SQL·테스트 작성, 전체 테스트 통과, 백업 → 미리 실행 → 운영 D1 반영(제외 6건 rejected)
- [x] 사용자 답변(2026-12-07 '제외')대로 `말초정맥` 제외 반영: 같은 SQL에 UPDATE 추가·테스트 보강 → 백업 `2026-12-07b` → 로컬 사본 미리 실행 → 운영 D1 적용. approved 29, rejected 32, pending 1
- [x] 사용자 답변(2026-12-11) 반영: `말초정맥`은 12-07 제외를 바꿔 FEE_KK059 정맥내유치침 + FEE_KK051·KK052·KK053 정맥내점적주사에 연결(KK020 은 연결 안 함), `pcr` 제외. 새 SQL `database/search-aliases-2026-12-11.sql`·테스트 추가 → 백업 `2026-12-11` → 로컬 사본 미리 실행 → 운영 D1 적용(changes 5). approved 33, rejected 32, pending 0. `/api/search-aliases`에 말초정맥 4건 확인
- [ ] commit (사용자 승인 필요, 12-11 분): `TASKS.md`, `docs/TASK_HISTORY.md`, `database/search-aliases-2026-12-11.sql`, `tests/unmatched_search_aliases.test.js`

## 현재 작업: 2026-12-07 검색 결과 쉬운 말 설명 (로컬만·커밋 안 함)

- [x] 주사 49·마취 29개 쉬운 말 지도 `frontend/assets/js/plain_labels.js` (채움 68, 확신 없는 10개 비움). 표: 노트 폴더 `plain-labels-78.md`
- [x] `getMedicalItemDatabase()`에서 합치기(검색 별칭과 같은 방식), 실제 실행되는 마지막 `eofRenderItemResults`·`renderHierarchicalItemsList`에 쉬운 말 줄 추가, 계산기 스크립트 목록에 지도 파일 추가, CSS 한 줄
- [x] 검색 연결: 링거·링거주사·수액주사·정맥주사·근육주사·피하주사만 연결(혈관주사·엉덩이주사·수면마취는 안 함). 기존 결과 순서 유지 확인
- [x] 테스트 `tests/plain_labels.test.js` 추가, 전체 테스트(브라우저는 기존 /%를/ 실패만), PC·375px 화면, 스크린샷 3장(`Desktop/Claude/output/medicost-plain-labels`)
- [ ] 오케스트레이터 검수 후 커밋·배포 (사용자 승인 필요)
- [x] commit: 12-07 분 4개 파일은 45c75445·c1d98b47 로 이미 저장·푸시됨(2026-12-11 확인)

## 이전 작업: 2026-11-16 주간 무결과 검색어 정리

절차서: `docs/weekly-unmatched-routine.md`. 상세 기록: `docs/TASK_HISTORY.md` 2026-11-16 항목.

## 작업 범위

- [x] pending 2건 분류: `해열제` 제외(약품 분류명), `두통 수액` 질문(C)
- [x] SQL·테스트 작성, 전체 테스트 통과, 백업 → 미리 실행 → 운영 D1 반영(해열제 rejected)
- [x] 사용자 답변(2026-11-16 '제외')대로 `두통 수액` 제외 반영: 백업 → 미리 실행 → 운영 D1 적용. pending 0
- [x] commit (2026-11-24 사용자 승인): `TASKS.md`, `docs/TASK_HISTORY.md`, `database/search-aliases-2026-11-16.sql`, `tests/unmatched_search_aliases.test.js`

## 현재 작업: 2026-11-22 AdSense 심사 준비 (branch `claude/adsense-readiness`)

상세 기록·광고 복구 방법: `docs/TASK_HISTORY.md` 2026-11-22 항목.

## 작업 범위

- [x] 홈의 운영자용 광고 안내 블록과 Kakao AdFit·쿠팡 파트너스 광고 칸·스크립트를 모든 공개 페이지에서 제거
- [x] 없는 주소가 홈(200)으로 열리던 soft 404 수정: `frontend/404.html` 추가
- [x] `/terms`(이용약관), `/disclaimer`(면책·의료 고지) 추가, 모든 공개 페이지 하단·sitemap·llms.txt 연결
- [x] 테스트 갱신 및 로컬 확인
- [ ] 사용자 확인 후 `main` 병합·배포 (배포 후 운영 주소에서 없는 주소의 404 응답 재확인)
- [ ] 이용약관·면책 고지 문구 검토 (법률 검토 받지 않은 초안)
