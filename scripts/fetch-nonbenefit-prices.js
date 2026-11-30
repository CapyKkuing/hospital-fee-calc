#!/usr/bin/env node
/**
 * 비급여 지역별 가격 수집 스크립트
 *
 * 공공데이터포털 "건강보험심사평가원_비급여진료비정보조회서비스"(data.go.kr/data/15001700)의
 * "7. 비급여진료비용지역별정보" 기능에서 지역별 최소·최대·평균·중간 비용을 받아
 * frontend/assets/data/nonbenefit_region_prices.json 과 frontend/assets/js/nonbenefit_data.js 를 만든다.
 *
 * 받을 항목은 frontend/assets/data/nonbenefit_code_map.json 에서
 * match 가 exact/similar 이고 publicCode 가 있는 코드만 고른다.
 *
 * 비밀값 규칙
 *   - 인증키는 환경변수 DATA_GO_KR_SERVICE_KEY 에서만 읽는다. 코드·명령줄 인자에 넣지 않는다.
 *   - 요청 주소에는 인증키가 들어가므로 화면·로그에 주소를 출력하지 않는다.
 *
 * 필요한 환경변수
 *   DATA_GO_KR_SERVICE_KEY   공공데이터포털 활용신청 후 받은 인증키(Decoding 키 권장, Encoding 키도 자동 처리)
 *
 * 요청 주소: https://apis.data.go.kr/B551182/nonPaymentDamtInfoService/getNonPaymentItemSidoCdList
 *   (data.go.kr 15001700 상세 화면 > "비급여진료비용지역별정보" 기능의 요청주소, 2026-11-30 확인)
 *   요청변수는 ServiceKey·pageNo·numOfRows 뿐이라 코드로 거를 수 없어 전체를 쪽 단위로 받아 고른다.
 *
 * 사용법
 *   node scripts/fetch-nonbenefit-prices.js            → data/nonbenefit-review/ 에 검토용 파일만 저장
 *   node scripts/fetch-nonbenefit-prices.js --apply    → 값이 바뀌었을 때만 화면용 파일·안내 페이지를 교체
 *       --summary <파일>                               → 전후 비교표(마크다운)를 이 파일에 저장 (PR 본문용)
 *
 * 응답 필드 이름(같은 화면의 출력결과 표):
 *   npayCd, npayKorNm, stdDate, prcMinAll/prcMaxAll/prcAvgAll/middAvgAll,
 *   지역별: prcMin{접미사}, prcMax{접미사}, prcAvg{접미사}, middAvg{접미사}
 * 대상 항목에 이 필드 중 하나라도 없거나 숫자가 아니면 실패로 끝내고 파일을 바꾸지 않는다.
 * API 는 자료가 없는 지역을 0 으로 채우므로, 최대·평균·중간이 모두 0 인 지역은 비워 둔다.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PRICES_JSON = path.join(ROOT, 'frontend', 'assets', 'data', 'nonbenefit_region_prices.json');
const CODE_MAP_JSON = path.join(ROOT, 'frontend', 'assets', 'data', 'nonbenefit_code_map.json');
const DATA_JS = path.join(ROOT, 'frontend', 'assets', 'js', 'nonbenefit_data.js');
const REVIEW_DIR = path.join(ROOT, 'data', 'nonbenefit-review');
const API_BASE = 'https://apis.data.go.kr/B551182/nonPaymentDamtInfoService';

// 앱이 쓰는 지역 키(브라우저에 저장된 선택값과 맞추기 위해 기존 키를 유지).
const REGIONS = [
    { key: '11', name: '서울', apiSuffix: 'Sl' },
    { key: '21', name: '부산', apiSuffix: 'Ps' },
    { key: '22', name: '대구', apiSuffix: 'Tg' },
    { key: '23', name: '인천', apiSuffix: 'Ich' },
    { key: '24', name: '광주', apiSuffix: 'Kw' },
    { key: '25', name: '대전', apiSuffix: 'Dj' },
    { key: '26', name: '울산', apiSuffix: 'Usn' },
    { key: '29', name: '세종', apiSuffix: 'Sj' },
    { key: '31', name: '경기', apiSuffix: 'Kyg' },
    { key: '32', name: '강원', apiSuffix: 'Kaw' },
    { key: '33', name: '충북', apiSuffix: 'Ccb' },
    { key: '34', name: '충남', apiSuffix: 'Ccn' },
    { key: '35', name: '전북', apiSuffix: 'Clb' },
    { key: '36', name: '전남', apiSuffix: 'Cln' },
    { key: '37', name: '경북', apiSuffix: 'Ksb' },
    { key: '38', name: '경남', apiSuffix: 'Ksn' },
    { key: '39', name: '제주', apiSuffix: 'Chj' }
];

const PUBLIC_WORDING = '심평원 공개자료 기준 지역별 중간값(참고용)';

/** "  1,234 " 같은 문자열을 숫자로. 빈 값이면 null. */
function toAmount(value) {
    if (value === null || value === undefined) return null;
    const text = String(value).replace(/[\s,원]/g, '');
    if (text === '' || text === '-') return null;
    const number = Number(text);
    return Number.isFinite(number) ? number : null;
}

