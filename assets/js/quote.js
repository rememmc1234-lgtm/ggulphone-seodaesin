/* 꿀폰 — 기종·조건 빠른 검색 + 월 예상 납부액 계산기
   prices.json(오늘 시세)과 site.json(지점 설정)만 읽는다.
   - 시세표 기본값은 공시지원금(공통지원금) + 현금완납 기준
   - 결제 방식: 현금완납(기본) / 할부개통(+5만원, 연 5.9% 할부이자)
   - 선택약정: 기기값 = 현금완납가 + 공시지원금, 월 요금 25% 할인
   - 그 밖(다른 기종, 중가/저가 요금제) → 1:1 견적 문의 카드
   - 제휴카드·결합·알뜰폰은 '선택' 항목. 기본 가격은 언제나 제휴카드 미적용 기준. */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var won = function (n) { return Math.round(Number(n)).toLocaleString('ko-KR') + '원'; };
  var manLabel = function (n) {
    var v = Number(n) / 10000;
    return (Math.round(v * 10) / 10).toLocaleString('ko-KR') + '만원';
  };

  var prices = null, site = null, branch = {}, quoteCfg = {};
  var state = { q: '', carrier: 'SKT', type: 'MNP', discount: 'gongsi', pay: 'cash', plan: 'main', card: false, bundle: false, mvno: false };
  var DISCOUNT = [{ key: 'gongsi', label: '공통지원금' }, { key: 'seonyak', label: '선택약정' }];
  var PAYMENTS = [{ key: 'cash', label: '현금완납' }, { key: 'install', label: '할부개통' }];
  var INSTALL_ADD = 50000, INSTALL_RATE = 0.059, INSTALL_MONTHS = 24, SEONYAK_OFF = 0.25;

  function loadJSON(path) {
    return fetch(path, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(path + ' ' + r.status);
      return r.json();
    });
  }

  function isBlocked(carrier) { return (branch.blocked || []).indexOf(carrier) !== -1; }
  function planTier(key) { return (quoteCfg.planTiers || []).filter(function (t) { return t.key === key; })[0] || {}; }
  function telHref() { return branch.phone ? 'tel:' + branch.phone : '#visit'; }
  function kakaoHref() { return (site.links && site.links.kakao) || telHref(); }
  function typeLabel(t) { return t === 'MNP' ? '번호이동' : '기기변경'; }

  /* 기종 이름 비교용: 공백·괄호·브랜드 접두 제거 */
  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/\(new\)/g, '')
      .replace(/galaxy|samsung|갤럭시|삼성/g, '')
      .replace(/ultra/g, '울트라')
      .replace(/[\s\-_·]/g, '');
  }
  function findMatches(query) {
    var q = norm(query);
    if (!q) return [];
    var rows = (prices.offers[state.carrier] || {})[state.type] || [];
    return rows.filter(function (o) {
      var m = norm(o.model);
      return m.indexOf(q) !== -1 || q.indexOf(m) !== -1;
    });
  }

  /* 24개월 원리금균등 할부 월 납부액 */
  function pmt(principal, annualRate, months) {
    var P = Number(principal);
    if (!P || P <= 0) return 0;
    var r = annualRate / 12;
    return P * r / (1 - Math.pow(1 + r, -months));
  }

  /* 시세표는 공시지원금 + 현금완납 기준.
     - 할부개통: 기기값 +5만원 후 연 5.9% 24개월 원리금균등
     - 선택약정: 기기값 = 현금완납가 + 공시지원금, 월 요금 25% 할인 */
  function monthlyFor(o) {
    var seonyak = state.discount === 'seonyak';
    var device = seonyak ? Number(o.final) + Number(o.common || 0) : Number(o.final);
    var base = device + (state.pay === 'install' ? INSTALL_ADD : 0);
    var principal = state.pay === 'install' ? Math.max(0, base) : 0;
    var installment = principal > 0 ? pmt(principal, INSTALL_RATE, INSTALL_MONTHS) : 0;
    var planMonthly = Number(o.plan.monthly);
    var discount = seonyak ? Math.round(planMonthly * SEONYAK_OFF) : 0;
    return {
      seonyak: seonyak, device: device, base: base, principal: principal, installment: installment,
      planMonthly: planMonthly, discount: discount, payPlan: planMonthly - discount,
      total: planMonthly - discount + installment
    };
  }

  function wonSigned(n) {
    var v = Math.round(Number(n));
    return (v < 0 ? '-' : '') + won(Math.abs(v));
  }

  /* ── 컨트롤 ─────────────────────────────────────────────── */
  function segHTML(items, current) {
    return items.map(function (it) {
      var sel = it.key === current;
      return '<button type="button" role="tab" data-key="' + esc(it.key) + '" aria-selected="' + sel +
        '" tabindex="' + (sel ? 0 : -1) + '">' + esc(it.label) + '</button>';
    }).join('');
  }

  function bindSeg(sel, key) {
    var box = $(sel);
    if (!box) return;
    box.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-key]');
      if (!btn) return;
      state[key] = btn.getAttribute('data-key');
      buildControls();
      render();
    });
    box.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      var btns = $$('button', box);
      var i = btns.indexOf(document.activeElement);
      if (i === -1) return;
      e.preventDefault();
      btns[(i + (e.key === 'ArrowRight' ? 1 : btns.length - 1)) % btns.length].focus();
    });
  }

  function buildControls() {
    if (!prices) return;
    $('#findCarrier').innerHTML = segHTML(Object.keys(prices.offers).map(function (c) { return { key: c, label: c }; }), state.carrier);
    $('#findType').innerHTML = segHTML(prices.types, state.type);
    $('#findDiscount').innerHTML = segHTML(DISCOUNT, state.discount);
    $('#findPay').innerHTML = segHTML(PAYMENTS, state.pay);
    $('#findPlan').innerHTML = segHTML(quoteCfg.planTiers || [], state.plan);
  }

  function buildChips() {
    var box = $('#findChips');
    var dl = $('#findModelList');
    if (!box || !prices) return;
    var labels = (prices.models || []).map(function (m) { return m.label; });
    var extra = ['키즈폰', '갤럭시 A36', '아이폰 17'];
    labels = labels.concat(extra.filter(function (x) { return labels.indexOf(x) === -1; })).slice(0, 9);
    box.innerHTML = labels.map(function (l) {
      return '<button type="button" class="chip" data-model="' + esc(l) + '">' + esc(l) + '</button>';
    }).join('');
    box.onclick = function (e) {
      var b = e.target.closest('.chip');
      if (!b) return;
      state.q = b.getAttribute('data-model');
      $('#findModel').value = state.q;
      render();
    };
    if (dl) dl.innerHTML = labels.map(function (l) { return '<option value="' + esc(l) + '"></option>'; }).join('');
  }

  /* ── 결과 ───────────────────────────────────────────────── */
  function cardBlock(total) {
    var c = quoteCfg.card || {};
    if (!state.card) return '';
    var min = c.min || 18000, max = c.max || 20000, months = c.months || 24;
    var after = total ? { min: Math.max(0, total - max), max: Math.max(0, total - min) } : null;
    return '<div class="card-note">' +
      '<div class="cn-head"><strong>제휴카드 선택 시 (선택)</strong><span>' + esc(c.label || '월 30만원 이상 사용 시 청구할인') + '</span></div>' +
      '<ul class="cn-list">' +
        '<li>월 약 ' + esc(manLabel(min)) + '~' + esc(manLabel(max)) + ' 청구할인 × ' + months + '개월 = 약 ' +
          esc(manLabel(min * months)) + '~' + esc(manLabel(max * months)) + ' 통신료 절감 예시</li>' +
        (after ? '<li>월 예상 납부액 약 ' + esc(won(after.min)) + '~' + esc(won(after.max)) + ' (요금제 + 기기 납부액 − 카드 청구할인 예시)</li>' : '') +
        '<li>필수 조건이 아닙니다. 카드사 전월 실적·할인 조건을 확인해야 합니다.</li>' +
      '</ul>' +
      '<p class="cn-note">시세표 가격은 제휴카드 미적용 기준입니다. 카드 혜택은 통신료 청구할인으로, 기기 가격과 별개입니다.</p>' +
    '</div>';
  }

  function monthlyBlock(o, m) {
    var rows = '<div><span>요금제 월 요금</span><b>' + won(m.planMonthly) + '</b></div>';
    if (m.seonyak) {
      rows += '<div class="sub2"><span>선택약정 25% 할인</span><b>−' + won(m.discount) + '</b></div>';
    }
    if (state.pay === 'install') {
      rows += '<div><span>기기 할부금 (24개월 · 연 5.9%)</span><b>' + won(m.installment) + '</b></div>' +
        '<div class="sub2"><span>할부원금 (기기값 + 5만원)</span><b>' + won(m.principal) + '</b></div>';
    } else {
      rows += '<div><span>기기값 (현금완납 · 별도)</span><b>' + wonSigned(m.device) + '</b></div>';
    }
    rows += '<div class="sum"><span>월 납부 합계</span><b>' + won(m.total) + '</b></div>';
    if (state.card) {
      var c = quoteCfg.card || {};
      var min = Math.max(0, m.total - (c.max || 20000)), max = Math.max(0, m.total - (c.min || 18000));
      rows += '<div class="sub"><span>제휴카드 선택 시</span><b>약 ' + won(min) + '~' + won(max) + '</b></div>';
    }
    var note = m.seonyak
      ? '선택약정은 월 요금 25% 할인으로 계산한 예시입니다. 정확한 조건은 카톡·매장 상담으로 확인해 주세요.'
      : '요금제 유지 기간 6개월 이후 변경 가능 · 중가·저가 요금제는 지원금이 달라 별도 견적이 필요합니다.';
    return '<div class="fr-monthly"><p class="fm-k">월 예상 납부액 미리보기</p><div class="fm-grid">' + rows + '</div>' +
      '<p class="fm-note">' + note + '</p></div>';
  }

  /* ── 지금 고른 조건 ─────────────────────────────────────── */
  function pickBar() {
    var chips = [state.carrier, typeLabel(state.type),
      state.discount === 'gongsi' ? '공시지원금(공통지원금)' : '선택약정 25%',
      state.pay === 'cash' ? '현금완납' : '할부개통',
      planTier(state.plan).label || ''];
    if (state.card) chips.push('제휴카드 청구할인');
    if (state.bundle) chips.push('인터넷+TV 결합');
    if (state.mvno) chips.push('알뜰폰 문의');
    return '<div class="fr-pick"><span class="fp-k">내가 고른 조건</span>' +
      chips.filter(Boolean).map(function (c) {
        return '<span class="fp-chip">' + esc(c) + '</span>';
      }).join('') + '</div>';
  }

  function matchCard(o) {
    var idx = ((prices.offers[state.carrier] || {})[state.type] || []).indexOf(o);
    var m = monthlyFor(o);
    var priceLabel = m.seonyak ? '선택약정 기기값' : (state.pay === 'install' ? '할부 기기값' : '현금완납가');
    var priceValue = (m.seonyak || state.pay === 'install') ? wonSigned(m.base) : esc(o.text);
    var totalSub = '요금제 ' + won(m.planMonthly) +
      (m.seonyak ? ' − 선택약정 25%' : '') +
      (state.pay === 'install' ? ' + 기기 할부 24개월' : ' · 기기값 별도');
    var calcRows = m.seonyak
      ? '<div><span>현금완납가</span><b>' + wonSigned(o.final) + '</b></div>' +
        '<div><span>공시지원금 (미적용)</span><b>+' + esc(o.commonMan) + '만원</b></div>' +
        '<div><span>선택약정 기기값</span><b>' + wonSigned(m.device) + '</b></div>'
      : '<div><span>출고가</span><b>' + esc(o.priceMan) + '만원</b></div>' +
        '<div><span>공통지원금</span><b>−' + esc(o.commonMan) + '만원</b></div>' +
        '<div><span>매장 추가지원금</span><b>−' + esc(o.storeMan) + '만원</b></div>' +
        (state.pay === 'install' ? '<div><span>할부 개통</span><b>+5만원</b></div>' : '');
    return '<article class="fr-match' + (o.cash ? ' cash' : '') + '">' +
      '<div class="fr-top">' +
        '<div class="fr-name"><h3>' + esc(o.model) + '</h3>' +
          '<p>' + esc(state.carrier) + ' · ' + typeLabel(state.type) + ' · ' + esc(o.plan.name) + '</p></div>' +
        '<div class="fr-price"><span>' + priceLabel + '</span><b>' + priceValue + '</b></div>' +
      '</div>' +
      '<div class="fr-total">' +
        '<span>내 조건 기준 월 예상 납부액</span>' +
        '<strong>' + won(m.total) + '</strong>' +
        '<small>' + totalSub + '</small>' +
      '</div>' +
      '<div class="fr-calcs">' + calcRows + '</div>' +
      monthlyBlock(o, m) +
      (state.bundle ? '<p class="fr-bundle">인터넷+TV 결합 조건도 함께 상담해 드립니다.</p>' : '') +
      (state.mvno ? '<p class="fr-bundle">알뜰폰(MVNO) 개통 문의도 함께 넣어 상담해 드립니다.</p>' : '') +
      '<div class="fr-actions">' +
        '<button type="button" class="btn btn-ghost btn-sm" data-open="' + idx + '">ⓘ 조건 자세히 보기</button>' +
        '<a class="btn btn-ghost btn-sm" href="' + esc(kakaoHref()) + '" target="_blank" rel="noopener">카톡 상담</a>' +
        '<a class="btn btn-solid btn-sm" href="' + esc(telHref()) + '">전화 문의</a>' +
      '</div>' +
    '</article>';
  }

  function optionsSummary() {
    var lines = [
      ['기종', state.q || '상담 후 결정'],
      ['통신사', state.carrier],
      ['개통 유형', typeLabel(state.type)],
      ['할인 방식', state.discount === 'gongsi' ? '공시지원금(공통지원금)' : '선택약정 (요금 25% 할인)'],
      ['결제 방식', state.pay === 'cash' ? '현금완납' : '할부개통 (24개월)'],
      ['희망 요금제', planTier(state.plan).label || ''],
      ['제휴카드', state.card ? '선택함 (월 30만원 이상 사용 시 청구할인)' : '미적용'],
      ['인터넷+TV 결합', state.bundle ? '문의' : '해당 없음'],
      ['알뜰폰(MVNO)', state.mvno ? '개통 문의' : '해당 없음']
    ];
    return lines;
  }

  function quoteText() {
    return '[꿀폰 ' + (site.site ? site.site.name : '') + ' 견적 문의]\n' +
      optionsSummary().map(function (r) { return r[0] + ': ' + r[1]; }).join('\n') +
      '\n→ 오늘 시세표와 다른 조건이라 견적 확인 부탁드립니다.';
  }

  function quoteCard(reason) {
    var rows = optionsSummary().map(function (r) {
      return '<div><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>';
    }).join('');
    return '<article class="fr-quote">' +
      '<p class="fr-k">CUSTOM QUOTE</p>' +
      '<h3>선택하신 조건으로 1:1 견적 확인하기</h3>' +
      '<p class="fr-reason">' + esc(reason) + '</p>' +
      '<dl class="fr-summary">' + rows + '</dl>' +
      '<div class="fr-actions">' +
        '<button type="button" class="btn btn-solid" id="copyQuote">조건 복사 후 카톡 문의</button>' +
        '<a class="btn btn-ghost" href="' + esc(telHref()) + '">전화 문의</a>' +
      '</div>' +
      '<p class="fr-copy-msg" id="copyMsg" hidden>조건이 복사됐습니다. 카카오톡 상담창에 붙여넣어 주세요.</p>' +
      '<p class="fr-note">시세표에 없는 기종·조건은 재고와 통신사 정책에 따라 금액이 달라집니다. 상담 후 정확한 금액을 안내드립니다.</p>' +
    '</article>';
  }

  function askCard(model) {
    return '<article class="fr-match is-ask">' +
      '<div class="fr-top">' +
        '<div class="fr-name"><h3>' + esc(model || state.carrier) + '</h3>' +
          '<p>' + esc(state.carrier) + ' · ' + typeLabel(state.type) + '</p></div>' +
        '<div class="fr-price"><span>최종가</span><b>별도 문의</b></div>' +
      '</div>' +
      '<p class="fr-reason">' + esc(state.carrier) + '는 매장에서 별도로 안내드립니다. 재고와 조건을 확인해 바로 알려드립니다.</p>' +
      '<div class="fr-actions">' +
        '<a class="btn btn-ghost" href="' + esc(kakaoHref()) + '" target="_blank" rel="noopener">카톡 상담</a>' +
        '<a class="btn btn-solid" href="' + esc(telHref()) + '">전화 문의</a>' +
      '</div>' +
    '</article>';
  }

  function render() {
    var box = $('#findResult');
    if (!box || !prices) return;

    if (isBlocked(state.carrier)) {
      box.innerHTML = pickBar() + askCard(state.q);
      return;
    }

    var matches = findMatches(state.q);
    var tier = state.plan;

    if (matches.length && tier === 'main') {
      box.innerHTML = pickBar() + '<div class="fr-list">' + matches.slice(0, 3).map(matchCard).join('') + '</div>' +
        cardBlock(matches[0] ? monthlyFor(matches[0]).total : 0);
      bindResult(box);
      return;
    }

    var reason;
    if (!state.q) reason = '기종을 정하지 않으셔도 됩니다. 예산과 쓰시는 패턴을 알려주시면 맞는 기종부터 함께 골라 드립니다.';
    else if (!matches.length) reason = '‘' + state.q + '’ 기종은 오늘 시세표에 없습니다. 재고와 조건을 확인해 견적을 드립니다.';
    else reason = (planTier(tier).label || '선택하신 요금제') + ' 기준으로는 지원금이 달라집니다. 오늘 시세와 함께 비교 견적을 드립니다.';

    box.innerHTML = pickBar() + quoteCard(reason) + cardBlock(0);
    bindResult(box);
  }

  function bindResult(box) {
    box.onclick = function (e) {
      var open = e.target.closest('[data-open]');
      if (open && window.GGUL) {
        window.GGUL.openOffer(state.carrier, state.type, parseInt(open.getAttribute('data-open'), 10));
        return;
      }
      if (e.target.closest('#copyQuote')) copyQuote();
    };
  }

  function copyQuote() {
    var text = quoteText();
    var done = function () {
      var msg = $('#copyMsg');
      if (msg) msg.hidden = false;
      var link = kakaoHref();
      if (link.indexOf('http') === 0) window.open(link, '_blank', 'noopener');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { legacyCopy(text, done); });
    } else {
      legacyCopy(text, done);
    }
  }

  function legacyCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (err) { /* 무시 */ }
    document.body.removeChild(ta);
    done();
  }

  function init() {
    Promise.all([loadJSON('prices.json'), loadJSON('site.json')]).then(function (res) {
      prices = res[0];
      site = res[1];
      branch = (site.branches || [])[0] || {};
      quoteCfg = site.quote || {};
      var keys = Object.keys(prices.offers);
      state.carrier = keys.filter(function (c) { return !isBlocked(c); })[0] || keys[0] || 'SKT';

      buildControls();
      buildChips();
      bindSeg('#findCarrier', 'carrier');
      bindSeg('#findType', 'type');
      bindSeg('#findDiscount', 'discount');
      bindSeg('#findPay', 'pay');
      bindSeg('#findPlan', 'plan');

      var input = $('#findModel');
      if (input) {
        var t;
        input.addEventListener('input', function () {
          clearTimeout(t);
          var v = input.value;
          t = setTimeout(function () { state.q = v.trim(); render(); }, 160);
        });
      }
      var ct = $('#cardToggle');
      if (ct) ct.addEventListener('change', function () { state.card = ct.checked; render(); });
      var bt = $('#bundleToggle');
      if (bt) bt.addEventListener('change', function () { state.bundle = bt.checked; render(); });
      var mt = $('#mvnoToggle');
      if (mt) mt.addEventListener('change', function () { state.mvno = mt.checked; render(); });

      render();
    }).catch(function (err) {
      console.error(err);
      var box = $('#findResult');
      if (box) box.innerHTML = '<p class="fr-empty">검색을 불러오지 못했습니다. 전화로 오늘 시세를 확인해 주세요.</p>';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
