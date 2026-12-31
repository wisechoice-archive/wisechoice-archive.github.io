/*!
 * ad-config.js — 몽글 놀이터 광고 설정 & GameAds 어댑터
 * ---------------------------------------------------------------------------
 *  카카오 애드핏 콘솔에서 발급받은 단위 ID 두 개만 아래에 넣으면
 *  홈 하단(320×100) · 결과 화면(300×250) 광고가 바로 뜹니다.
 *  (값이 비어 있거나 "DAN-REPLACE…" 로 시작하면 슬롯은 숨김 상태를 유지)
 *
 *  [채우는 방법]
 *    var KAKAO_ADFIT_HOME_ID   = "DAN-abcdefgh";   // 320×100 배너 단위
 *    var KAKAO_ADFIT_RESULT_ID = "DAN-ijklmnop";   // 300×250 배너 단위
 *
 *  [동작 방식]
 *    · 광고 슬롯 컨테이너: <div data-ad-slot="home|result" data-ad-width .. data-ad-height .. hidden>
 *    · 마운트 시 이전 스크립트를 지우고 애드핏 SDK(t1.kakaocdn.net/.../ba.min.js)를 새로 꽂음
 *    · 광고 미노출(빈칸/차단/오류) 시 data-ad-onfail 콜백 + 4.5초 워치독으로 슬롯을 숨김
 *    · 게임 플레이 화면 안에는 광고를 절대 넣지 않음 (홈 하단 / 완성·결과 화면만)
 *
 *  [다른 광고망으로 옮길 때 — 게임 코드는 그대로]
 *    GameAds.setProvider({
 *      showInterstitial(opts) { ... return true(직접 opts.onDone() 호출) 또는 Promise },
 *      showRewarded(opts)     { ... return true(직접 opts.onReward()/onSkip() 호출) 또는 Promise<boolean> }
 *    });
 *    → 대상: Google H5 Games Ads / CrazyGames SDK / Poki SDK
 */
var KAKAO_ADFIT_HOME_ID = "";
var KAKAO_ADFIT_RESULT_ID = "";

