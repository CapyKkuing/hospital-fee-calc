const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { DatabaseSync } = require('node:sqlite');

const root = path.resolve(__dirname, '..');
const schemaSql = fs.readFileSync(path.join(root, 'database', 'schema.sql'), 'utf8');
const aliasSql = fs.readFileSync(path.join(root, 'database', 'search-aliases-2026-09-12.sql'), 'utf8');
const mm300Sql = fs.readFileSync(path.join(root, 'database', 'search-aliases-2026-09-25-mm300.sql'), 'utf8');
const feeScheduleCode = fs.readFileSync(path.join(root, 'frontend', 'assets', 'js', 'fee_schedule_items.js'), 'utf8');
const sandbox = { window: {} };
vm.runInNewContext(feeScheduleCode, sandbox);

const expectedItems = {
    FEE_N2072: ['인공관절치환술-전치환[슬관절]', 776630, 680770],
    FEE_EB487: ['혈관-사지혈관 도플러 초음파-하지-동맥', 129480, 113500],
    FEE_EB488: ['혈관-사지혈관 도플러 초음파-하지-정맥', 129480, 113500],
    FEE_HC341: ['골밀도검사[재료대포함]-양방사선(광자) 골밀도검사(1부위)', 45620, 39990],
    FEE_HC342: ['골밀도검사[재료대포함]-양방사선(광자) 골밀도검사(2부위이상)', 53870, 47220],
    FEE_HA458: ['일반전산화단층영상진단-하지-조영제를사용하지않는경우', 102960, 90260],
    FEE_HA456: ['일반전산화단층영상진단-척추-조영제를사용하지않는경우', 110400, 96780],
    FEE_MM300: ['적외선치료[1일당]', 880, 770],
    FEE_R4351: ['정상분만(초산)-제1태아', 818650, 717600],
    FEE_R4356: ['정상분만(경산)-제1태아', 783420, 686730],
    FEE_G5601: ['하지1매', 6170, 5400],
    FEE_G5602: ['하지2매', 8730, 7650],
    FEE_G5603: ['하지3매', 10260, 8990],
    FEE_G5604: ['하지4매', 11780, 10330],
    FEE_G5605: ['하지5매 또는 그 이상', 13310, 11660]
};

const publicItems = new Map(sandbox.window.PUBLIC_FEE_SCHEDULE_ITEMS.items.map((item) => [item.code, item]));
for (const [code, [name, clinicPrice, hospitalPrice]] of Object.entries(expectedItems)) {
    const item = publicItems.get(code);
    assert(item, `공개 수가표에 ${code}가 있어야 합니다.`);
    assert.strictEqual(item.name, name, `${code} 공식 명칭이 일치해야 합니다.`);
    assert.strictEqual(item.clinicPrice, clinicPrice, `${code} 의원 가격이 일치해야 합니다.`);
    assert.strictEqual(item.hospitalPrice, hospitalPrice, `${code} 병원 가격이 일치해야 합니다.`);
    assert.strictEqual(item.isBenefit, true, `${code}는 급여 항목이어야 합니다.`);
}

assert(!/DELETE\s+FROM\s+medical_item_aliases/i.test(aliasSql), '기존 운영 별칭을 삭제하면 안 됩니다.');

const database = new DatabaseSync(':memory:');
database.exec(schemaSql);
database.exec(aliasSql);

// unrelated candidate must survive the exact-query overlay unchanged.
database.exec(`
  INSERT INTO search_candidates
    (query, normalized_query, item_id, item_name, item_category, status)
  VALUES ('안면마비', '안면마비', 'EXISTING_FACE_PALSY', '안면마비', 'procedure', 'pending');
  INSERT INTO search_candidates
    (query, normalized_query, item_id, item_name, item_category, status)
  VALUES ('자연분만', '자연분만', 'EXISTING_NATURAL_DELIVERY', '기존 자연분만 후보', 'surgery', 'pending');
  INSERT INTO search_candidates
    (query, normalized_query, item_id, item_name, item_category, status)
  VALUES ('적외선 하지', '적외선 하지', 'PENDING_INFRARED_1', '미확인 적외선 후보 1', 'procedure', 'pending');
  INSERT INTO search_candidates
    (query, normalized_query, item_id, item_name, item_category, status)
  VALUES ('적외선 하지', '적외선 하지', 'PENDING_INFRARED_2', '미확인 적외선 후보 2', 'procedure', 'pending');
`);
const facePalsyBefore = database.prepare(
    "SELECT query, normalized_query, item_id, item_name, item_category, status FROM search_candidates WHERE normalized_query = '안면마비'"
).all();
database.exec(mm300Sql);

