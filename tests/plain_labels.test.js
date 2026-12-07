/**
 * 공식 이름 아래 쉬운 말 설명 (frontend/assets/js/plain_labels.js)
 * - 대상(주사 FEE_KK…, 마취 FEE_L0…·FEE_L1…)만, 실제 수가표에 있는 코드만 쓴다.
 * - 금액·급여 여부·본인부담 같은 말은 넣지 않는다. 수면마취는 연결하지 않는다.
 * - 실제로 실행되는 마지막 렌더 함수와 getMedicalItemDatabase 에서 쓰이는지 확인한다.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
global.window = {};
require(path.join(root, 'frontend/assets/js/fee_schedule_items.js'));
const feeItems = window.PUBLIC_FEE_SCHEDULE_ITEMS.items;
const labels = require(path.join(root, 'frontend/assets/js/plain_labels.js'));
const script = fs.readFileSync(path.join(root, 'frontend/assets/js/script.js'), 'utf8');
const shell = require(path.join(root, 'frontend/assets/js/app-shell.js'));

let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log('PASS: ' + name); }

const targets = feeItems.filter(item => /^FEE_(KK|L0|L1)/.test(item.code));
const byCode = new Map(feeItems.map(item => [item.code, item]));

test('대상은 주사 49개·마취 29개이고, 지도는 대상 코드만 쓴다', () => {
    assert.strictEqual(targets.filter(i => /^FEE_KK/.test(i.code)).length, 49);
    assert.strictEqual(targets.filter(i => /^FEE_L[01]/.test(i.code)).length, 29);
    for (const code of Object.keys(labels.items)) {
        assert(byCode.has(code), `${code}: 수가표에 없는 코드`);
        assert(/^FEE_(KK|L0|L1)/.test(code), `${code}: 1차 대상이 아님`);
    }
});

test('설명은 이름 풀이만: 금액·급여·본인부담·적응증 표현 없음', () => {
    for (const [code, entry] of Object.entries(labels.items)) {
        assert(typeof entry.plain === 'string' && entry.plain.length >= 4, `${code}: 설명 없음`);
        assert.strictEqual(entry.basis, '이름 풀이', `${code}: 근거 표기`);
        assert(!/\d[\d,]*\s*원|급여|본인부담|보험|치료합니다|에 쓰|할 때/.test(entry.plain), `${code}: 금액·급여·쓰임새 표현이 있음 (${entry.plain})`);
    }
});

test('검색 연결어는 뜻이 같은 일상어만, 수면마취·엉덩이주사·혈관주사는 연결하지 않음', () => {
    const allSearch = Object.values(labels.items).flatMap(e => e.search || []);
    for (const word of ['수면마취', '엉덩이주사', '혈관주사']) assert(!allSearch.includes(word), `${word} 연결 금지`);
    assert.deepStrictEqual(labels.items.FEE_KK051.search, ['링거', '링거주사', '수액주사', '정맥주사']);
    assert(labels.items.FEE_KK010.search.includes('근육주사'));
    for (const [code, entry] of Object.entries(labels.items)) {
        if (entry.search) assert(/주사/.test(byCode.get(code).name), `${code}: 주사 항목에만 검색어 연결`);
    }
});

test('확신 없는 항목은 비워 둔다 (와이루씨병 혈청, 후두하대조, 급속항온주입, 파형변이지수)', () => {
    for (const code of ['FEE_KK046', 'FEE_KK082', 'FEE_KK160', 'FEE_KK161', 'FEE_KK166', 'FEE_L1340']) {
        assert.strictEqual(labels.items[code], undefined, `${code}는 비워 둬야 함`);
    }
});

test('계산기 스크립트 목록에서 script.js 보다 먼저 실린다', () => {
    const list = shell.CALCULATOR_SCRIPTS;
    assert(list.indexOf('assets/js/plain_labels.js') >= 0 && list.indexOf('assets/js/plain_labels.js') < list.indexOf('assets/js/script.js'));
});

test('실제로 실행되는 마지막 렌더 함수에 쉬운 말 줄이 들어간다 (죽은 사본 아님)', () => {
    const lastBody = name => {
        const start = script.lastIndexOf(`function ${name}(`);
        assert(start >= 0, name);
        const next = script.indexOf('\nfunction ', start + 10);
        return script.slice(start, next < 0 ? undefined : next);
    };
    assert(lastBody('eofRenderItemResults').includes('renderPlainLabelLine(item)'), '마지막 eofRenderItemResults');
    assert(lastBody('renderHierarchicalItemsList').includes('renderPlainLabelLine(item)'), '마지막 renderHierarchicalItemsList');
    // 마지막 performSearch 가 eofRenderItemResults 를 부르는지(검색 결과의 실제 경로)
    assert(lastBody('performSearch').includes('eofRenderItemResults('), '마지막 performSearch 경로');
    // getMedicalItemDatabase 가 쉬운 말과 검색어를 합친다
    const db = lastBody('getMedicalItemDatabase');
    assert(db.includes('getPlainLabelEntry(item.code)') && db.includes('plainLabel'), 'getMedicalItemDatabase 합치기');
});

test('쉬운 말은 화면에 넣을 때 이스케이프한다', () => {
    const helper = script.slice(script.indexOf('function renderPlainLabelLine('), script.indexOf('function renderPlainLabelLine(') + 300);
    assert(helper.includes('escapeHtml(text)'));
});

console.log(`\n쉬운 말 설명 검사 ${passed}개 통과 (설명 ${Object.keys(labels.items).length}개 / 대상 ${targets.length}개)`);
