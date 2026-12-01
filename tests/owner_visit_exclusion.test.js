/**
 * 운영자 본인 브라우저를 방문 집계에서 빼는 기능 (consent.js)
 * - medicost-owner-exclude-v1 표시가 있으면 /api/visit-log 를 보내지 않는다.
 * - ?owner=exclude / ?owner=include 로 표시를 켜고 끄며, 주소에서 owner 만 지운다.
 * 브라우저 없이 가짜 window 로 consent.js 를 실행해 확인한다.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'assets', 'js', 'consent.js'), 'utf8');
const CONSENT = JSON.stringify({ enhancedFeatures: true, analytics: false, updatedAt: '2026-12-01T00:00:00.000Z' });

function createStorage(initial = {}, { broken = false } = {}) {
    const data = new Map(Object.entries(initial));
    if (broken) {
        const fail = () => { throw new Error('SecurityError'); };
        return { getItem: fail, setItem: fail, removeItem: fail, data };
    }
    return {
        data,
        getItem: key => (data.has(key) ? data.get(key) : null),
        setItem: (key, value) => data.set(key, String(value)),
        removeItem: key => data.delete(key)
    };
}

/** 가짜 브라우저에서 consent.js 를 실행한다. 저장된 동의가 있으면 페이지 로드처럼 applyConsent 까지 돈다. */
function runPage({ href = 'https://hospital-fee-calc.pages.dev/', storage = createStorage(), withDocument = true } = {}) {
    const calls = [];
    const replaced = [];
    const bodyChildren = [];
    const timers = [];
    const document = {
        readyState: 'complete',
        head: { appendChild() {} },
        body: { appendChild: el => bodyChildren.push(el) },
        activeElement: null,
        getElementById: () => null,
        querySelectorAll: () => [],
        addEventListener() {},
        createElement: tag => ({ tag, style: {}, attributes: {}, textContent: '', setAttribute(name, value) { this.attributes[name] = value; }, remove() { this.removed = true; } })
    };
    const window = {
        localStorage: storage,
        location: { href },
        history: { state: null, replaceState: (state, title, url) => replaced.push(url) },
        URL,
        document: withDocument ? document : undefined,
        crypto: { randomUUID: () => 'abcdefabcdefabcdefabcdef12345678' },
        fetch: (url, options) => { calls.push({ url, body: JSON.parse(options.body) }); return Promise.resolve({ ok: true }); },
        setTimeout: fn => timers.push(fn),
        dispatchEvent() {},
        CustomEvent: function CustomEvent() {}
    };
    vm.runInNewContext(SOURCE, { window, URL, JSON, Object, Array, Uint8Array, Promise, Error, CustomEvent: window.CustomEvent });
    return { window, calls, replaced, bodyChildren, storage };
}

let passed = 0;
function test(name, fn) {
    fn();
    passed += 1;
    console.log('PASS: ' + name);
}

test('(a) 표시가 없으면 기존처럼 /api/visit-log 를 보낸다', () => {
    const { calls, storage } = runPage({ storage: createStorage({ 'medicost-consent-v3': CONSENT }) });
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0].url, '/api/visit-log');
    assert.strictEqual(calls[0].body.operationalConsent, true);
    assert(storage.data.has('medicost-anonymous-visitor-v1'), '브라우저 ID 생성');
});

test('(b) 표시가 있으면 보내지 않고 브라우저 ID 도 새로 만들지 않는다', () => {
    const { calls, storage, replaced } = runPage({ storage: createStorage({ 'medicost-consent-v3': CONSENT, 'medicost-owner-exclude-v1': '1' }) });
    assert.strictEqual(calls.length, 0);
    assert(!storage.data.has('medicost-anonymous-visitor-v1'));
    assert.deepStrictEqual(replaced, [], 'owner 파라미터가 없으면 주소를 건드리지 않음');
});

test('(c) ?owner=exclude: 표시 저장, 그 방문부터 보내지 않음, 주소에서 owner 만 지움', () => {
    const { calls, storage, replaced, bodyChildren } = runPage({
        href: 'https://hospital-fee-calc.pages.dev/knee-mri-cost?utm_source=x&owner=exclude&b=2#faq',
        storage: createStorage({ 'medicost-consent-v3': CONSENT })
    });
    assert.strictEqual(storage.data.get('medicost-owner-exclude-v1'), '1');
    assert.strictEqual(calls.length, 0, '처음 연 방문도 집계에서 빠져야 함');
    assert.deepStrictEqual(replaced, ['/knee-mri-cost?utm_source=x&b=2#faq']);
    assert.strictEqual(bodyChildren.length, 1);
    assert.strictEqual(bodyChildren[0].textContent, '이 브라우저는 방문 집계에서 제외됩니다.');
    assert.strictEqual(bodyChildren[0].attributes.role, 'status');
});

test('(d) ?owner=include: 표시 삭제, 그 방문부터 다시 보냄, 안내 문구', () => {
    const { calls, storage, replaced, bodyChildren } = runPage({
        href: 'https://hospital-fee-calc.pages.dev/?owner=include',
        storage: createStorage({ 'medicost-consent-v3': CONSENT, 'medicost-owner-exclude-v1': '1' })
    });
    assert(!storage.data.has('medicost-owner-exclude-v1'));
    assert.strictEqual(calls.length, 1);
    assert.deepStrictEqual(replaced, ['/']);
    assert.strictEqual(bodyChildren[0].textContent, '이 브라우저를 다시 방문 집계에 포함합니다.');
});

test('동의하지 않은 브라우저는 표시와 상관없이 보내지 않는다(기존 동작 유지)', () => {
    const { calls } = runPage({ href: 'https://hospital-fee-calc.pages.dev/?owner=include', storage: createStorage({}) });
    assert.strictEqual(calls.length, 0);
});

test('다른 owner 값은 무시하고 주소도 그대로 둔다', () => {
    const { storage, replaced, bodyChildren } = runPage({ href: 'https://hospital-fee-calc.pages.dev/?owner=me', storage: createStorage({ 'medicost-consent-v3': CONSENT }) });
    assert(!storage.data.has('medicost-owner-exclude-v1'));
    assert.deepStrictEqual(replaced, []);
    assert.strictEqual(bodyChildren.length, 0);
});

test('localStorage 를 못 쓰는 환경에서도 운영자 표시 처리는 오류 없이 지나간다', () => {
    // 화면(동의 창) 초기화는 기존 코드라 범위 밖: 주소 처리·표시 확인·방문 전송만 본다.
    const broken = createStorage({}, { broken: true });
    assert.doesNotThrow(() => {
        const { window, replaced } = runPage({ href: 'https://hospital-fee-calc.pages.dev/?owner=exclude', storage: broken, withDocument: false });
        assert.strictEqual(window.MEDICostConsent.isOwnerExcluded(), false);
        assert.deepStrictEqual(replaced, ['/'], '저장은 못 해도 주소는 정리');
    });
});

test('Node 에서 require 해도 주소 처리 코드가 오류를 내지 않는다', () => {
    const api = require(path.join(__dirname, '..', 'frontend', 'assets', 'js', 'consent.js'));
    assert.strictEqual(api.OWNER_EXCLUDE_KEY, 'medicost-owner-exclude-v1');
    assert.strictEqual(api.applyOwnerParam(), '');
});

console.log(`\n운영자 방문 제외 검사 ${passed}개 통과`);