// Re-running the incremental SQL must not duplicate the candidate or remove an existing alias.
database.exec("INSERT INTO medical_item_aliases (item_code, normalized_alias) VALUES ('FEE_MM300', '기존 MM300 별칭')");
database.exec(mm300Sql);
const facePalsyAfter = database.prepare(
    "SELECT query, normalized_query, item_id, item_name, item_category, status FROM search_candidates WHERE normalized_query = '안면마비'"
).all();
assert.deepStrictEqual(facePalsyAfter, facePalsyBefore, '안면마비 후보는 MM300 overlay로 바뀌지 않아야 합니다.');

const mm300 = database.prepare(
    'SELECT code, name, category, item_group, item_type, clinic_price, hospital_price, is_benefit FROM medical_items WHERE code = ?'
).get('FEE_MM300');
assert.deepStrictEqual({ ...mm300 }, {
    code: 'FEE_MM300',
    name: '적외선치료[1일당]',
    category: 'procedure',
    item_group: 'procedure_hira',
    item_type: 'MM',
    clinic_price: 880,
    hospital_price: 770,
    is_benefit: 1
}, 'MM300 overlay는 급여 수가·가격과 procedure 분류를 보존해야 합니다.');

const mm300Aliases = database.prepare(
    "SELECT normalized_alias FROM medical_item_aliases WHERE item_code = 'FEE_MM300' ORDER BY normalized_alias"
).all().map((row) => row.normalized_alias);
assert.deepStrictEqual(mm300Aliases, ['기존 MM300 별칭', '적외선 하지'], '기존 MM300 alias를 보존하고 exact query만 추가해야 합니다.');

const mm300Candidates = database.prepare(
    "SELECT item_id, item_name, item_category FROM search_candidates WHERE normalized_query = '적외선 하지' AND status = 'approved'"
).all();
assert.strictEqual(mm300Candidates.length, 1, 'MM300 승인 후보는 SQL 재실행 후에도 한 건이어야 합니다.');
assert.deepStrictEqual({ ...mm300Candidates[0] }, {
    item_id: 'FEE_MM300',
    item_name: '적외선치료[1일당]',
    item_category: 'procedure'
}, '적외선 하지 승인 후보는 MM300 행위와 procedure 분류를 가리켜야 합니다.');
const stillPendingInfrared = database.prepare(
    "SELECT item_id FROM search_candidates WHERE normalized_query = '적외선 하지' AND status = 'pending'"
).all();
assert.deepStrictEqual(stillPendingInfrared.map((row) => row.item_id), ['PENDING_INFRARED_2'],
    '동일 검색어의 미처리 후보가 여러 건이어도 가장 오래된 한 건만 승인해야 합니다.');

const naturalDeliveryCandidates = database.prepare(
    "SELECT item_id, item_name, item_category FROM search_candidates WHERE normalized_query = '자연분만' AND status = 'approved' ORDER BY item_id"
).all();
assert.deepStrictEqual(naturalDeliveryCandidates.map((row) => ({ ...row })), [
    { item_id: 'FEE_R4351', item_name: '정상분만(초산)-제1태아', item_category: 'surgery' },
    { item_id: 'FEE_R4356', item_name: '정상분만(경산)-제1태아', item_category: 'surgery' }
], '자연분만은 초산·경산 공식 주코드 두 건으로 승인되어야 합니다.');
const naturalDeliveryItems = database.prepare(
    "SELECT code FROM medical_items WHERE code IN ('FEE_R4351', 'FEE_R4356') ORDER BY code"
).all();
assert.deepStrictEqual(naturalDeliveryItems, [], '자연분만은 정적 frontend 수가를 사용하므로 D1 medical_items 가격 overlay를 만들지 않아야 합니다.');

// The public search-aliases API returns approved candidate IDs; both official codes must be accepted.
const apiAcceptedIds = database.prepare(
    "SELECT item_id FROM search_candidates WHERE normalized_query = '자연분만' AND status = 'approved' ORDER BY item_id"
).all().map((row) => row.item_id);
assert.deepStrictEqual(apiAcceptedIds, ['FEE_R4351', 'FEE_R4356'], '검색 별칭 API가 자연분만 두 주코드를 모두 반환해야 합니다.');

