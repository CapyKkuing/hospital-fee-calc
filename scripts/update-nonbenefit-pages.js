#!/usr/bin/env node
/**
 * 비급여 공식값이 바뀌었을 때 안내 페이지·면책 고지·계산기 예비값을 같이 갱신한다.
 *
 * 자동으로 바꾸는 것
 *   - 안내 페이지의 <!-- nonbenefit-auto:코드:start --> ~ end 구역(지역표 + 출처 문장)
 *   - 바뀐 페이지의 dateModified, sitemap.xml lastmod
 *   - disclaimer.html 의 비급여 가격 출처·조회일 문장
 *   - script.js 의 예비 전국 중간값(지역 자료를 못 불러올 때만 쓰는 값)과 조회일
 *
 * 자동으로 못 바꾸는 것 (값이 바뀌면 manualChecks 로 알려 줌)
 *   - 본문·메타 설명·FAQ 문장 속 숫자(예: "서울 중간값 45만 원")
 *   - 자료 출처 종류가 바뀌었을 때 data-sources.html·index.html 안내 문구
 *
 * 사용법: node scripts/update-nonbenefit-pages.js <이전 가격 JSON> [--today YYYY-MM-DD]
 *   (보통은 fetch-nonbenefit-prices.js --apply 가 자동으로 부른다)
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FRONTEND = path.join(ROOT, 'frontend');

// 자동 갱신 대상 안내 페이지. facts 는 본문 문장에 들어 있는 숫자(바뀌면 수동 확인 필요).
const PAGES = [
    {
        file: 'knee-mri-cost.html',
        code: 'HE1200000',
        label: '슬관절 MRI 일반',
        noteSuffix: ' 범위는 해당 지역 의료기관의 최저~최고 가격입니다.',
        facts: item => ({
            '서울 중간값': region(item, '11').median,
            '서울 최저값': region(item, '11').min,
            '서울 최고값': region(item, '11').max,
            '서울 외 시도 중간값 최저': otherMedians(item, '11').min,
            '서울 외 시도 중간값 최고': otherMedians(item, '11').max,
            '전국 최저값': (item.national || {}).min,
            '전국 최고값': (item.national || {}).max
        })
    },
    {
        file: 'abdominal-ultrasound-cost.html',
        code: 'EB4410000',
        label: '상복부 초음파 일반',
        noteSuffix: ' 예약 전 해당 병원에 확인하세요.',
        facts: item => ({
            '서울 중간값': region(item, '11').median,
            '경기 중간값': region(item, '31').median,
            '시도별 중간값 최저': otherMedians(item, null).min,
            '시도별 중간값 최고': otherMedians(item, null).max
        })
    },
    {
        file: 'manual-therapy-cost.html',
        code: 'MX1220000',
        label: '도수치료',
        noteSuffix: '',
        facts: item => ({
            '전국 평균(본문 "1회 평균 약 11만 원")': (item.national || {}).avg
        })
    },
    // 2026-12-01 추가한 항목별 안내 페이지 (본문 숫자는 standardFacts 로 감시)
    { file: 'shoulder-mri-cost.html', code: 'HE1150000', label: '견관절 MRI 일반', noteSuffix: ' 범위는 해당 지역 의료기관의 최저~최고 가격입니다.', facts: item => standardFacts(item) },
    { file: 'lumbar-mri-cost.html', code: 'HE1110000', label: '요천추 MRI 일반', noteSuffix: ' 범위는 해당 지역 의료기관의 최저~최고 가격입니다.', facts: item => standardFacts(item) },
    { file: 'cervical-mri-cost.html', code: 'HE1090000', label: '경추 MRI 일반', noteSuffix: ' 범위는 해당 지역 의료기관의 최저~최고 가격입니다.', facts: item => standardFacts(item) },
    { file: 'brain-mri-cost.html', code: 'HE1010001', label: '뇌 MRI 일반', noteSuffix: ' 범위는 해당 지역 의료기관의 최저~최고 가격입니다.', facts: item => standardFacts(item) },
    { file: 'brain-mri-cost.html', code: 'HE2010001', label: '뇌 MRI 조영제 주입 전·후', noteSuffix: ' 범위는 해당 지역 의료기관의 최저~최고 가격입니다.', facts: item => standardFacts(item) },
    { file: 'hip-mri-cost.html', code: 'HE1180000', label: '고관절 MRI 일반', noteSuffix: ' 범위는 해당 지역 의료기관의 최저~최고 가격입니다.', facts: item => standardFacts(item) },
    { file: 'ankle-mri-cost.html', code: 'HE1210000', label: '발목관절 MRI 일반', noteSuffix: ' 범위는 해당 지역 의료기관의 최저~최고 가격입니다.', facts: item => standardFacts(item) },
    { file: 'heart-ultrasound-cost.html', code: 'EB4320000', label: '경흉부 심초음파 일반', noteSuffix: ' 예약 전 해당 병원에 확인하세요.', facts: item => standardFacts(item) },
    { file: 'breast-ultrasound-cost.html', code: 'EB4210000', label: '유방·액와부 초음파 일반', noteSuffix: ' 예약 전 해당 병원에 확인하세요.', facts: item => standardFacts(item) },
    // 지역표 자동 구역은 없고 본문 숫자만 있는 페이지
    { file: 'er-mri-cost.html', code: 'HE1010001', factsOnly: true, facts: item => standardFacts(item) },
    { file: 'er-mri-cost.html', code: 'HE2010001', factsOnly: true, facts: item => standardFacts(item) }
];

/** 항목별 안내 페이지 본문·메타·FAQ 에 쓰는 숫자 */
function standardFacts(item) {
    return {
        '서울 중간값': region(item, '11').median,
        '전국 중간값': (item.national || {}).median,
        '전국 최저값': (item.national || {}).min,
        '전국 최고값': (item.national || {}).max,
        '시도별 중간값 최저': otherMedians(item, null).min,
        '시도별 중간값 최고': otherMedians(item, null).max
    };
}

