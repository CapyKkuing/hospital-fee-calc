(function (root) {
    const STORAGE_KEY = 'medicost-consent-v3';
    const VISITOR_ID_KEY = 'medicost-anonymous-visitor-v1';
    // 운영자 본인 브라우저 표시. '1' 이면 방문 집계(/api/visit-log)를 보내지 않는다.
    const OWNER_EXCLUDE_KEY = 'medicost-owner-exclude-v1';
    const OWNER_PARAM = 'owner';
    const OWNER_MESSAGES = Object.freeze({
        exclude: '이 브라우저는 방문 집계에서 제외됩니다.',
        include: '이 브라우저를 다시 방문 집계에 포함합니다.'
    });
    const GA_MEASUREMENT_ID = 'G-YCKQ2W2BWT';
    const DEFAULT_CONSENT = Object.freeze({ enhancedFeatures: false, analytics: false, updatedAt: null });
    let visitLogged = false;
    let lastFocusedElement = null;
    let pendingOwnerMessage = '';

    function isValidConsent(value) {
        return Boolean(
            value
            && typeof value === 'object'
            && typeof value.enhancedFeatures === 'boolean'
            && typeof value.analytics === 'boolean'
            && typeof value.updatedAt === 'string'
        );
    }

    function parseConsent(raw) {
        if (!raw) return { ...DEFAULT_CONSENT };
        try {
            const parsed = JSON.parse(raw);
            return isValidConsent(parsed)
                ? {
                    enhancedFeatures: parsed.enhancedFeatures,
                    analytics: parsed.analytics,
                    updatedAt: parsed.updatedAt
                }
                : { ...DEFAULT_CONSENT };
        } catch (error) {
            return { ...DEFAULT_CONSENT };
        }
    }

    function hasStoredConsent(raw) {
        if (!raw) return false;
        try {
            return isValidConsent(JSON.parse(raw));
        } catch (error) {
            return false;
        }
    }

    function canLoadAnalytics(consent) {
        return consent.analytics === true;
    }

    function canUseEnhancedFeatures(consent = readConsent()) {
        return consent.enhancedFeatures === true;
    }

    function readConsent() {
        if (!root.localStorage) return { ...DEFAULT_CONSENT };
        return parseConsent(root.localStorage.getItem(STORAGE_KEY));
    }

    function loadScript(id, src, attributes = {}) {
        if (!root.document || root.document.getElementById(id)) return;
        const script = root.document.createElement('script');
        script.id = id;
        script.async = true;
        script.src = src;
        Object.entries(attributes).forEach(([name, value]) => script.setAttribute(name, value));
        root.document.head.appendChild(script);
    }

    function syncScript(id, enabled, src, attributes = {}) {
        if (!root.document) return;
        const existing = root.document.getElementById(id);
        if (!enabled && existing) {
            existing.remove();
            return;
        }
        if (enabled && !existing) loadScript(id, src, attributes);
    }

    function removeAnalyticsLoader() {
        const loader = root.document?.getElementById('medicost-analytics-loader');
        if (loader) loader.remove();
    }

    function syncAnalyticsRuntime(enabled) {
        root[`ga-disable-${GA_MEASUREMENT_ID}`] = !enabled;
        if (typeof root.gtag === 'function') {
            root.gtag('consent', 'update', { analytics_storage: enabled ? 'granted' : 'denied' });
        }
    }

    function createBrowserId() {
        if (root.crypto?.randomUUID) return root.crypto.randomUUID();
        if (root.crypto?.getRandomValues) {
            const bytes = new Uint8Array(24);
            root.crypto.getRandomValues(bytes);
            return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
        }
        return '';
    }

    function readOrCreateBrowserId() {
        if (!root.localStorage) return '';
        const stored = root.localStorage.getItem(VISITOR_ID_KEY);
        if (typeof stored === 'string' && /^[A-Za-z0-9_-]{20,80}$/.test(stored)) return stored;
        const created = createBrowserId();
        if (created) root.localStorage.setItem(VISITOR_ID_KEY, created);
        return created;
    }

    function removeBrowserId() {
        root.localStorage?.removeItem(VISITOR_ID_KEY);
        visitLogged = false;
    }

    // localStorage 를 쓸 수 없는 환경(차단·사생활 보호 모드)에서도 오류 없이 지나가도록 감싼다.
    function safeStorageGet(key) {
        try { return root.localStorage ? root.localStorage.getItem(key) : null; } catch (error) { return null; }
    }

    function safeStorageSet(key, value) {
        try { if (root.localStorage) root.localStorage.setItem(key, value); return true; } catch (error) { return false; }
    }

    function safeStorageRemove(key) {
        try { if (root.localStorage) root.localStorage.removeItem(key); } catch (error) { /* 무시 */ }
    }

    function isOwnerExcluded() {
        return safeStorageGet(OWNER_EXCLUDE_KEY) === '1';
    }

    /**
     * 주소의 ?owner=exclude / ?owner=include 를 처리한다.
     * 동의 적용(applyConsent → sendAnonymousVisit)보다 먼저 불러야 그 방문부터 집계에서 빠진다.
     * 처리 후 주소에서 owner 파라미터만 지운다(다른 파라미터·해시는 유지).
     * @returns {'exclude'|'include'|''}
     */
    function applyOwnerParam() {
        let url;
        try {
            if (!root.location || typeof root.URL !== 'function') return '';
            url = new root.URL(root.location.href);
        } catch (error) {
            return '';
        }
        const value = (url.searchParams.get(OWNER_PARAM) || '').toLowerCase();
        if (value !== 'exclude' && value !== 'include') return '';
        if (value === 'exclude') safeStorageSet(OWNER_EXCLUDE_KEY, '1');
        else safeStorageRemove(OWNER_EXCLUDE_KEY);
        url.searchParams.delete(OWNER_PARAM);
        try {
            if (root.history && typeof root.history.replaceState === 'function') {
                root.history.replaceState(root.history.state, '', url.pathname + url.search + url.hash);
            }
        } catch (error) { /* 주소 정리 실패는 무시 */ }
        pendingOwnerMessage = OWNER_MESSAGES[value];
        return value;
    }

    /** 켜짐/꺼짐을 잠깐 알려 준다(동의 창 상태 문구와 같은 글자 모양, 4초 뒤 사라짐). */
    function showOwnerNotice(message) {
        if (!message || !root.document || !root.document.body) return;
        const notice = root.document.createElement('p');
        notice.className = 'consent-status owner-visit-notice';
        notice.setAttribute('role', 'status');
        notice.setAttribute('aria-live', 'polite');
        notice.textContent = message;
        Object.assign(notice.style, {
            position: 'fixed', left: '50%', bottom: '16px', transform: 'translateX(-50%)', zIndex: '1000',
            margin: '0', padding: '8px 14px', maxWidth: 'calc(100% - 32px)', minHeight: '0',
            background: '#ffffff', border: '1px solid #cfe3dd', borderRadius: '8px', boxShadow: '0 4px 12px rgba(0, 0, 0, 0.12)'
        });
        root.document.body.appendChild(notice);
        root.setTimeout(() => notice.remove(), 4000);
    }

    function sendAnonymousVisit() {
        if (visitLogged || typeof root.fetch !== 'function') return;
        // 운영자 본인 브라우저는 보내지 않고, 브라우저 ID 도 새로 만들지 않는다.
        if (isOwnerExcluded()) return;
        const browserId = readOrCreateBrowserId();
        if (!browserId) return;
        visitLogged = true;
        root.fetch('/api/visit-log', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ browserId, operationalConsent: true }),
            keepalive: true
        }).catch(() => {
            visitLogged = false;
        });
    }

    function applyConsent(consent) {
        const analyticsEnabled = canLoadAnalytics(consent);
        syncAnalyticsRuntime(analyticsEnabled);
        syncScript('medicost-analytics', analyticsEnabled, 'assets/js/analytics.js');
        if (!analyticsEnabled) removeAnalyticsLoader();
        if (canUseEnhancedFeatures(consent)) sendAnonymousVisit();
        else removeBrowserId();
    }

    function normalizeConsentInput(value, analyticsValue) {
        if (value && typeof value === 'object') {
            return {
                enhancedFeatures: value.enhancedFeatures === true,
                analytics: value.analytics === true
            };
        }
        return {
            enhancedFeatures: value === true,
            analytics: analyticsValue === true
        };
    }

    function saveConsent(value, analyticsValue = false) {
        const selection = normalizeConsentInput(value, analyticsValue);
        const consent = { ...selection, updatedAt: new Date().toISOString() };
        root.localStorage.setItem(STORAGE_KEY, JSON.stringify(consent));
        applyConsent(consent);
        root.dispatchEvent(new CustomEvent('medicost:consent-changed', { detail: consent }));
        return consent;
    }

    function showDialog(banner, focusTarget) {
        lastFocusedElement = root.document.activeElement;
        banner.hidden = false;
        if (typeof banner.showModal === 'function' && !banner.open) banner.showModal();
        root.setTimeout(() => focusTarget?.focus(), 0);
    }

    function hideDialog(banner) {
        if (typeof banner.close === 'function' && banner.open) banner.close();
        banner.hidden = true;
        if (lastFocusedElement instanceof root.HTMLElement) lastFocusedElement.focus();
        lastFocusedElement = null;
    }

    function initConsentUi() {
        if (pendingOwnerMessage) {
            showOwnerNotice(pendingOwnerMessage);
            pendingOwnerMessage = '';
        }
        if (root.lucide) root.lucide.createIcons({ attrs: { 'stroke-width': 1.8 } });
        const banner = root.document.getElementById('consent-banner');
        const raw = root.localStorage.getItem(STORAGE_KEY);
        const stored = parseConsent(raw);
        if (!banner) {
            if (hasStoredConsent(raw)) applyConsent(stored);
            return;
        }

        const settings = root.document.getElementById('consent-settings');
        const enhancedInput = root.document.getElementById('consent-enhanced');
        const analyticsInput = root.document.getElementById('consent-analytics');
        const saveButton = banner.querySelector('[data-consent-save]');
        const settingsButton = banner.querySelector('[data-consent-settings]');
        const status = root.document.getElementById('consent-status');
        const primaryButton = banner.querySelector('[data-consent-all]');

        function syncInputs(consent) {
            if (enhancedInput) enhancedInput.checked = consent.enhancedFeatures;
            if (analyticsInput) analyticsInput.checked = consent.analytics;
        }

        function openDialog(options = {}) {
            syncInputs(readConsent());
            settings.hidden = options.showSettings !== true;
            saveButton.hidden = options.showSettings !== true;
            settingsButton.hidden = options.showSettings === true;
            status.textContent = options.message || '';
            showDialog(banner, options.showSettings ? (enhancedInput || analyticsInput) : primaryButton);
        }

        function openSettings() {
            openDialog({ showSettings: true });
        }

        function closeWith(consent, message) {
            saveConsent(consent);
            status.textContent = message;
            root.setTimeout(() => {
                hideDialog(banner);
                status.textContent = '';
            }, 250);
        }

        primaryButton.addEventListener('click', () => {
            closeWith(
                { enhancedFeatures: true, analytics: readConsent().analytics },
                '필수 자체 방문·검색 통계 수집에 동의했습니다. 프로토타입 선택 기능과 추가 검색을 사용할 수 있습니다.'
            );
        });
        banner.querySelector('[data-consent-essential]').addEventListener('click', () => {
            closeWith(
                { enhancedFeatures: false, analytics: false },
                '동의하지 않았습니다. 필수 조건을 통한 기본 계산만 사용할 수 있습니다.'
            );
        });
        settingsButton.addEventListener('click', openSettings);
        saveButton.addEventListener('click', () => {
            closeWith({
                enhancedFeatures: enhancedInput?.checked === true,
                analytics: analyticsInput?.checked === true
            }, enhancedInput?.checked === true
                ? '필수 자체 방문·검색 통계 수집 동의를 저장했습니다.'
                : '동의를 철회했습니다. 기본 계산만 사용할 수 있습니다.');
        });
        root.document.querySelectorAll('[data-open-consent]').forEach(button => {
            button.addEventListener('click', openSettings);
        });
        banner.addEventListener('cancel', (event) => {
            if (!hasStoredConsent(root.localStorage.getItem(STORAGE_KEY))) event.preventDefault();
        });
        banner.addEventListener('click', (event) => {
            if (event.target === banner && hasStoredConsent(root.localStorage.getItem(STORAGE_KEY))) hideDialog(banner);
        });

        api.openDialog = openDialog;
        if (hasStoredConsent(raw)) {
            applyConsent(stored);
            hideDialog(banner);
        } else {
            removeBrowserId();
            openDialog();
        }
    }

    const api = {
        STORAGE_KEY,
        VISITOR_ID_KEY,
        OWNER_EXCLUDE_KEY,
        isOwnerExcluded,
        applyOwnerParam,
        parseConsent,
        canLoadAnalytics,
        canUseEnhancedFeatures,
        readConsent,
        saveConsent,
        applyConsent,
        openDialog() {}
    };
    root.MEDICostConsent = api;

    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    // 동의 적용보다 먼저: ?owner=exclude 로 연 그 방문부터 집계에서 뺀다.
    applyOwnerParam();
    if (root.document) {
        if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', initConsentUi, { once: true });
        else initConsentUi();
    }
}(typeof window === 'undefined' ? globalThis : window));