const expectedQueries = new Map([
    ['슬관절 전치', ['FEE_N2072']],
    ['하지 혈관', ['FEE_EB487', 'FEE_EB488']],
    ['bmd', ['FEE_HC341', 'FEE_HC342']],
    ['cty', ['FEE_HA458']],
    ['무릎 ct', ['FEE_HA458']],
    ['적외선 하지', ['FEE_MM300']],
    ['하지xr', ['FEE_G5601', 'FEE_G5602', 'FEE_G5603', 'FEE_G5604', 'FEE_G5605']],
    ['하지 전체', ['FEE_G5605']],
    ['디스크', ['FEE_HA456']]
]);

for (const [query, expectedCodes] of expectedQueries) {
    const actualCodes = database.prepare(
        'SELECT item_code FROM medical_item_aliases WHERE normalized_alias = ? ORDER BY item_code'
    ).all(query).map((row) => row.item_code);
    assert.deepStrictEqual(actualCodes, [...expectedCodes].sort(), `${query} 별칭은 승인된 공식 코드에만 연결되어야 합니다.`);

    const approvedCandidate = database.prepare(
        "SELECT item_id FROM search_candidates WHERE normalized_query = ? AND status = 'approved'"
    ).get(query);
    assert(approvedCandidate, `${query} 승인 이력이 있어야 합니다.`);
}

for (const query of ['체열', '적외선체열검사']) {
    const aliases = database.prepare(
        'SELECT item_code FROM medical_item_aliases WHERE normalized_alias = ?'
    ).all(query);
    const candidates = database.prepare(
        "SELECT item_id FROM search_candidates WHERE normalized_query = ? AND status = 'approved'"
    ).all(query);
    assert.deepStrictEqual(aliases, [], `${query}는 가격 근거 없이 별칭 승인하면 안 됩니다.`);
    assert.deepStrictEqual(candidates, [], `${query}는 가격 근거 없이 후보 승인하면 안 됩니다.`);
}

assert(aliasSql.includes('EZ776'), '미승인 체온열검사 공식 코드와 보류 이유를 기록해야 합니다.');
assert(!aliasSql.includes("('FEE_D5841', '디스크')"), '디스크 검색어를 디스크확산검사에 연결하면 안 됩니다.');
assert(!aliasSql.includes("('FEE_MM300', '체열')"), '체열 검색어를 적외선치료에 연결하면 안 됩니다.');
assert(!aliasSql.includes("('FEE_HA770', '적외선 하지')"), '적외선 하지 검색어를 ICG 혈관조영에 연결하면 안 됩니다.');
assert(mm300Sql.includes("('FEE_MM300', '적외선 하지')"), '적외선 하지 검색어는 MM300에만 연결해야 합니다.');

// 2026-10-16: 간섬유화·주사치료는 정적 공식 코드에 승인 후보로만 연결하고 애매한 검색어는 보류한다.
const octoberSql = fs.readFileSync(path.join(root, 'database', 'search-aliases-2026-10-16.sql'), 'utf8');
const octoberItems = {
    FEE_D1980: ['M2BPGi[정밀면역검사]', 64580, 56610],
    FEE_KK010: ['피하또는근육내주사', 1720, 1510],
    FEE_KK020: ['정맥내일시주사[1일당]', 2450, 2150],
    FEE_KK090: ['관절강내주사', 18340, 16080]
};
for (const [code, [name, clinicPrice, hospitalPrice]] of Object.entries(octoberItems)) {
    const item = publicItems.get(code);
    assert(item && item.isBenefit, `${code}는 공개 수가표의 급여 항목이어야 합니다.`);
    assert.deepStrictEqual([item.name, item.clinicPrice, item.hospitalPrice], [name, clinicPrice, hospitalPrice], `${code} 명칭·가격이 일치해야 합니다.`);
}
const octoberDb = new DatabaseSync(':memory:');
octoberDb.exec(schemaSql);
octoberDb.exec(`
  INSERT INTO search_candidates (query, normalized_query, item_id, item_name, item_category, status)
  VALUES ('주사치료', '주사치료', NULL, '주사치료', NULL, 'pending'),
         ('자가골수', '자가골수', NULL, '자가골수', NULL, 'pending'),
         ('안면마비', '안면마비', NULL, '안면마비', NULL, 'pending');
`);
octoberDb.exec(octoberSql);
octoberDb.exec(octoberSql);
const approvedFor = (query) => octoberDb.prepare(
    "SELECT item_id FROM search_candidates WHERE normalized_query = ? AND status = 'approved' ORDER BY item_id"
).all(query).map((row) => row.item_id);
assert.deepStrictEqual(approvedFor('간섬유화'), ['FEE_D1980'], '간섬유화는 M2BPGi 급여 검사에만 연결해야 합니다.');
assert.deepStrictEqual(approvedFor('섬유화'), ['FEE_D1980'], '섬유화는 M2BPGi 급여 검사에만 연결해야 합니다.');
assert.deepStrictEqual(approvedFor('주사치료'), ['FEE_KK010', 'FEE_KK020', 'FEE_KK090'], '주사치료는 대표 급여 주사 3건이며 재실행해도 중복되면 안 됩니다.');
assert.strictEqual(octoberDb.prepare("SELECT COUNT(*) AS n FROM search_candidates WHERE normalized_query = '주사치료' AND status = 'pending'").get().n, 0,
    '주사치료 기존 pending 후보는 승인 처리되어야 합니다.');
