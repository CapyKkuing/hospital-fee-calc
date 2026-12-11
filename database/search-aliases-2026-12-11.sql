-- 2026-12-11 사용자 답변 반영 (2026-12-07 주간 무결과 검색어 정리의 질문 2건).
-- 방식: 10-16(여러 코드 승인)·11-03(제외)과 동일. UPDATE/INSERT만, 다시 실행해도 결과가 같다.
-- 근거: 저장소 fee_schedule_items.js(2026-05-01 고시), 운영 D1 조회(2026-12-11).
--
-- 질문 1 '말초정맥' → 사용자 답변(2026-12-11): ②, ③ 연결. ① KK020 정맥내일시주사는 연결하지 않는다.
--   ② FEE_KK059 정맥내유치침
--   ③ FEE_KK051·FEE_KK052·FEE_KK053 정맥내점적주사(100ml미만 / 100~500ml / 501~1000ml)
--   네 코드 모두 정적 수가표에 급여로 있으므로 medical_items 는 건드리지 않는다.
--   참고: 이 검색어는 2026-12-07 답변('제외')으로 rejected 상태였다. 오늘 답변이 그 결정을 바꾼다.
--   그래서 pending 이 아니라 rejected(또는 pending)이고 코드가 비어 있는 기존 행을 KK059 승인으로 바꾸고,
--   나머지 3개 코드는 승인 행을 추가한다.
--
-- 질문 2 'pcr' → 사용자 답변(2026-12-11): 제외.

-- ===== 말초정맥 → KK059: 기존 행(코드 없음) 가장 오래된 1건을 승인으로 바꾼다 =====
UPDATE search_candidates
SET item_id = 'FEE_KK059',
    item_name = '정맥내유치침',
    item_category = 'procedure',
    status = 'approved',
    updated_at = CURRENT_TIMESTAMP
WHERE id = (
  SELECT candidate.id
  FROM search_candidates AS candidate
  WHERE candidate.normalized_query = '말초정맥'
    AND candidate.status IN ('rejected', 'pending')
    AND candidate.item_id IS NULL
    AND NOT EXISTS (
      SELECT 1
      FROM search_candidates AS approved
      WHERE approved.normalized_query = '말초정맥'
        AND approved.item_id = 'FEE_KK059'
        AND approved.status = 'approved'
    )
  ORDER BY candidate.id
  LIMIT 1
);
INSERT INTO search_candidates (query, normalized_query, item_id, item_name, item_category, status, created_at, updated_at)
SELECT '말초정맥', '말초정맥', 'FEE_KK059', '정맥내유치침', 'procedure', 'approved', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM search_candidates WHERE normalized_query = '말초정맥' AND item_id = 'FEE_KK059' AND status = 'approved');

-- ===== 말초정맥 → KK051·KK052·KK053: 승인 행 추가 =====
INSERT INTO search_candidates (query, normalized_query, item_id, item_name, item_category, status, created_at, updated_at)
SELECT '말초정맥', '말초정맥', 'FEE_KK051', '정맥내점적주사-100ml미만[1병또는포장단위당]', 'procedure', 'approved', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM search_candidates WHERE normalized_query = '말초정맥' AND item_id = 'FEE_KK051' AND status = 'approved');
INSERT INTO search_candidates (query, normalized_query, item_id, item_name, item_category, status, created_at, updated_at)
SELECT '말초정맥', '말초정맥', 'FEE_KK052', '정맥내점적주사-100ml∼500ml[1병또는포장단위당]', 'procedure', 'approved', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM search_candidates WHERE normalized_query = '말초정맥' AND item_id = 'FEE_KK052' AND status = 'approved');
INSERT INTO search_candidates (query, normalized_query, item_id, item_name, item_category, status, created_at, updated_at)
SELECT '말초정맥', '말초정맥', 'FEE_KK053', '정맥내점적주사-501ml∼1000ml[1병또는포장단위당]', 'procedure', 'approved', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM search_candidates WHERE normalized_query = '말초정맥' AND item_id = 'FEE_KK053' AND status = 'approved');

-- ===== pcr 제외: 다시 실행해도 pending 행만 바뀐다 =====
UPDATE search_candidates
SET status = 'rejected',
    updated_at = CURRENT_TIMESTAMP
WHERE status = 'pending'
  AND item_id IS NULL
  AND normalized_query IN ('pcr');