// script.js 예비값에 들어 있는 코드
const FALLBACK_CODES = ['MX1220000', 'HE1200000', 'HE1150000'];

function region(item, key) {
    return (item && item.regions && item.regions[key]) || {};
}

function otherMedians(item, excludeKey) {
    const values = Object.entries((item && item.regions) || {})
        .filter(([key, row]) => key !== excludeKey && Number.isFinite(row.median))
        .map(([, row]) => row.median);
    return values.length ? { min: Math.min(...values), max: Math.max(...values) } : {};
}

const won = n => Number(n).toLocaleString('en-US') + '원';

function escapeHtml(text) {
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** 2026-11-23 → 2026년 11월 23일 */
function koreanDate(isoDate) {
    const m = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(String(isoDate || ''));
    if (!m) return String(isoDate || '');
    return `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일`;
}

/** 지역표 + 출처 문장 (자동 갱신 구역 안쪽) */
function renderPriceBlock(doc, page, indent = '                ') {
    const item = doc.items[page.code];
    if (!item) return null;
    const rows = Object.values(item.regions)
        .sort((a, b) => b.median - a.median || a.name.localeCompare(b.name, 'ko'));
    const withCount = rows.length > 0 && rows.every(r => Number.isFinite(r.count));
    const head = '<thead><tr><th scope="col">지역</th><th scope="col">중간값</th><th scope="col">범위(최저~최고)</th>'
        + (withCount ? '<th scope="col">가격 제출 기관 수</th>' : '') + '</tr></thead>';
    const priceRows = rows.map(r => `${indent}            <tr><td>${escapeHtml(r.name)}</td><td>${won(r.median)}</td><td>${won(r.min)}~${won(r.max)}</td>`
        + (withCount ? `<td>${r.count}곳</td>` : '') + '</tr>');
    // 이번 응답에서 자료가 없는 지역은 줄을 지우지 않고 "자료 없음"으로 남긴다.
    const emptyRows = Object.entries(item.missingRegions || {})
        .filter(([key]) => !item.regions[key])
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, name]) => `${indent}            <tr><td>${escapeHtml(name)}</td><td>자료 없음</td><td>-</td>` + (withCount ? '<td>-</td>' : '') + '</tr>');
    const body = [...priceRows, ...emptyRows].join('\n');
    const merged = rows.some(r => r.name.includes('합산')) ? ' 심평원 공개 화면은 광주와 전남을 합산해 제공합니다.' : '';
    const std = item.effectiveFrom ? `, 적용시작일 ${koreanDate(item.effectiveFrom)}` : '';
    const note = `출처: ${escapeHtml(doc.source)}, ${escapeHtml(page.label)}(${page.code})${std}, ${koreanDate(doc.fetchedAt)} 조회.`
        + ` 심평원 공개자료 기준 지역별 중간값(참고용)이며 병원마다 다를 수 있습니다.${merged}${page.noteSuffix}`;
    return [
        `${indent}<div class="table-wrap">`,
        `${indent}    <table>`,
        `${indent}        ${head}`,
        `${indent}        <tbody>`,
        body,
        `${indent}        </tbody>`,
        `${indent}    </table>`,
        `${indent}</div>`,
        `${indent}<p class="table-note">${note}</p>`
    ].join('\n');
}