for (const query of ['복부섬유', '섬유', '자가골수', '혈답', '안면마비']) {
    assert.deepStrictEqual(approvedFor(query), [], `${query}는 공식 급여 근거 없이 승인하면 안 됩니다.`);
}
assert.strictEqual(octoberDb.prepare("SELECT COUNT(*) AS n FROM medical_items").get().n, 0, '정적 수가 코드라 medical_items overlay를 만들지 않아야 합니다.');
assert(!/DELETE\s+FROM/i.test(octoberSql), '10-16 SQL은 기존 행을 삭제하면 안 됩니다.');
assert(octoberSql.includes('EZ829') && octoberSql.includes('BMAC'), '비급여 보류 근거를 기록해야 합니다.');

// 2026-11-03: 첫 주간 정리. 승인(A) 0건, 약품·KCD·비급여·단어 조각 21건은 모두 rejected 처리한다.
const novemberSql = fs.readFileSync(path.join(root, 'database', 'search-aliases-2026-11-03.sql'), 'utf8');
const novemberQueries = [
    '23.9', 'Denosumab', 'fibula', 'leg', 'lower', 's62.620', 'tibia', 'x-lay',
    '골절, 폐쇄성', '데노수맙', '첫마디뼈의 골절, 폐쇄성', '프롤리아',
    'aggregate', '방귀', '적외선체열검사', '체열', '안면마비', '자가골수',
    '복부섬유', '섬유', '혈답'
];
const novemberDb = new DatabaseSync(':memory:');
novemberDb.exec(schemaSql);
const insertPending = novemberDb.prepare(
    "INSERT INTO search_candidates (query, normalized_query, item_id, item_name, status) VALUES (?, ?, NULL, ?, 'pending')"
);
for (const query of novemberQueries) insertPending.run(query, query.toLowerCase(), query);
// 이미 승인된 행(10-16 결과)은 이번 SQL이 건드리면 안 된다.
novemberDb.exec(`INSERT INTO search_candidates (query, normalized_query, item_id, item_name, item_category, status)
  VALUES ('간섬유화', '간섬유화', 'FEE_D1980', 'M2BPGi[정밀면역검사]', 'specimen', 'approved')`);
novemberDb.exec(novemberSql);
novemberDb.exec(novemberSql);
const countStatus = (status) => novemberDb.prepare('SELECT COUNT(*) AS n FROM search_candidates WHERE status = ?').get(status).n;
assert.strictEqual(countStatus('pending'), 0, '11-03 SQL 실행 뒤 pending 후보가 남으면 안 됩니다.');
assert.strictEqual(countStatus('rejected'), novemberQueries.length, '21건 모두 rejected 여야 합니다.');
assert.strictEqual(countStatus('approved'), 1, '이번 회차는 승인(A)이 없고 기존 승인 행은 그대로여야 합니다.');
assert.strictEqual(novemberDb.prepare("SELECT COUNT(*) AS n FROM search_candidates WHERE item_id IS NOT NULL AND status = 'rejected'").get().n, 0,
    '코드가 연결된 행을 rejected 로 바꾸면 안 됩니다.');
