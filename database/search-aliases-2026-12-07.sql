-- 2026-12-07 주간 무결과 검색어 정리 (search_candidates pending 8건, 12-06 수집분).
-- 방식: 11-03·11-16과 동일. 제외는 status='rejected' 로만 바꾼다.
-- 근거: 저장소 fee_schedule_items.js(2026-05-01 고시), 운영 D1 조회(2026-12-07).
--
-- 제외 사유 (6건)
--   약품 분류명(수가 항목 아님): 항생제, 항생(항생제의 조각)  ※ 11-16 해열제와 같은 기준
--     항균제 감수성 검사(D5843 등)는 뜻이 다르므로 연결하지 않는다.
--   진단명: 식중독
--   단어 조각·오타: 주시(주사 오타로 보이나 종류를 정할 수 없음), 말초정, 말초정맥용
--     (같은 이용자가 말초정맥용 → 말초정맥 → 말초정 순서로 글자를 지우며 검색)
--
-- 사용자 답변(2026-12-07 '제외'): 말초정맥
--   후보가 여러 개(KK020 정맥내일시주사, KK059 정맥내유치침, KK051~KK053 정맥내점적주사)라
--   질문(C)했고, 사용자가 제외로 결정. 11-16 '두통 수액'과 같은 방식.
--
-- 이번 SQL이 건드리지 않는 것 (pending 유지)
--   pcr: 질문(C). 정적 수가표와 운영 medical_items 어디에도 PCR(핵산증폭) 검사 항목이 없고,
--     어떤 PCR 검사인지도 알 수 없어 코드를 정하지 않고 사용자 답변을 기다린다.

-- A단계 승인: 이번 회차 없음 (INSERT 없음)

-- ===== 제외(reject) 처리: 다시 실행해도 pending 행만 바뀐다 =====
UPDATE search_candidates
SET status = 'rejected',
    updated_at = CURRENT_TIMESTAMP
WHERE status = 'pending'
  AND item_id IS NULL
  AND normalized_query IN ('항생제', '항생', '식중독', '주시', '말초정', '말초정맥용');

-- ===== 사용자 답변(2026-12-07) 반영: 말초정맥 제외. 다시 실행해도 pending 행만 바뀐다 =====
UPDATE search_candidates
SET status = 'rejected',
    updated_at = CURRENT_TIMESTAMP
WHERE status = 'pending'
  AND item_id IS NULL
  AND normalized_query IN ('말초정맥');