function replaceAutoBlock(html, page, doc) {
    const re = new RegExp(`(( *)<!-- nonbenefit-auto:${page.code}:start[^>]*-->\\n)[\\s\\S]*?(\\n *<!-- nonbenefit-auto:${page.code}:end -->)`);
    const m = html.match(re);
    if (!m) throw new Error(`${page.file}: 자동 갱신 구역(nonbenefit-auto:${page.code})을 찾지 못했습니다.`);
    const block = renderPriceBlock(doc, page, m[2]);
    if (!block) throw new Error(`${page.file}: 가격 자료에 ${page.code} 가 없습니다.`);
    return html.replace(re, (all, start, ind, end) => start + block + end);
}

function sourceDescription(doc) {
    if (/공공데이터포털/.test(doc.source)) return '건강보험심사평가원 비급여진료비정보조회서비스(공공데이터포털)';
    const year = (/(\d{4})년 공개자료/.exec(doc.source) || [])[1];
    return `건강보험심사평가원 비급여 진료비용 공개자료${year ? `(${year}년 공개)` : ''}`;
}

/**
 * 페이지들을 새 자료에 맞춘다.
 * @returns {{changedFiles: string[], manualChecks: string[]}}
 */
function updatePages({ oldDoc, newDoc, today, root = ROOT, write = true }) {
    const fe = rel => path.join(root, 'frontend', rel);
    const changedFiles = [];
    const manualChecks = [];
    const crlf = {};
    // Windows 작업본(CRLF)과 GitHub(LF) 어디서든 같게 동작하도록 LF 로 읽고, 원래 줄바꿈으로 쓴다.
    const load = rel => {
        const raw = fs.readFileSync(fe(rel), 'utf8');
        crlf[rel] = raw.includes('\r\n');
        return raw.replace(/\r\n/g, '\n');
    };
    const save = (rel, before, after) => {
        if (before === after) return false;
        if (write) fs.writeFileSync(fe(rel), crlf[rel] ? after.replace(/\n/g, '\r\n') : after, 'utf8');
        changedFiles.push('frontend/' + rel);
        return true;
    };

    const changedSlugs = [];
    for (const page of PAGES) {
        const before = load(page.file);
        let after = page.factsOnly ? before : replaceAutoBlock(before, page, newDoc);
        if (after !== before) {
            // 자동 구역 밖(FAQ·구조화 데이터)의 "…조회" 날짜도 새 조회일로 바꾼다.
            const oldDate = koreanDate(oldDoc.fetchedAt) + ' 조회';
            if (oldDoc.fetchedAt && oldDoc.fetchedAt !== newDoc.fetchedAt) after = after.split(oldDate).join(koreanDate(newDoc.fetchedAt) + ' 조회');
            after = after.replace(/"dateModified":"\d{4}-\d{2}-\d{2}"/, `"dateModified":"${today}"`);
            changedSlugs.push(page.file.replace(/\.html$/, ''));
        }
        save(page.file, before, after);

        // 본문 문장 속 숫자는 자동으로 못 바꾸므로 달라졌으면 알린다.
        const oldFacts = page.facts(oldDoc.items[page.code] || {});
        const newFacts = page.facts(newDoc.items[page.code] || {});
        const diffs = Object.keys(newFacts)
            .filter(k => oldFacts[k] !== newFacts[k])
            .map(k => `${k} ${oldFacts[k] === undefined ? '없음' : won(oldFacts[k])} → ${newFacts[k] === undefined ? '없음' : won(newFacts[k])}`);
        if (diffs.length) manualChecks.push(`frontend/${page.file} (${page.code}) 본문·메타 설명·FAQ 문장 숫자 수동 갱신 필요: ${diffs.join(', ')}`);
    }

    if (changedSlugs.length) {
        const before = load('sitemap.xml');
        let after = before;
        for (const slug of changedSlugs) {
            const re = new RegExp(`(<loc>[^<]*/${slug}</loc>\\s*<lastmod>)\\d{4}-\\d{2}-\\d{2}`);
            after = after.replace(re, `$1${today}`);
        }
        save('sitemap.xml', before, after);
    }

    // 면책 고지
    {
        const before = load('disclaimer.html');
        const re = /<li><strong>비급여 가격:<\/strong>[^<]*<\/li>/;
        if (!re.test(before)) manualChecks.push('frontend/disclaimer.html 비급여 가격 문장을 찾지 못함: 수동 갱신 필요');
        const after = before.replace(re, `<li><strong>비급여 가격:</strong> ${sourceDescription(newDoc)}의 지역별 중간값(참고용). 현재 데이터 파일의 조회일은 ${koreanDate(newDoc.fetchedAt)}입니다.</li>`);
        save('disclaimer.html', before, after);
    }

    // 계산기 예비 전국값
    {
        const rel = 'assets/js/script.js';
        const before = load(rel);
        let after = before;
        for (const code of FALLBACK_CODES) {
            const nat = (newDoc.items[code] || {}).national;
            const re = new RegExp(`(nhisCode: "${code}",[\\s\\S]*?national: \\{ median: )\\d+(, min: )\\d+( \\})`);
            if (!re.test(after)) { manualChecks.push(`frontend/${rel} 예비값 ${code} 위치를 찾지 못함: 수동 갱신 필요`); continue; }
            if (!nat || !Number.isFinite(nat.median) || !Number.isFinite(nat.min)) {
                manualChecks.push(`frontend/${rel} 예비값 ${code}: 새 자료에 전국값이 없어 그대로 둠(수동 확인 필요)`);
                continue;
            }
            after = after.replace(re, `$1${nat.median}$2${nat.min}$3`);
        }
        after = after
            .replace(/(\/\/ 지역별 자료를 못 불러왔을 때만 쓰는 전국 중간값 \().*(\))/, `$1${sourceDescription(newDoc)}, ${newDoc.fetchedAt} 조회$2`)
            .replace(/(reference: "심평원 공개자료 기준 전국 중간값\(참고용\), 조회일 )\d{4}-\d{2}-\d{2}/, `$1${newDoc.fetchedAt}`);
        save(rel, before, after);
    }

    if (oldDoc.source !== newDoc.source) {
        manualChecks.push('자료 출처 종류가 바뀜(' + oldDoc.source + ' → ' + newDoc.source + '): frontend/data-sources.html·index.html 출처 안내 문구 수동 확인 필요');
    }
    return { changedFiles: [...new Set(changedFiles)], manualChecks };
}

module.exports = { PAGES, FALLBACK_CODES, renderPriceBlock, replaceAutoBlock, updatePages, koreanDate, sourceDescription };

if (require.main === module) {
    const oldPath = process.argv[2];
    const todayArg = process.argv.indexOf('--today');
    if (!oldPath) {
        console.error('사용법: node scripts/update-nonbenefit-pages.js <이전 가격 JSON> [--today YYYY-MM-DD]');
        process.exit(2);
    }
    const oldDoc = JSON.parse(fs.readFileSync(oldPath, 'utf8'));
    const newDoc = JSON.parse(fs.readFileSync(path.join(FRONTEND, 'assets', 'data', 'nonbenefit_region_prices.json'), 'utf8'));
    const today = todayArg > 0 ? process.argv[todayArg + 1] : new Date().toISOString().slice(0, 10);
    const result = updatePages({ oldDoc, newDoc, today });
    console.log('바뀐 파일: ' + (result.changedFiles.join(', ') || '없음'));
    for (const line of result.manualChecks) console.log('수동 확인: ' + line);
}