assert(!/DELETE\s+FROM|DROP\s|ALTER\s/i.test(novemberSql.replace(/^--.*$/gm, '')), '11-03 SQL은 DELETE·DROP·ALTER를 쓰면 안 됩니다.');
assert(novemberSql.includes('EZ776') && novemberSql.includes('BMAC'), '비급여 제외 근거를 기록해야 합니다.');

// 2026-11-11: 요소검사 → 요소질소(D2300)+요소호흡검사(D5896) 승인, 방사선촬영은 부위 미특정으로 제외.
const nov11Sql = fs.readFileSync(path.join(root, 'database', 'search-aliases-2026-11-11.sql'), 'utf8');
const nov11Items = {
    FEE_D2300: ['요소질소[NPN포함][화학반응-장비측정]', 1790, 1570],
    FEE_D5896: ['Helicobacter pylori검사-요소호흡검사[정밀분광-질량분석]', 34040, 29840]
};
for (const [code, [name, clinicPrice, hospitalPrice]] of Object.entries(nov11Items)) {
    const item = publicItems.get(code);
    assert(item && item.isBenefit, `${code}는 공개 수가표의 급여 항목이어야 합니다.`);
    assert.deepStrictEqual([item.name, item.clinicPrice, item.hospitalPrice], [name, clinicPrice, hospitalPrice], `${code} 명칭·가격이 일치해야 합니다.`);
    assert.strictEqual(item.category, 'specimen', `${code} 분류는 specimen 이어야 합니다.`);
}
const nov11Db = new DatabaseSync(':memory:');
nov11Db.exec(schemaSql);
nov11Db.exec(`
  INSERT INTO search_candidates (query, normalized_query, item_id, item_name, item_category, status)
  VALUES ('방사선촬영', '방사선촬영', NULL, '방사선촬영', NULL, 'pending'),
         ('요소검사', '요소검사', NULL, '요소검사', NULL, 'pending');
`);
nov11Db.exec(nov11Sql);
nov11Db.exec(nov11Sql);
const nov11Approved = (query) => nov11Db.prepare(
    "SELECT item_id FROM search_candidates WHERE normalized_query = ? AND status = 'approved' ORDER BY item_id"
).all(query).map((row) => row.item_id);
assert.deepStrictEqual(nov11Approved('요소검사'), ['FEE_D2300', 'FEE_D5896'], '요소검사는 두 코드로 승인되고 재실행해도 중복되면 안 됩니다.');
assert.deepStrictEqual(nov11Approved('방사선촬영'), [], '방사선촬영은 승인하면 안 됩니다.');
const nov11Count = (status) => nov11Db.prepare('SELECT COUNT(*) AS n FROM search_candidates WHERE status = ?').get(status).n;
assert.strictEqual(nov11Count('pending'), 0, '11-11 SQL 실행 뒤 pending 이 남으면 안 됩니다.');
assert.strictEqual(nov11Count('rejected'), 1, '방사선촬영 1건만 rejected 여야 합니다.');
assert.strictEqual(nov11Count('approved'), 2, '요소검사 승인 행은 2건이어야 합니다.');
assert.strictEqual(nov11Db.prepare('SELECT COUNT(*) AS n FROM medical_items').get().n, 0, '정적 수가 코드라 medical_items overlay를 만들지 않아야 합니다.');
assert(!/DELETE\s+FROM|DROP\s|ALTER\s|INSERT\s+INTO\s+medical_items/i.test(nov11Sql.replace(/^--.*$/gm, '')), '11-11 SQL은 DELETE·DROP·ALTER·medical_items 입력을 쓰면 안 됩니다.');

