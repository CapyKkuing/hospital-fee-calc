/**
 * 비급여 월간 자동 갱신: 인증키 없이 가짜 응답 파일로 변환·검증·페이지 갱신을 확인한다.
 * 실제 API 는 부르지 않는다.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const lib = require(path.join(ROOT, 'scripts/fetch-nonbenefit-prices.js'));
const pages = require(path.join(ROOT, 'scripts/update-nonbenefit-pages.js'));
const fixture = name => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
const currentDoc = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/assets/data/nonbenefit_region_prices.json'), 'utf8'));
const codeMap = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/assets/data/nonbenefit_code_map.json'), 'utf8'));
const targets = lib.selectTargetCodes(codeMap);
const won = n => Number(n).toLocaleString('en-US') + '원';

let passed = 0;
async function test(name, fn) {
    await fn();
    passed += 1;
    console.log('PASS: ' + name);
}

function sampleItems() {
    const { header, items } = lib.parseRegionalStatsXml(fixture('nonbenefit-region-sample.xml'));
    lib.assertHeaderOk(header);
    return lib.collectTargetItems(items, targets);
}

(async () => {
    await test('요청 경로가 공식 문서의 지역별정보 경로로 고정돼 있다', () => {
        assert.strictEqual(lib.API_OPERATION, 'getNonPaymentItemSidoCdList');
        const source = fs.readFileSync(path.join(ROOT, 'scripts/fetch-nonbenefit-prices.js'), 'utf8');
        assert(!source.includes('NPAY_REGION_OPERATION'), '예전 경로 설정 환경변수가 남아 있음');
    });

    await test('가짜 응답: 대상 코드만 고르고 최신 적용시작일을 쓴다', () => {
        const items = sampleItems();
        assert.deepStrictEqual(Object.keys(items).sort(), ['EB4410000', 'HE1200000', 'MX1220000']);
        assert.strictEqual(items.MX1220000.effectiveFrom, '20260101', '같은 코드면 더 늦은 적용시작일');
        assert.deepStrictEqual(items.MX1220000.regions['11'], { name: '서울', min: 55000, max: 330000, avg: 110500, median: 110000 });
        assert.strictEqual(items.MX1220000.regions['24'].name, '광주', 'API 는 광주를 따로 준다');
        assert.strictEqual(items.MX1220000.regions['36'].name, '전남');
        assert.deepStrictEqual(items.MX1220000.national, { name: '전국', min: 22000, max: 330000, avg: 115500, median: 110000 });
        assert.strictEqual(items.MX1220000.officialName, codeMap.PR_RE04.publicName);
    });

    await test('가짜 응답: 0 으로만 채워진 지역은 비운다', () => {
        const items = sampleItems();
        assert.strictEqual(items.HE1200000.regions['29'], undefined, '세종은 0 으로만 채워져 비워야 함');
        assert.strictEqual(Object.keys(items.HE1200000.regions).length, 16);
    });

    await test('필드가 빠지면 실패한다(값을 바꾸지 않게)', () => {
        const broken = fixture('nonbenefit-region-sample.xml').replace(/<middAvgSl>[^<]*<\/middAvgSl>/, '');
        const { items } = lib.parseRegionalStatsXml(broken);
        assert.throws(() => lib.collectTargetItems(items, targets), /응답 필드가 예상과 다릅니다/);
    });

    await test('금액이 숫자가 아니면 실패한다', () => {
        const broken = fixture('nonbenefit-region-sample.xml').replace(/<prcMaxSl>[^<]*<\/prcMaxSl>/, '<prcMaxSl>abc</prcMaxSl>');
        const { items } = lib.parseRegionalStatsXml(broken);
        assert.throws(() => lib.collectTargetItems(items, targets), /숫자가 아닌 금액/);
    });

    await test('인증키 오류 응답이면 실패한다', () => {
        const { header } = lib.parseRegionalStatsXml(fixture('nonbenefit-gateway-error.xml'));
        assert.throws(() => lib.assertHeaderOk(header), /SERVICE_KEY_IS_NOT_REGISTERED_ERROR/);
    });

    await test('기존에 값이 있던 코드가 응답에서 빠지면 실패한다', () => {
        assert.throws(() => lib.assertNoLostItems(currentDoc, sampleItems()), /기존에 가격이 있던 코드가 응답에 없습니다/);
        lib.assertNoLostItems({ items: { MX1220000: {} } }, sampleItems());
    });

    await test('여러 쪽 받기: 가짜 fetch 로 경로·쪽 번호를 확인하고 주소를 출력하지 않는다', async () => {
        const realFetch = global.fetch;
        const seen = [];
        const xml = fixture('nonbenefit-region-sample.xml').replace('<totalCount>5</totalCount>', '<totalCount>7</totalCount>');
        global.fetch = async url => {
            seen.push({ path: url.pathname, pageNo: url.searchParams.get('pageNo'), hasKey: url.searchParams.get('ServiceKey') === 'TEST+KEY/=' });
            const body = seen.length === 1 ? xml : xml.replace(/<items>[\s\S]*<\/items>/, '<items><item><npayCd>ZZ1</npayCd></item><item><npayCd>ZZ2</npayCd></item></items>');
            return { ok: true, status: 200, text: async () => body };
        };
        try {
            const all = await lib.fetchAllItems('TEST+KEY/=', { numOfRows: 5 });
            assert.strictEqual(all.length, 7);
        } finally {
            global.fetch = realFetch;
        }
        assert.deepStrictEqual(seen.map(s => s.pageNo), ['1', '2']);
        assert(seen.every(s => s.path === '/B551182/nonPaymentDamtInfoService/getNonPaymentItemSidoCdList'));
        assert(seen.every(s => s.hasKey), '인증키는 한 번만 인코딩돼야 함');
    });

    await test('Encoding 키를 넣어도 한 번만 인코딩되도록 푼다', () => {
        const saved = process.env.DATA_GO_KR_SERVICE_KEY;
        process.env.DATA_GO_KR_SERVICE_KEY = 'TEST%2BKEY%2F%3D';
        try { assert.strictEqual(lib.readServiceKey(), 'TEST+KEY/='); } finally {
            if (saved === undefined) delete process.env.DATA_GO_KR_SERVICE_KEY; else process.env.DATA_GO_KR_SERVICE_KEY = saved;
        }
    });

    await test('값이 같으면 바뀌지 않은 것으로 본다', () => {
        assert(lib.sameItems(currentDoc, { ...currentDoc, fetchedAt: '2099-01-01' }));
        assert(!lib.sameItems(currentDoc, { ...currentDoc, items: sampleItems() }));
    });

    await test('빈 값을 <prcMaxKw/> 처럼 줄여 보내도 빈 칸으로 읽는다', () => {
        const xml = fixture('nonbenefit-region-sample.xml').replace(/<prcMaxKw>[^<]*<\/prcMaxKw>/g, '<prcMaxKw/>');
        const { items } = lib.parseRegionalStatsXml(xml);
        assert.strictEqual(items[0].prcMaxKw, '');
        lib.collectTargetItems(items, targets);
    });

    await test('자료 출처가 바뀌거나 적용시작일이 오래되면 PR 맨 위에 경고한다', () => {
        const warn = lib.sourceWarnings({ source: 'A', items: {} }, { source: 'B', items: { X: { effectiveFrom: '20190101' } } }, new Date('2026-12-01'));
        assert(warn.some(line => line.includes('자료 출처가 바뀌었습니다')));
        assert(warn.some(line => line.includes('X(20190101)')));
        assert.deepStrictEqual(lib.sourceWarnings({ source: 'A' }, { source: 'A', items: { X: { effectiveFrom: '20260101' } } }, new Date('2026-12-01')), []);
    });

    // 페이지 자동 갱신은 임시 폴더 사본에서 확인한다(실제 파일은 건드리지 않음).
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nonbenefit-pages-'));
    const copy = rel => {
        const to = path.join(tmp, 'frontend', rel);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(path.join(ROOT, 'frontend', rel), to);
    };
    ['knee-mri-cost.html', 'abdominal-ultrasound-cost.html', 'manual-therapy-cost.html', 'sitemap.xml', 'disclaimer.html', 'assets/js/script.js'].forEach(copy);
    const newItems = { ...currentDoc.items, ...sampleItems() };
    const newDoc = lib.buildPricesDocument({ items: newItems, fetchedAt: '2026-12-01', source: lib.API_SOURCE, sourceUrl: 'x', notes: [] });
    const read = rel => fs.readFileSync(path.join(tmp, 'frontend', rel), 'utf8');

    await test('현재 자료로 다시 그리면 페이지가 그대로다(자동 구역이 최신)', () => {
        const result = pages.updatePages({ oldDoc: currentDoc, newDoc: currentDoc, today: '2026-12-01', root: tmp, write: false });
        assert.deepStrictEqual(result.changedFiles, []);
        assert.deepStrictEqual(result.manualChecks, []);
    });

    let result;
    await test('공식값이 바뀌면 지역표·날짜·면책 고지·예비값이 같이 바뀐다', () => {
        result = pages.updatePages({ oldDoc: currentDoc, newDoc, today: '2026-12-01', root: tmp });
        const knee = read('knee-mri-cost.html');
        assert(knee.includes('<tr><td>서울</td><td>460,000원</td><td>230,000원~1,380,000원</td></tr>'), '무릎 MRI 서울 줄');
        assert(knee.includes('<tr><td>광주</td>'), 'API 는 광주를 따로 보여 줌');
        assert(!knee.includes('가격 제출 기관 수'), 'API 에는 기관 수가 없어 열을 뺌');
        assert(knee.includes('적용시작일 2026년 1월 1일, 2026년 12월 1일 조회'));
        assert(knee.includes('"dateModified":"2026-12-01"'));
        assert(/knee-mri-cost<\/loc>\s*<lastmod>2026-12-01/.test(read('sitemap.xml')));
        assert(/abdominal-ultrasound-cost<\/loc>\s*<lastmod>2026-12-01/.test(read('sitemap.xml')), '복부 초음파도 값이 바뀌어 날짜 갱신');
        assert(!/sedation-endoscopy-cost<\/loc>\s*<lastmod>2026-12-01/.test(read('sitemap.xml')), '공식값 없는 수면내시경 페이지는 그대로');
        assert(read('disclaimer.html').includes('비급여진료비정보조회서비스(공공데이터포털)의 지역별 중간값(참고용). 현재 데이터 파일의 조회일은 2026년 12월 1일입니다.'));
        const script = read('assets/js/script.js');
        assert(/nhisCode: "MX1220000",[\s\S]*?national: \{ median: 110000, min: 22000 \}/.test(script), '예비 전국값 갱신');
        assert(script.includes('조회일 2026-12-01'));
        for (const rel of ['knee-mri-cost.html', 'abdominal-ultrasound-cost.html', 'manual-therapy-cost.html']) {
            const html = read(rel);
            for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m[1]);
        }
    });

    await test('본문 문장 숫자가 달라지면 "수동 갱신 필요"로 알린다', () => {
        // 기대값은 현재 가격 파일에서 계산한다(월간 갱신 뒤에도 이 테스트가 그대로 통과하도록).
        const oldSeoul = currentDoc.items.HE1200000.regions['11'].median;
        if (oldSeoul !== 460000) {
            assert(result.manualChecks.some(line => line.includes('knee-mri-cost.html') && line.includes(`서울 중간값 ${won(oldSeoul)} → 460,000원`)));
        }
        if (currentDoc.source !== lib.API_SOURCE) {
            assert(result.manualChecks.some(line => line.includes('data-sources.html')), '출처 종류가 바뀌면 안내 문구 확인');
        }
    });

    await test('PR 본문 비교표에 항목별 전후 값이 들어간다', () => {
        const md = lib.renderSummaryMarkdown({ oldDoc: currentDoc, newDoc, pageResult: result });
        const before = currentDoc.items.MX1220000;
        const fmt = n => Number(n).toLocaleString('en-US');
        assert(md.includes(`| ${before.name} | MX1220000 | 20260101 | ${fmt(before.regions['11'].median)} → 110,000 | ${fmt(before.national.median)} → 110,000 |`));
        assert(md.includes('### 수동 갱신 필요'));
        assert(md.includes('- [ ] frontend/knee-mri-cost.html'));
        assert(!/ServiceKey|apis\.data\.go\.kr/.test(md), 'PR 본문에 요청 주소가 들어가면 안 됨');
    });

    fs.rmSync(tmp, { recursive: true, force: true });
    console.log(`\n비급여 자동 갱신(가짜 응답) 검사 ${passed}개 통과`);
})().catch(error => {
    console.error(error);
    process.exit(1);
});