/** 최소·최대·평균·중간 값 묶음을 만든다. 값이 없으면 칸을 비운다(가짜 숫자 금지). */
function buildStats({ name, min, max, avg, median, count }) {
    const stats = { name };
    const fields = { min, max, avg, median };
    for (const [field, raw] of Object.entries(fields)) {
        const amount = toAmount(raw);
        if (amount !== null) stats[field] = amount;
    }
    if (Number.isFinite(count)) stats.count = count;
    if (!Number.isFinite(stats.median) && !Number.isFinite(stats.avg)) return null;
    return stats;
}

/** 코드 표에서 가격을 받을 코드 목록을 고른다. */
function selectTargetCodes(codeMap) {
    const codes = new Map();
    for (const entry of Object.values(codeMap)) {
        if (!entry || !entry.publicCode) continue;
        if (entry.match !== 'exact' && entry.match !== 'similar') continue;
        if (!codes.has(entry.publicCode)) codes.set(entry.publicCode, entry.publicName || entry.publicCode);
    }
    return codes;
}

function renderDataJs(pricesDocument, codeMap) {
    const prices = JSON.stringify(pricesDocument, null, 2);
    const map = JSON.stringify(codeMap, null, 2);
    return '﻿window.NONBENEFIT_REGION_PRICES = ' + prices + '\n;\n'
        + 'window.NONBENEFIT_CODE_MAP = ' + map + '\n;\n';
}

function writeOutputs(pricesDocument, codeMap, { pricesPath = PRICES_JSON, codeMapPath = CODE_MAP_JSON, dataJsPath = DATA_JS } = {}) {
    fs.writeFileSync(pricesPath, JSON.stringify(pricesDocument, null, 2) + '\n', 'utf8');
    if (codeMapPath) fs.writeFileSync(codeMapPath, JSON.stringify(codeMap, null, 2) + '\n', 'utf8');
    fs.writeFileSync(dataJsPath, renderDataJs(pricesDocument, codeMap), 'utf8');
}

// ---------- data.go.kr 응답 처리 ----------

const API_OPERATION = 'getNonPaymentItemSidoCdList';
const API_SOURCE = '건강보험심사평가원_비급여진료비정보조회서비스 > 비급여진료비용지역별정보 (공공데이터포털)';
const API_SOURCE_URL = 'https://www.data.go.kr/data/15001700/openapi.do';

function decodeXml(text) {
    return text
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
        .trim();
}