// 2026-11-16: 해열제(약품 분류명) 제외, 두통 수액은 후보 코드가 여러 개라 질문 후 사용자 답변('제외')대로 제외.
const nov16Sql = fs.readFileSync(path.join(root, 'database', 'search-aliases-2026-11-16.sql'), 'utf8');
const nov16Db = new DatabaseSync(':memory:');
nov16Db.exec(schemaSql);
nov16Db.exec(`
  INSERT INTO search_candidates (query, normalized_query, item_id, item_name, item_category, status)
  VALUES ('두통 수액', '두통 수액', NULL, '두통 수액', NULL, 'pending'),
         ('해열제', '해열제', NULL, '해열제', NULL, 'pending');
`);
nov16Db.exec(nov16Sql);
nov16Db.exec(nov16Sql);
const nov16Row = (query) => ({ ...nov16Db.prepare(
    'SELECT status, item_id FROM search_candidates WHERE normalized_query = ?'
).get(query) });
assert.deepStrictEqual(nov16Row('해열제'), { status: 'rejected', item_id: null }, '해열제는 약품 분류명이라 rejected 여야 합니다.');
assert.deepStrictEqual(nov16Row('두통 수액'), { status: 'rejected', item_id: null }, '두통 수액은 사용자 답변대로 rejected 여야 합니다.');
assert.strictEqual(nov16Db.prepare('SELECT COUNT(*) AS n FROM search_candidates').get().n, 2, '11-16 SQL은 행을 추가하면 안 됩니다.');
assert.strictEqual(nov16Db.prepare("SELECT COUNT(*) AS n FROM search_candidates WHERE status = 'approved'").get().n, 0, '이번 회차는 승인(A)이 없어야 합니다.');
assert(!/DELETE\s+FROM|DROP\s|ALTER\s|INSERT\s+INTO/i.test(nov16Sql.replace(/^--.*$/gm, '')), '11-16 SQL은 DELETE·DROP·ALTER·INSERT를 쓰면 안 됩니다.');

// 2026-12-07: 약품 분류명·진단명·단어 조각 6건 제외. 말초정맥은 질문(C) 후 사용자 답변('제외')대로 제외, pcr 은 답이 없어 pending 그대로 둔다.
const dec07Sql = fs.readFileSync(path.join(root, 'database', 'search-aliases-2026-12-07.sql'), 'utf8');
const dec07Rejected = ['항생제', '항생', '식중독', '주시', '말초정', '말초정맥용', '말초정맥'];
const dec07Kept = ['pcr'];
const dec07Db = new DatabaseSync(':memory:');
dec07Db.exec(schemaSql);
const dec07Insert = dec07Db.prepare(
    "INSERT INTO search_candidates (query, normalized_query, item_id, item_name, status) VALUES (?, ?, NULL, ?, 'pending')"
);
for (const query of [...dec07Rejected, ...dec07Kept]) dec07Insert.run(query, query, query);
// 이미 승인된 행은 이번 SQL이 건드리면 안 된다.
dec07Db.exec(`INSERT INTO search_candidates (query, normalized_query, item_id, item_name, item_category, status)
  VALUES ('중심정맥', '중심정맥', 'PR_TR09', '중심정맥관 삽입술 (PICC)', 'procedure', 'approved')`);
dec07Db.exec(dec07Sql);
dec07Db.exec(dec07Sql);
const dec07Row = (query) => ({ ...dec07Db.prepare(
    'SELECT status, item_id FROM search_candidates WHERE normalized_query = ?'
).get(query) });
for (const query of dec07Rejected) {
    assert.deepStrictEqual(dec07Row(query), { status: 'rejected', item_id: null }, `${query}는 rejected 여야 합니다.`);
}
for (const query of dec07Kept) {
    assert.deepStrictEqual(dec07Row(query), { status: 'pending', item_id: null }, `${query}는 질문(C)이라 pending 그대로여야 합니다.`);
}
assert.deepStrictEqual(dec07Row('중심정맥'), { status: 'approved', item_id: 'PR_TR09' }, '기존 승인 행은 바뀌면 안 됩니다.');
assert.strictEqual(dec07Db.prepare('SELECT COUNT(*) AS n FROM search_candidates').get().n, 9, '12-07 SQL은 행을 추가하면 안 됩니다.');
assert.strictEqual(dec07Db.prepare('SELECT COUNT(*) AS n FROM medical_items').get().n, 0, '12-07 SQL은 medical_items 를 건드리면 안 됩니다.');
assert(!/DELETE\s+FROM|DROP\s|ALTER\s|INSERT\s+INTO/i.test(dec07Sql.replace(/^--.*$/gm, '')), '12-07 SQL은 DELETE·DROP·ALTER·INSERT를 쓰면 안 됩니다.');