(function (window, document) {
  'use strict';

  var ADFIT_SDK = 'https://t1.kakaocdn.net/kas/static/ba.min.js';
  var PLACEHOLDER = /^DAN-REPLACE/i;
  var WATCHDOG_MS = 4500;
  var FAIL_CB = '__gameAdsAdOnFail';

  var SLOTS = {
    home:   { width: 320, height: 100 },
    result: { width: 300, height: 250 }
  };

  var provider = null;

  function getId(slot) {
    var v = slot === 'home' ? window.KAKAO_ADFIT_HOME_ID : window.KAKAO_ADFIT_RESULT_ID;
    if (typeof v !== 'string') return '';
    v = v.trim();
    return v && !PLACEHOLDER.test(v) ? v : '';
  }

  function slotOf(el) {
    var s = el.getAttribute('data-ad-slot');
    if (s && SLOTS[s]) return s;
    var unit = el.getAttribute('data-ad-unit') || '';
    if (/HOME/i.test(unit)) return 'home';
    if (/RESULT/i.test(unit)) return 'result';
    return (+el.getAttribute('data-ad-height') === 100) ? 'home' : 'result';
  }

  /* 광고가 비었거나 실패했을 때: 빈칸을 숨겨 레이아웃이 밀리지 않게 함 */
  function failSlot(el) {
    if (!el) return;
    el.setAttribute('data-ad-state', 'empty');
    el.classList.add('ad-empty');
    el.hidden = true;
    var ins = el.querySelectorAll('ins.kakao_ad_area');
    for (var i = 0; i < ins.length; i++) ins[i].remove();
  }

  /* data-ad-onfail="__gameAdsAdOnFail" — 애드핏이 실패 시 불러주는 전역 콜백 */
  window[FAIL_CB] = function (arg) {
    var el = null;
    if (arg && arg.nodeType === 1) el = arg.closest ? (arg.closest('[data-ad-slot]') || arg) : arg;
    else if (arg && arg.currentTarget && arg.currentTarget.nodeType === 1) el = arg.currentTarget;
    if (!el) {
      var list = document.querySelectorAll('[data-ad-slot][data-ad-state="pending"]');
      for (var i = 0; i < list.length; i++) failSlot(list[i]);
      return;
    }
    failSlot(el);
  };

  function reloadSdk() {
    var olds = document.querySelectorAll('script[data-gameads-adfit]');
    for (var i = 0; i < olds.length; i++) olds[i].remove();
    var s = document.createElement('script');
    s.src = ADFIT_SDK;
    s.async = true;
    s.setAttribute('data-gameads-adfit', '1');
    s.onerror = function () {
      var list = document.querySelectorAll('[data-ad-slot][data-ad-state="pending"]');
      for (var j = 0; j < list.length; j++) failSlot(list[j]);
    };
    (document.head || document.documentElement).appendChild(s);
  }

  function toArray(target) {
    if (!target) return Array.prototype.slice.call(document.querySelectorAll('[data-ad-slot]'));
    if (typeof target === 'string') return Array.prototype.slice.call(document.querySelectorAll(target));
    if (target.nodeType === 1) return [target];
    if (typeof target.length === 'number') return Array.prototype.slice.call(target);
    return [];
  }

  /**
   * 배너 마운트
   * @param {Element|string|Element[]} [target] 컨테이너(없으면 [data-ad-slot] 전부)
   * @param {'home'|'result'} [slotName] 생략 시 컨테이너의 data-ad-slot 으로 판별
   * @returns {boolean} 실제로 광고를 시도한 슬롯이 하나라도 있는지
   */
  function mountBanner(target, slotName) {
    var els = toArray(target);
    var mounted = [];
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (!el || el.nodeType !== 1) continue;
      var slot = slotName || slotOf(el);
      var def = SLOTS[slot] || SLOTS.result;
      var id = getId(slot);

      var old = el.querySelectorAll('ins.kakao_ad_area');
      for (var k = 0; k < old.length; k++) old[k].remove();
      if (el.__gameAdsTimer) { clearTimeout(el.__gameAdsTimer); el.__gameAdsTimer = null; }

      if (!id) {                       // 아직 ID 미입력 → 자리만 숨겨 둠
        el.hidden = true;
        el.setAttribute('data-ad-state', 'idle');
        continue;
      }

      el.hidden = false;
      el.removeAttribute('hidden');
      el.classList.remove('ad-empty');
      el.setAttribute('data-ad-state', 'pending');
      el.setAttribute('data-ad-width', String(def.width));
      el.setAttribute('data-ad-height', String(def.height));

      var ins = document.createElement('ins');
      ins.className = 'kakao_ad_area';
      ins.style.display = 'block';
      ins.setAttribute('data-ad-unit', id);
      ins.setAttribute('data-ad-width', String(def.width));
      ins.setAttribute('data-ad-height', String(def.height));
      ins.setAttribute('data-ad-onfail', FAIL_CB);
      el.appendChild(ins);
      mounted.push(el);
    }

    if (mounted.length) {
      reloadSdk();                     // 동적 마운트: SDK 스크립트 재삽입
      setTimeout(function () {         // 워치독 — 채워지지 않으면 빈칸 숨김
        for (var m = 0; m < mounted.length; m++) {
          var box = mounted[m];
          if (box.getAttribute('data-ad-state') !== 'pending') continue;
          var adIns = box.querySelector('ins.kakao_ad_area');
          var filled = !!box.querySelector('iframe') || !!(adIns && adIns.offsetHeight > 0);
          if (filled) box.setAttribute('data-ad-state', 'filled');
          else failSlot(box);
        }
      }, WATCHDOG_MS);
    }
    return mounted.length > 0;
  }

  function hideBanner(target) {
    var els = toArray(target);
    for (var i = 0; i < els.length; i++) {
      if (els[i].__gameAdsTimer) clearTimeout(els[i].__gameAdsTimer);
      failSlot(els[i]);
    }
  }

  /* ── 광고망 어댑터 훅 ─────────────────────────────────────────────── */
  function setProvider(p) { provider = p || null; }

  /** 전면 광고 훅. 지금은 미연동 → opts.onDone() 즉시 호출 */
  function showInterstitial(opts) {
    opts = opts || {};
    var done = typeof opts.onDone === 'function' ? opts.onDone : function () {};
    if (provider && typeof provider.showInterstitial === 'function') {
      try {
        var ret = provider.showInterstitial({ placement: opts.placement || 'next', onDone: done });
        if (ret && typeof ret.then === 'function') { ret.then(done, done); return; }
        if (ret === false) done();
        return;
      } catch (e) { /* 실패 시 보상형 없이 진행 */ }
    }
    done();
  }

  /** 보상형 광고 훅. 지금은 미연동 → 바로 onReward() */
  function showRewarded(opts) {
    opts = opts || {};
    var onReward = typeof opts.onReward === 'function' ? opts.onReward : function () {};
    var onSkip = typeof opts.onSkip === 'function' ? opts.onSkip : function () {};
    if (provider && typeof provider.showRewarded === 'function') {
      try {
        var ret = provider.showRewarded({ placement: opts.placement || 'reward', onReward: onReward, onSkip: onSkip });
        if (ret && typeof ret.then === 'function') { ret.then(function (ok) { ok ? onReward() : onSkip(); }, onSkip); return; }
        if (ret === false) onReward();
        return;
      } catch (e) { /* fallthrough */ }
    }
    onReward();
  }

  window.GameAds = {
    SLOTS: SLOTS,
    getId: getId,
    getConfig: function () { return { home: getId('home'), result: getId('result') }; },
    mountBanner: mountBanner,
    mountAll: function () { return mountBanner(); },
    hideBanner: hideBanner,
    setProvider: setProvider,
    showInterstitial: showInterstitial,
    showRewarded: showRewarded,
    _failSlot: failSlot
  };
})(window, document);