function readTag(xml, tag) {
    const match = xml.match(new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>'));
    return match ? decodeXml(match[1]) : null;
}

/** 지역별정보 XML 한 페이지를 { header, items[] } 로 바꾼다. */
function parseRegionalStatsXml(xml) {
    const header = {
        resultCode: readTag(xml, 'resultCode'),
        resultMsg: readTag(xml, 'resultMsg'),
        totalCount: toAmount(readTag(xml, 'totalCount')),
        // 인증키 오류 등 게이트웨이 오류 응답(OpenAPI_ServiceResponse)
        authMsg: readTag(xml, 'returnAuthMsg'),
        reasonCode: readTag(xml, 'returnReasonCode')
    };
    const items = [];
    const itemPattern = /<item>([\s\S]*?)<\/item>/g;
    let match;
    while ((match = itemPattern.exec(xml)) !== null) {
        // 빈 값을 <prcMaxSl/> 처럼 줄여 보내도 "빈 칸"으로 읽는다.
        const body = match[1].replace(/<([A-Za-z0-9_]+)\s*\/>/g, '<$1></$1>');
        const fields = {};
        const fieldPattern = /<([A-Za-z0-9_]+)>([\s\S]*?)<\/\1>/g;
        let field;
        while ((field = fieldPattern.exec(body)) !== null) fields[field[1]] = decodeXml(field[2]);
        items.push(fields);
    }
    return { header, items };
}

/** 응답 한 쪽이 정상인지 확인. 아니면 오류(값을 바꾸지 않게). */
function assertHeaderOk(header) {
    if (header.authMsg || header.reasonCode) {
        throw new Error('API 게이트웨이 오류: ' + (header.authMsg || '') + ' (코드 ' + (header.reasonCode || '?') + ')');
    }
    if (header.resultCode === null) throw new Error('응답에 resultCode 가 없습니다. 응답 형식이 예상과 다릅니다.');
    if (header.resultCode !== '00') throw new Error('API 오류 코드 ' + header.resultCode + ': ' + (header.resultMsg || ''));
}

const PRICE_PREFIXES = ['prcMin', 'prcMax', 'prcAvg', 'middAvg'];
const BASE_FIELDS = ['npayCd', 'npayKorNm', 'stdDate', 'prcMinAll', 'prcMaxAll', 'prcAvgAll', 'middAvgAll'];

/** 응답 항목의 필드 전체 목록(공식 화면의 출력결과 표 기준) */
function requiredFields() {
    const list = [...BASE_FIELDS];
    for (const region of REGIONS) {
        for (const prefix of PRICE_PREFIXES) list.push(prefix + region.apiSuffix);
    }
    return list;
}

/**
 * 대상 항목 1개의 필드를 검사한다.
 * - 기본 필드(코드·이름·적용시작일·전체 4개)가 없으면 실패
 * - 한 지역의 4개 필드가 통째로 없으면 "그 지역 자료 없음" (absentRegions 로 돌려줌)
 * - 한 지역의 4개 중 일부만 없으면 실패
 * - 표에 없는 지역 금액 필드(예: 새 지역 접미사)가 있으면 실패: 지역 이름이 바뀐 것일 수 있어 조용히 버리지 않는다
 * - 금액이 숫자가 아니면 실패
 */
function validateApiFields(fields) {
    const code = fields.npayCd || '코드 없음';
    const missingBase = BASE_FIELDS.filter(name => !(name in fields));
    if (missingBase.length) throw new Error('응답 필드가 예상과 다릅니다(' + code + '): 없는 기본 필드 ' + missingBase.join(', '));

    const absentRegions = [];
    const partial = [];
    for (const region of REGIONS) {
        const names = PRICE_PREFIXES.map(prefix => prefix + region.apiSuffix);
        const present = names.filter(name => name in fields);
        if (present.length === 0) absentRegions.push(region.key);
        else if (present.length < names.length) partial.push(region.name + '(' + names.filter(name => !(name in fields)).join(', ') + ')');
    }
    if (partial.length) throw new Error('응답 필드가 예상과 다릅니다(' + code + '): 지역 필드 일부만 있음 ' + partial.join(' / '));

    const known = new Set(requiredFields());
    const unknown = Object.keys(fields).filter(name => /^(prcMin|prcMax|prcAvg|middAvg)/.test(name) && !known.has(name));
    if (unknown.length) {
        throw new Error('응답에 모르는 지역 금액 필드가 있습니다(' + code + '): ' + unknown.join(', ')
            + (absentRegions.length ? ' / 대신 빠진 지역: ' + absentRegions.map(key => REGIONS.find(r => r.key === key).name).join(', ') : '')
            + '. 지역 접미사 표(REGIONS)를 확인하세요.');
    }

    const badNumbers = requiredFields()
        .filter(name => /^(prc|midd)/.test(name) && name in fields)
        .filter(name => fields[name] !== '' && toAmount(fields[name]) === null);
    if (badNumbers.length) throw new Error('숫자가 아닌 금액 필드(' + code + '): ' + badNumbers.slice(0, 8).join(', '));
    if (!/^\d{8}$/.test(fields.stdDate)) throw new Error('stdDate 형식이 예상과 다릅니다(' + code + '): ' + fields.stdDate);
    return { absentRegions };
}

/** 최소 ≤ 평균·중간 ≤ 최대 인지 확인 */
function assertStatsConsistent(code, key, stats) {
    for (const field of ['avg', 'median']) {
        if (!Number.isFinite(stats[field])) continue;
        if (Number.isFinite(stats.min) && stats.min > stats[field]) throw new Error(`${code}/${key}: 최소값이 ${field} 보다 큼`);
        if (Number.isFinite(stats.max) && stats[field] > stats.max) throw new Error(`${code}/${key}: ${field} 가 최대값보다 큼`);
    }
}

/** API 는 자료 없는 지역을 0 으로 채운다. 최대·평균·중간이 모두 0 이면 자료 없음으로 본다. */
function isEmptyRegion(raw) {
    return ['max', 'avg', 'median'].every(field => {
        const amount = toAmount(raw[field]);
        return amount === null || amount === 0;
    });
}

/** API 항목 1개를 앱 형식으로 바꾼다. 필수 필드가 없으면 오류. */
function convertApiItem(fields, fallbackName) {
    if (!fields.npayCd) throw new Error('응답에 npayCd 필드가 없습니다. API 응답 형식을 확인하세요.');
    const regions = {};
    const missingRegions = {};
    for (const region of REGIONS) {
        const s = region.apiSuffix;
        const raw = { min: fields['prcMin' + s], max: fields['prcMax' + s], avg: fields['prcAvg' + s], median: fields['middAvg' + s] };
        // 필드가 통째로 없거나(응답에서 빠짐) 0 으로만 채워진 지역 = 자료 없음
        if (isEmptyRegion(raw)) { missingRegions[region.key] = region.name; continue; }
        const stats = buildStats({ name: region.name, ...raw });
        if (stats) {
            assertStatsConsistent(fields.npayCd, region.key, stats);
            regions[region.key] = stats;
        }
    }
    const nationalRaw = { min: fields.prcMinAll, max: fields.prcMaxAll, avg: fields.prcAvgAll, median: fields.middAvgAll };
    const national = isEmptyRegion(nationalRaw) ? null : buildStats({ name: '전국', ...nationalRaw });
    if (!national) throw new Error(fields.npayCd + ': 전국(All) 값이 비어 있습니다. 응답을 확인하세요.');
    if (national) assertStatsConsistent(fields.npayCd, 'national', national);
    // officialName 은 코드 표의 publicName 과 같아야 한다(테스트가 확인).
    const item = { name: fields.npayKorNm || fallbackName, officialName: fallbackName, regions };
    if (fields.stdDate) item.effectiveFrom = fields.stdDate;
    if (national) item.national = national;
    // 자료가 없는 지역(키 → 이름). 안내 페이지 표에 "자료 없음" 줄로 남긴다.
    if (Object.keys(missingRegions).length) item.missingRegions = missingRegions;
    return item;
}

/**
 * 여러 쪽의 응답 항목에서 대상 코드만 골라 변환한다.
 * 같은 코드가 여러 번 나오면 적용시작일(stdDate)이 가장 늦은 것을 쓴다.
 */
function collectTargetItems(apiItems, targets) {
    const latest = {};
    for (const fields of apiItems) {
        // 수집 대상이 아닌 코드는 형식이 달라도 검사하지 않는다.
        if (!targets.has(fields.npayCd)) continue;
        validateApiFields(fields);
        const prev = latest[fields.npayCd];
        if (!prev || fields.stdDate > prev.stdDate) latest[fields.npayCd] = fields;
    }
    const items = {};
    for (const [code, fields] of Object.entries(latest)) {
        const item = convertApiItem(fields, targets.get(code));
        if (Object.keys(item.regions).length === 0) throw new Error(code + ': 지역 값이 하나도 없습니다. 응답을 확인하세요.');
        items[code] = item;
    }
    return items;
}

/**
 * 새로 받은 항목이 기존 화면값을 지울 수 없게 막는다.
 * 기존 가격 파일에 있던 코드가 응답에 없으면 실패.
 */
function assertNoLostItems(oldDoc, newItems) {
    const lost = Object.keys((oldDoc && oldDoc.items) || {}).filter(code => !newItems[code]);
    if (lost.length) throw new Error('기존에 가격이 있던 코드가 응답에 없습니다: ' + lost.join(', ') + ' (값을 바꾸지 않음)');
}

function buildPricesDocument({ items, fetchedAt, source, sourceUrl, notes }) {
    return {
        source,
        sourceUrl,
        fetchedAt,
        wording: PUBLIC_WORDING,
        notes,
        items
    };
}

/** fetchedAt·notes 처럼 매번 바뀌는 칸을 빼고 값이 같은지 본다. */
function sameItems(oldDoc, newDoc) {
    return JSON.stringify((oldDoc && oldDoc.items) || {}) === JSON.stringify(newDoc.items) && oldDoc.source === newDoc.source;
}

/** 지난 자료에 있던 지역 중 이번에 빈 지역 ("코드 지역명" 목록) */
function lostRegions(oldDoc, newDoc) {
    const out = [];
    for (const [code, before] of Object.entries((oldDoc && oldDoc.items) || {})) {
        const after = (newDoc.items || {})[code];
        if (!after) continue;
        for (const [key, row] of Object.entries(before.regions || {})) {
            if (!(after.regions || {})[key]) out.push(code + ' ' + row.name);
        }
    }
    return out;
}

/** 사람이 꼭 봐야 할 경고 (PR 본문 맨 위) */
function sourceWarnings(oldDoc, newDoc, now = new Date()) {
    const lines = [];
    if (oldDoc.source !== newDoc.source) {
        lines.push('> **⚠️ 자료 출처가 바뀌었습니다.** 이전: ' + oldDoc.source + ' / 이번: ' + newDoc.source + '.');
        lines.push('> 두 자료의 대상 기관 범위(예: API 는 병원급 이상)와 기준 시점이 다를 수 있습니다. 합치기 전에 사람이 숫자를 심평원 화면과 비교해 주세요.');
        lines.push('');
    }
    const allItems = Object.values(newDoc.items || {});
    const everywhereAbsent = REGIONS.filter(region => allItems.length > 1 && allItems.every(item => !(item.regions || {})[region.key]));
    if (everywhereAbsent.length) {
        lines.push('> **⚠️ 모든 항목에서 자료가 없는 지역:** ' + everywhereAbsent.map(r => r.name).join(', ')
            + '. 심평원이 지역을 합쳐 제공하는지(예: 심평원 웹의 "전남광주") 확인해 주세요. 합쳐진 값이 다른 지역 이름으로 들어 있을 수 있습니다.');
        lines.push('');
    }
    const lost = lostRegions(oldDoc, newDoc);
    if (lost.length) {
        lines.push('> **⚠️ 지난번에 값이 있던 지역이 이번 응답에서 비었습니다:** ' + lost.join(', ') + '. 안내 페이지 표에는 "자료 없음"으로 남깁니다. 심평원 화면에서 확인해 주세요.');
        lines.push('');
    }
    const cutoff = String(now.getUTCFullYear() - 2) + String(now.getUTCMonth() + 1).padStart(2, '0') + '01';
    const old = Object.entries(newDoc.items).filter(([, item]) => item.effectiveFrom && item.effectiveFrom < cutoff).map(([code, item]) => code + '(' + item.effectiveFrom + ')');
    if (old.length) {
        lines.push('> **⚠️ 적용시작일이 2년보다 오래된 항목:** ' + old.join(', ') + '. 최신 자료가 맞는지 확인해 주세요.');
        lines.push('');
    }
    return lines;
}

const fmt = n => (Number.isFinite(n) ? Number(n).toLocaleString('en-US') : '없음');

/** PR 본문용 전후 비교표 */
function renderSummaryMarkdown({ oldDoc, newDoc, pageResult }) {
    const codes = [...new Set([...Object.keys(oldDoc.items || {}), ...Object.keys(newDoc.items)])].sort();
    const lines = [
        '## 비급여 지역별 가격 월간 갱신',
        '',
        `- 자료: ${newDoc.source}`,
        `- 조회일: ${oldDoc.fetchedAt || '없음'} → ${newDoc.fetchedAt}`,
        '- 값은 심평원 공개자료 기준 지역별 중간값(참고용)이며 병원마다 다를 수 있음',
        '',
        ...sourceWarnings(oldDoc, newDoc),
        '| 항목 | 코드 | 적용시작일 | 서울 중간값 (전 → 후) | 전국 중간값 (전 → 후) | 값이 바뀐 지역 수 |',
        '|---|---|---|---|---|---|'
    ];
    for (const code of codes) {
        const before = (oldDoc.items || {})[code] || { regions: {} };
        const after = newDoc.items[code] || { regions: {} };
        const keys = new Set([...Object.keys(before.regions || {}), ...Object.keys(after.regions || {})]);
        const changed = [...keys].filter(k => JSON.stringify((before.regions || {})[k]) !== JSON.stringify((after.regions || {})[k])).length;
        const name = before.name || after.name || code;
        const seoul = `${fmt(((before.regions || {})['11'] || {}).median)} → ${fmt(((after.regions || {})['11'] || {}).median)}`;
        const nat = `${fmt((before.national || {}).median)} → ${fmt((after.national || {}).median)}`;
        lines.push(`| ${name} | ${code} | ${after.effectiveFrom || '-'} | ${seoul} | ${nat} | ${changed} |`);
    }
    lines.push('');
    const absent = Object.entries(newDoc.items).filter(([, item]) => item.missingRegions).map(([code, item]) => `- ${code}: ${Object.values(item.missingRegions).join(', ')}`);
    if (absent.length) {
        lines.push('### 이번 응답에서 자료가 없는 지역 (비워 둠)');
        lines.push(...absent);
        lines.push('');
    }
    if (pageResult) {
        lines.push('### 자동으로 같이 바뀐 파일');
        lines.push(...(pageResult.changedFiles.length ? pageResult.changedFiles.map(f => '- ' + f) : ['- 없음']));
        lines.push('');
        lines.push('### 수동 갱신 필요');
        lines.push(...(pageResult.manualChecks.length ? pageResult.manualChecks.map(f => '- [ ] ' + f) : ['- 없음']));
        lines.push('');
    }
    lines.push(pageResult
        ? '> 이 PR 은 GitHub Actions(nonbenefit-monthly)가 만들었습니다. 사람이 숫자를 확인한 뒤 합쳐 주세요.'
        : '> GitHub Actions(nonbenefit-monthly)가 만든 비교 결과입니다. 사이트 파일은 바뀌지 않았습니다.');
    return lines.join('\n') + '\n';
}

/** 인증키: 환경변수에서만 읽는다. Encoding 키(%2B 등)를 넣어도 한 번만 인코딩되도록 푼다. */
function readServiceKey() {
    const raw = (process.env.DATA_GO_KR_SERVICE_KEY || '').trim();
    if (!raw) return null;
    if (/%[0-9A-Fa-f]{2}/.test(raw)) {
        try { return decodeURIComponent(raw); } catch (error) { return raw; }
    }
    return raw;
}

const RETRY_WAITS_MS = [5000, 15000, 30000, 60000];

async function fetchPage(serviceKey, pageNo, numOfRows) {
    const url = new URL(API_BASE + '/' + API_OPERATION);
    url.searchParams.set('ServiceKey', serviceKey);
    url.searchParams.set('pageNo', String(pageNo));
    url.searchParams.set('numOfRows', String(numOfRows));
    // 서버가 잠깐 응답하지 않을 때(연결 실패·시간 초과·429·5xx)만 간격을 두고 다시 시도한다.
    const waits = RETRY_WAITS_MS;
    for (let attempt = 0; ; attempt += 1) {
        let response;
        let failure = null;
        try {
            response = await fetch(url, { headers: { Accept: 'application/xml' }, signal: AbortSignal.timeout(180000) });
            // 본문을 받는 중에 끊겨도 다시 시도하도록 여기서 끝까지 읽는다.
            if (response.ok) return await response.text();
            failure = 'API 응답 실패: HTTP ' + response.status + ' (page ' + pageNo + ')';
            if (response.status !== 429 && response.status < 500) throw new Error(failure);
        } catch (error) {
            if (failure && error.message === failure) throw error;
            // 네트워크 오류 메시지에 주소(=인증키)가 섞이지 않도록 원문을 버린다.
            failure = 'API 연결 실패 (page ' + pageNo + ')';
        }
        if (attempt >= waits.length) throw new Error(failure + ' / ' + (waits.length + 1) + '번 시도');
        console.log('일시 오류로 다시 시도합니다 (page ' + pageNo + ', ' + (attempt + 1) + '번째 실패)');
        await new Promise(resolve => setTimeout(resolve, waits[attempt]));
    }
}

async function fetchAllItems(serviceKey, { numOfRows = 1000, maxPages = 200 } = {}) {
    const all = [];
    let totalCount = null;
    for (let pageNo = 1; pageNo <= maxPages; pageNo += 1) {
        const { header, items } = parseRegionalStatsXml(await fetchPage(serviceKey, pageNo, numOfRows));
        assertHeaderOk(header);
        if (!Number.isFinite(header.totalCount)) throw new Error('응답에 totalCount 가 없습니다. 응답 형식이 예상과 다릅니다.');
        totalCount = header.totalCount;
        all.push(...items);
        if (items.length === 0 || all.length >= totalCount) return all;
    }
    throw new Error('페이지가 너무 많습니다(전체 ' + totalCount + '건). 응답 형식을 확인하세요.');
}

function argValue(name) {
    const index = process.argv.indexOf(name);
    return index > 0 ? process.argv[index + 1] : null;
}

async function main() {
    const apply = process.argv.includes('--apply');
    const summaryPath = argValue('--summary');
    const serviceKey = readServiceKey();
    if (!serviceKey) {
        console.error('환경변수 DATA_GO_KR_SERVICE_KEY 가 없습니다. 공공데이터포털 인증키를 비밀 저장소/환경변수로만 넣어 주세요.');
        process.exit(2);
    }

    const codeMap = JSON.parse(fs.readFileSync(CODE_MAP_JSON, 'utf8'));
    const oldDoc = JSON.parse(fs.readFileSync(PRICES_JSON, 'utf8'));
    const targets = selectTargetCodes(codeMap);
    const apiItems = await fetchAllItems(serviceKey);
    if (apiItems.length === 0) throw new Error('응답 항목이 0건입니다. 값을 바꾸지 않습니다.');
    const found = collectTargetItems(apiItems, targets);
    assertNoLostItems(oldDoc, found);

    const missing = [...targets.keys()].filter(code => !found[code]);
    const today = new Date().toISOString().slice(0, 10);
    const sorted = {};
    for (const code of Object.keys(found).sort()) {
        // 화면에 쓰는 짧은 이름은 기존 파일 것을 유지한다.
        const oldName = ((oldDoc.items || {})[code] || {}).name;
        sorted[code] = oldName ? { ...found[code], name: oldName } : found[code];
    }
    const newDoc = buildPricesDocument({
        items: sorted,
        fetchedAt: today,
        source: API_SOURCE,
        sourceUrl: API_SOURCE_URL,
        notes: [
            'fetchedAt은 공공데이터포털 API 로 값을 받은 날짜임.',
            '지역별 중간값은 참고용이며 병원마다 다를 수 있음.',
            'API 는 광주(24)와 전남(36)을 따로 제공함. 자료가 0 으로만 채워진 지역은 비워 둠.',
            missing.length ? '응답에 없어 비워 둔 코드: ' + missing.join(', ') : '코드 표의 대상 코드를 모두 받음.'
        ]
    });

    if (sameItems(oldDoc, newDoc)) {
        console.log('공식값이 지난번과 같습니다. 파일을 바꾸지 않습니다. (항목 ' + Object.keys(found).length + '개)');
        return;
    }

    if (apply) {
        writeOutputs(newDoc, codeMap, { codeMapPath: null });
        const { updatePages } = require('./update-nonbenefit-pages.js');
        const pageResult = updatePages({ oldDoc, newDoc, today });
        if (summaryPath) fs.writeFileSync(summaryPath, renderSummaryMarkdown({ oldDoc, newDoc, pageResult }), 'utf8');
        console.log('화면용 파일을 교체했습니다: 항목 ' + Object.keys(found).length + '개, 비어 있는 코드 ' + missing.length + '개');
        console.log('같이 바뀐 파일: ' + (pageResult.changedFiles.join(', ') || '없음'));
        console.log('수동 갱신 필요: ' + pageResult.manualChecks.length + '건');
    } else {
        fs.mkdirSync(REVIEW_DIR, { recursive: true });
        const reviewPath = path.join(REVIEW_DIR, 'nonbenefit_region_prices.' + today + '.json');
        fs.writeFileSync(reviewPath, JSON.stringify(newDoc, null, 2) + '\n', 'utf8');
        if (summaryPath) fs.writeFileSync(summaryPath, renderSummaryMarkdown({ oldDoc, newDoc, pageResult: null }), 'utf8');
        console.log('검토용 파일 저장: ' + path.relative(ROOT, reviewPath));
        console.log('항목 ' + Object.keys(found).length + '개, 비어 있는 코드 ' + missing.length + '개. 확인 후 --apply 로 교체하세요.');
    }
}

module.exports = {
    REGIONS,
    PUBLIC_WORDING,
    API_OPERATION,
    API_SOURCE,
    toAmount,
    buildStats,
    selectTargetCodes,
    renderDataJs,
    writeOutputs,
    parseRegionalStatsXml,
    assertHeaderOk,
    requiredFields,
    validateApiFields,
    convertApiItem,
    collectTargetItems,
    assertNoLostItems,
    buildPricesDocument,
    sameItems,
    renderSummaryMarkdown,
    sourceWarnings,
    lostRegions,
    readServiceKey,
    fetchAllItems
};

if (require.main === module) {
    main().catch(error => {
        console.error('수집 실패: ' + error.message);
        process.exit(1);
    });
}