// 2026-12-11: 사용자 답변 반영. 말초정맥(12-07 제외 상태)은 KK059·KK051~KK053 네 코드에 연결하고 KK020 은 연결하지 않는다. pcr 은 제외.
const dec11Sql = fs.readFileSync(path.join(root, 'database', 'search-aliases-2026-12-11.sql'), 'utf8');
const dec11Expected = {
    FEE_KK051: ['정맥내점적주사-100ml미만[1병또는포장단위당]', 2170, 1900],
    FEE_KK052: ['정맥내점적주사-100ml∼500ml[1병또는포장단위당]', 3750, 3280],
    FEE_KK053: ['정맥내점적주사-501ml∼1000ml[1병또는포장단위당]', 4560, 4000],
    FEE_KK059: ['정맥내유치침', 520, 450]
};
const dec11Db = new DatabaseSync(':memory:');
dec11Db.exec(schemaSql);
// 운영 D1 의 실제 상태(2026-12-11 조회)와 같게 준비한다.
dec11Db.exec(`
  INSERT INTO search_candidates (query, normalized_query, item_id, item_name, item_category, status)
  VALUES ('주사치료', '주사치료', 'FEE_KK020', '정맥내일시주사[1일당]', 'procedure', 'approved'),
         ('pcr', 'pcr', NULL, 'pcr', NULL, 'pending'),
         ('말초정', '말초정', NULL, '말초정', NULL, 'rejected'),
         ('말초정맥', '말초정맥', NULL, '말초정맥', NULL, 'rejected'),
         ('말초정맥용', '말초정맥용', NULL, '말초정맥용', NULL, 'rejected');
`);
dec11Db.exec(dec11Sql);
dec11Db.exec(dec11Sql);
const dec11Rows = (query) => dec11Db.prepare(
    'SELECT item_id, item_name, item_category, status FROM search_candidates WHERE normalized_query = ? ORDER BY item_id'
).all(query).map((row) => ({ ...row }));
assert.deepStrictEqual(
    dec11Rows('말초정맥'),
    Object.keys(dec11Expected).map((code) => ({ item_id: code, item_name: dec11Expected[code][0], item_category: 'procedure', status: 'approved' })),
    '말초정맥은 KK051·KK052·KK053·KK059 승인 행만 있어야 하고(KK020 없음, rejected 행 없음) 재실행해도 중복되면 안 됩니다.'
);
for (const [code, [name, clinicPrice, hospitalPrice]] of Object.entries(dec11Expected)) {
    const item = publicItems.get(code);
    assert(item, `공개 수가표에 ${code}가 있어야 합니다.`);
    assert.strictEqual(item.name, name, `${code} 공식 명칭이 일치해야 합니다.`);
    assert.strictEqual(item.category, 'procedure', `${code} 분류가 일치해야 합니다.`);
    assert.strictEqual(item.clinicPrice, clinicPrice, `${code} 의원 가격이 일치해야 합니다.`);
    assert.strictEqual(item.hospitalPrice, hospitalPrice, `${code} 병원 가격이 일치해야 합니다.`);
    assert.strictEqual(item.isBenefit, true, `${code}는 급여 항목이어야 합니다.`);
}
assert.deepStrictEqual(dec11Rows('pcr'), [{ item_id: null, item_name: 'pcr', item_category: null, status: 'rejected' }], 'pcr 은 사용자 답변대로 rejected 여야 합니다.');
assert.deepStrictEqual(dec11Rows('주사치료'), [{ item_id: 'FEE_KK020', item_name: '정맥내일시주사[1일당]', item_category: 'procedure', status: 'approved' }], '기존 승인 행은 바뀌면 안 됩니다.');
assert.deepStrictEqual(dec11Rows('말초정'), [{ item_id: null, item_name: '말초정', item_category: null, status: 'rejected' }], '말초정은 제외 그대로여야 합니다.');
assert.deepStrictEqual(dec11Rows('말초정맥용'), [{ item_id: null, item_name: '말초정맥용', item_category: null, status: 'rejected' }], '말초정맥용은 제외 그대로여야 합니다.');
assert.strictEqual(dec11Db.prepare('SELECT COUNT(*) AS n FROM search_candidates').get().n, 8, '12-11 SQL은 말초정맥 승인 행 3개만 추가해야 합니다.');
assert.strictEqual(dec11Db.prepare('SELECT COUNT(*) AS n FROM medical_items').get().n, 0, '12-11 SQL은 medical_items 를 건드리면 안 됩니다.');
assert(!/DELETE\s+FROM|DROP\s|ALTER\s|INSERT\s+INTO\s+medical_items|FEE_KK020/i.test(dec11Sql.replace(/^--.*$/gm, '')), '12-11 SQL은 DELETE·DROP·ALTER·medical_items 입력·KK020 연결을 쓰면 안 됩니다.');

console.log('PASS: 무결과 검색어 공식 수가·가산형 별칭·보류 경계');
