/* 꿀폰 홈페이지 — 데이터(prices.json, site.json)를 읽어 화면을 채운다.
   시세는 prices.json 하나만 바꾸면 그대로 반영된다.
   지점별 제약(남포동점은 SK 사전승낙 없음 → SK 가격 미표시, 별도 문의)은
   site.json 의 branches[].blocked 에서 읽는다. */
(function () {
  'use strict';

  var state = { prices: null, site: null, carrier: 'SKT', type: 'MNP', branch: null };
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var won = function (n) { return Number(n).toLocaleString('ko-KR') + '원'; };

  function loadJSON(path) {
    return fetch(path, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(path + ' ' + r.status);
      return r.json();
    });
  }

  function branch() {
    if (!state.site || !state.site.branches) return {};
    return state.site.branches.filter(function (b) { return b.id === state.branch; })[0] || state.site.branches[0];
  }
  function b_skNote() { return (branch().skNote || '').trim(); }
  function isBlocked(carrier) {
    var b = branch();
    return (b.blocked || []).indexOf(carrier) !== -1;
  }

  /* ── 공통 정보(지점·링크) ─────────────────────────────── */
  function applySite() {
    var s = state.site;
    if (!s) return;
    var main = (s.branches || [])[0] || {};
    var tel = main.phone ? 'tel:' + main.phone : '#visit';
    var kakao = (s.links && s.links.kakao) || tel;

    // 지점 하나짜리 홈페이지: 제목·소개·머리말 지점명을 이 파일에 맞춘다.
    if (s.site) {
      if (s.site.pageTitle) document.title = s.site.pageTitle;
      var md = document.querySelector('meta[name="description"]');
      if (md && s.site.metaDescription) md.setAttribute('content', s.site.metaDescription);
      var ogT = document.querySelector('meta[property="og:title"]');
      if (ogT && s.site.ogTitle) ogT.setAttribute('content', s.site.ogTitle);
      var ogD = document.querySelector('meta[property="og:description"]');
      if (ogD && s.site.ogDescription) ogD.setAttribute('content', s.site.ogDescription);
    }
    $$('[data-branch-sub]').forEach(function (n) {
      n.textContent = (s.site && s.site.name) || main.name || '';
    });

    $$('[data-tel]').forEach(function (a) { a.href = tel; });
    $$('[data-phone]').forEach(function (n) { n.textContent = main.phoneDisplay || ''; });
    $$('[data-kakao]').forEach(function (a) {
      a.href = kakao;
      if (kakao.indexOf('tel:') === 0) a.setAttribute('aria-label', '전화 상담');
    });
    $$('[data-slogan]').forEach(function (n) { n.textContent = s.brand.slogan; });
    $$('[data-hours-note]').forEach(function (n) { n.textContent = main.hours || ''; });

    var daangnBtn = $('#daangnBtn');
    if (daangnBtn && main.daangn) daangnBtn.href = main.daangn;

    if (s.links && s.links.approvalLetter) {
      var link = $('#approvalLink');
      if (link) { link.href = s.links.approvalLetter; link.hidden = false; }
      $$('[data-approval]').forEach(function (a) { a.href = s.links.approvalLetter; });
    }
    // 상담 신청서(스모어 등) 링크가 site.json 에 들어오면 그 링크로, 없으면 카톡 접수로 연결한다.
    var formUrl = ((s.links && s.links.form) || '').trim();
    var formDoor = $('#doorForm'), formBtn = $('#formBtn');
    if (formBtn) {
      if (formUrl) { formBtn.href = formUrl; formBtn.textContent = '신청서 작성하기'; }
      else if (kakao) { formBtn.href = kakao; formBtn.textContent = '카톡으로 신청하기'; formBtn.removeAttribute('target'); }
    }
    if (formDoor && (formUrl || kakao)) formDoor.hidden = false;
    $$('[data-daangn]').forEach(function (a) { if (main.daangn) a.href = main.daangn; });

    var legal = $('#legalBranches');
    if (legal) {
      legal.innerHTML = s.branches.map(function (b) {
        return '<p>' + esc(b.name) + ' · ' + esc(b.legal || '') + ' · 사업자등록번호 ' + esc(b.businessNo || '') + '</p>';
      }).join('');
    }
  }

  /* ── 오늘의 대표 조건 ─────────────────────────────────── */
  function renderBoard() {
    var p = state.prices;
    var list = $('#boardList');
    if (!p || !p.offers) return;
    var all = [];
    Object.keys(p.offers).forEach(function (c) {
      if (isBlocked(c)) return;
      Object.keys(p.offers[c]).forEach(function (t) {
        p.offers[c][t].forEach(function (o) { all.push({ o: o, c: c, t: t }); });
      });
    });
    all.sort(function (a, b) { return a.o.final - b.o.final; });
    list.innerHTML = all.slice(0, 3).map(function (x) {
      var typeLabel = x.t === 'MNP' ? '번호이동' : '기기변경';
      return '<li class="board-row' + (x.o.cash ? ' cash' : '') + '">' +
        '<span class="m">' + esc(x.o.model) + '</span>' +
        '<span class="s">' + esc(x.c) + ' · ' + typeLabel + '</span>' +
        '<span class="v">' + esc(x.o.text) + '</span>' +
        '</li>';
    }).join('');
  }

  /* ── 세그먼트 ─────────────────────────────────────────── */
  function segHTML(items, current, labelKey) {
    return items.map(function (it) {
      var sel = it.key === current;
      return '<button role="tab" data-key="' + esc(it.key) + '" aria-selected="' + sel + '" tabindex="' + (sel ? 0 : -1) + '">' +
        esc(it[labelKey]) + '</button>';
    }).join('');
  }

  function bindSeg(sel, onChange) {
    var box = $(sel);
    if (!box) return;
    box.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-key]');
      if (!btn) return;
      onChange(btn.getAttribute('data-key'));
    });
    box.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      var btns = $$('button', box);
      var i = btns.indexOf(document.activeElement);
      if (i === -1) return;
      e.preventDefault();
      var next = btns[(i + (e.key === 'ArrowRight' ? 1 : btns.length - 1)) % btns.length];
      next.focus();
      next.click();
    });
  }

  function buildSegs() {
    var p = state.prices;
    if (!p || !state.site) return;

    var branches = state.site.branches.map(function (b) { return { key: b.id, label: b.name }; });
    var carriers = Object.keys(p.offers).map(function (c) { return { key: c, label: c }; });

    var bTabs = $('#branchTabs');
    if (bTabs) {
      if (branches.length > 1) {
        bTabs.innerHTML = segHTML(branches, state.branch, 'label');
        bindSeg('#branchTabs', function (k) {
          state.branch = k;
          buildSegs(); renderTable(); renderBoard(); renderEquation(); renderNotes();
        });
      } else {
        bTabs.hidden = true;
      }
    }
    $('#carrierTabs').innerHTML = segHTML(carriers, state.carrier, 'label');
    $('#typeTabs').innerHTML = segHTML(p.types, state.type, 'label');

    bindSeg('#carrierTabs', function (k) { state.carrier = k; buildSegs(); renderTable(); renderNotes(); });
    bindSeg('#typeTabs', function (k) { state.type = k; buildSegs(); renderTable(); });
  }

  /* ── 시세표 ───────────────────────────────────────────── */
  function renderTable() {
    var p = state.prices;
    var body = $('#priceBody');
    if (!p) return;
    var rows = (p.offers[state.carrier] || {})[state.type] || [];
    var blocked = isBlocked(state.carrier);
    var storageTag = p.basis.indexOf('·') > -1 ? p.basis.split('·')[1].trim() : '256GB';

    var note = $('#branchNote');
    if (note) { note.textContent = (b_skNote()); note.hidden = !note.textContent; }

    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="5" class="empty">오늘 등록된 조건이 없습니다. 전화로 확인해 주세요.</td></tr>';
      return;
    }

    body.innerHTML = rows.map(function (o, i) {
      var head = '<td class="td-model">' +
        '<span class="model-name">' + esc(o.model) + '</span>' +
        (blocked ? '' :
          '<button class="cond-btn" data-cond="' + i + '" aria-label="' + esc(o.model + ' 조건 자세히 보기') + '">' +
            '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.6" stroke="currentColor" stroke-width="1.3"/><path d="M8 7.2v4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><circle cx="8" cy="4.9" r=".85" fill="currentColor"/></svg>조건</button>') +
        '<span class="model-meta">' + esc(o.code) + ' · ' + esc(storageTag) + '</span></td>';

      if (blocked) {
        return '<tr class="offer is-ask">' + head +
          '<td class="td-ask" colspan="4">별도 문의</td></tr>';
      }
      return '<tr class="offer" data-i="' + i + '">' + head +
        '<td class="c-price">' + esc(o.priceMan) + '만</td>' +
        '<td class="c-gongsi">' + esc(o.commonMan) + '만</td>' +
        '<td class="c-extra">' + esc(o.storeMan) + '만</td>' +
        '<td class="td-final' + (o.cash ? ' cash' : '') + '">' + esc(o.text) + '</td></tr>';
    }).join('');

    body.onclick = function (e) {
      if (blocked) return;
      var btn = e.target.closest('[data-cond]');
      var tr = e.target.closest('tr.offer');
      if (!btn && !tr) return;
      openCond(parseInt((btn || tr).getAttribute(btn ? 'data-cond' : 'data-i'), 10));
    };
  }

  /* ── 조건 모달 ────────────────────────────────────────── */
  function openCond(i) {
    var p = state.prices;
    var o = ((p.offers[state.carrier] || {})[state.type] || [])[i];
    if (!o || isBlocked(state.carrier)) return;
    var dlg = $('#condDialog');
    var typeLabel = state.type === 'MNP' ? '번호이동' : '기기변경';
    var b = branch();

    $('#dlgTitle').textContent = o.model;
    $('#dlgSub').textContent = b.name + ' · ' + state.carrier + ' · ' + typeLabel + ' · ' + o.code;

    $('#dlgBody').innerHTML =
      '<dl class="dlg-sum">' +
        '<div><dt>출고가</dt><dd>' + won(o.price) + '</dd></div>' +
        '<div><dt>공통지원금</dt><dd>−' + won(o.common) + '</dd></div>' +
        '<div><dt>매장 추가지원금</dt><dd>−' + won(o.store) + '</dd></div>' +
        '<div class="final' + (o.cash ? ' cash' : '') + '"><dt>현금완납가</dt><dd>' + esc(o.text) + '</dd></div>' +
      '</dl>' +
      (o.cash ? '<p class="dlg-note">‘-’(마이너스) 금액은 매장에서 지급하는 차비입니다(부가세 10% 차감 반영).</p>' : '') +
      '<p class="dlg-calc">' + esc(o.calc) + '</p>' +
      '<ul class="dlg-list">' +
        '<li>요금제 : ' + esc(o.plan.text) + ' (' + esc(o.plan.after) + ')</li>' +
        '<li>부가서비스 : 기본 시세는 부가서비스 미포함 기준입니다. 부가서비스 가입·기타 결합 상품·다른 요금제·알뜰폰 개통은 별도 문의해 주세요.</li>' +
        '<li>결제 : 현금완납 기준입니다. 할부 개통 시 +5만원이 발생하며 연 5.9% 할부이자는 별도입니다.</li>' +
        '<li>선택약정 : 월 요금 25% 할인으로, 기기값은 현금완납가 + 공시지원금으로 계산합니다. 정확한 조건은 카톡·매장 상담으로 확인해 주세요.</li>' +
        '<li>재고·통신사 정책에 따라 금액이 달라질 수 있습니다.</li>' +
      '</ul>';

    var kakao = (state.site && state.site.links && state.site.links.kakao) || '';
    $('#dlgTel').href = b.phone ? 'tel:' + b.phone : '#visit';
    $('#dlgKakao').href = kakao || $('#dlgTel').href;

    if (typeof dlg.showModal === 'function') {
      dlg.showModal();
      document.body.style.overflow = 'hidden';
    }
  }

  function closeCond() {
    var dlg = $('#condDialog');
    if (dlg.open) dlg.close();
    document.body.style.overflow = '';
  }

  /* ── 고지·요금제 ──────────────────────────────────────── */
  function renderNotes() {
    var p = state.prices;
    if (!p) return;
    var b = branch();
    var notices = (p.notices || []).slice();

    var listHTML = notices.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('');
    $('#noticeList').innerHTML = listHTML;
    $('#noticeFull').innerHTML = listHTML;

    var plans = p.plans || {};
    var planKeys = Object.keys(plans).filter(function (c) { return !isBlocked(c); });
    function planRows(v) {
      if (v && v.byType) {
        return ['MNP', 'CHG'].map(function (t) {
          var e = v.byType[t];
          return { name: (t === 'MNP' ? '번호이동 ' : '기기변경 ') + e.name, monthly: e.monthly, keep: e.keep, after: e.after, extras: e.extras };
        });
      }
      return [v];
    }
    $('#planBody').innerHTML = planKeys.map(function (c) {
      return planRows(plans[c]).map(function (v, i) {
        return '<tr>' +
          (i === 0 ? '<td class="carrier" rowspan="' + planRows(plans[c]).length + '">' + esc(c) + '</td>' : '') +
          '<td>' + esc(v.name) + '</td>' +
          '<td class="num">' + Number(v.monthly).toLocaleString('ko-KR') + '원</td>' +
          '<td>' + esc(v.keep) + '</td>' +
          '<td>' + esc(v.after) + '</td>' +
          '<td>' + esc(v.extras) + '</td>' +
        '</tr>';
      }).join('');
    }).join('');

    $('#planInline').innerHTML = '<h3>요금제 유지 조건</h3>' + planKeys.map(function (c) {
      var v = plans[c];
      return planRows(v).map(function (e) {
        return '<p><strong>' + esc(c) + '</strong> ' + esc(e.name) + ' ' + Number(e.monthly).toLocaleString('ko-KR') +
          '원 ' + esc(e.keep) + ' 유지</p>';
      }).join('');
    }).join('');

    $('#condList').innerHTML = (p.conditions || []).map(function (c) {
      return '<div class="cond-item"><dt>' + esc(c.label) + '</dt><dd>' + esc(c.text) + '</dd></div>';
    }).join('');
  }

  /* ── 계산 예시 ────────────────────────────────────────── */
  function renderEquation() {
    var p = state.prices;
    if (!p) return;
    var carrier = Object.keys(p.offers).filter(function (c) { return !isBlocked(c); })[0];
    var o = ((p.offers[carrier] || {}).MNP || [])[0];
    if (!o) return;
    $('#eqRow').innerHTML =
      '<div class="eq-item"><span class="k">출고가</span><span class="n">' + won(o.price) + '</span></div>' +
      '<span class="eq-op">−</span>' +
      '<div class="eq-item"><span class="k">공통지원금</span><span class="n">' + won(o.common) + '</span></div>' +
      '<span class="eq-op">−</span>' +
      '<div class="eq-item"><span class="k">매장 추가지원금</span><span class="n">' + won(o.store) + '</span></div>' +
      '<span class="eq-op">=</span>' +
      '<div class="eq-item result"><span class="k">최종가</span><span class="n">' + esc(o.text) + '</span></div>';
  }

  /* ── 매장 혜택 ────────────────────────────────────────── */
  function renderBenefits() {
    var s = state.site;
    if (!s || !s.benefits) return;
    $('#benefitList').innerHTML = s.benefits.map(function (b) {
      return '<article class="benefit">' +
        '<span class="no">' + esc(b.no) + '</span>' +
        '<div><h3>' + esc(b.title) +
          (b.tag ? '<span class="tag">' + esc(b.tag) + '</span>' : '') +
        '</h3><p>' + esc(b.desc) + '</p></div>' +
      '</article>';
    }).join('');
  }

  /* ── 당근 후기 ────────────────────────────────────────── */
  var STAR = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M8 1.6l1.9 4.1 4.5.5-3.4 3 .9 4.4L8 11.4 4.1 13.6l.9-4.4-3.4-3 4.5-.5z" fill="currentColor"/></svg>';

  function renderReviews() {
    var s = state.site;
    var sec = $('#reviews');
    if (!s || !s.reviews || !s.reviews.length) return;
    var tl = $('#trustList');
    if (tl && s.trustCards) {
      tl.innerHTML = s.trustCards.map(function (c) {
        return '<div class="trust-card"><span class="tk">' + esc(c.k) + '</span>' +
          '<b class="tv">' + esc(c.v) + '</b>' +
          '<span class="td">' + esc(c.d) + '</span></div>';
      }).join('');
    }
    $('#reviewList').innerHTML = s.reviews.map(function (r) {
      return '<a class="review" href="' + esc(r.url) + '" target="_blank" rel="noopener">' +
        '<div class="review-top"><span class="review-branch">' + esc(r.branch) + '</span>' +
          '<span class="review-stars" aria-hidden="true">' + STAR.repeat(5) + '</span></div>' +
        '<div class="review-score"><b>' + esc(r.score) + '</b><span>/ 5.0 · 당근 평점</span></div>' +
        '<div class="review-stats"><span>후기 <b>' + esc(r.count) + '</b>개</span><span>단골 <b>' + esc(r.regulars) + '</b>명</span></div>' +
        '<span class="review-link">당근에서 보기 →</span>' +
      '</a>';
    }).join('');
    sec.hidden = false;
  }

  /* ── 통신사별 요금제 ───────────────────────────────────── */
  function renderPlanTable() {
    var p = state.prices, s = state.site, box = $('#planCards');
    if (!p || !s || !box) return;
    var extra = (s.planTable && s.planTable.extra) || {};
    var carriers = Object.keys(p.plans || {}).filter(function (c) { return !isBlocked(c); });
    if (!carriers.length) { box.parentNode.hidden = true; return; }
    box.classList.toggle('cols-2', carriers.length === 2);
    box.innerHTML = carriers.map(function (c) {
      var pv = p.plans[c];
      var rows = (pv.byType
        ? ['MNP', 'CHG'].map(function (t) {
            var e = pv.byType[t];
            return { name: (t === 'MNP' ? '번호이동 ' : '기기변경 ') + e.name, monthly: e.monthly };
          })
        : [{ name: pv.name, monthly: pv.monthly }]).concat(extra[c] || []);
      return '<article class="plan-card">' +
        '<div class="pc-head"><span class="pc-name">' + esc(c) + '</span>' +
          '<span class="pc-meta">요금제 · 월 요금</span></div>' +
        '<div class="pc-list">' + rows.map(function (r) {
          return '<div class="pc-row"><span class="n">' + esc(r.name) + '</span>' +
            (r.monthly
              ? '<span class="p">' + Number(r.monthly).toLocaleString('ko-KR') + '원</span>'
              : '<span class="p ask">별도 문의</span>') + '</div>';
        }).join('') + '</div></article>';
    }).join('');
  }

  /* ── 판매 상세: 통신사별 조건 ─────────────────────────── */
  function renderDetailCarriers() {
    var p = state.prices, s = state.site, box = $('#detailCarriers');
    if (!p || !s || !box) return;
    var plans = p.plans || {};
    var official = {};
    ((s.officialLinks && s.officialLinks.items) || []).forEach(function (it) { official[it.carrier] = it; });
    var carriers = Object.keys(plans).filter(function (c) { return !isBlocked(c); });
    box.innerHTML = carriers.map(function (c) {
      var v = plans[c], of = official[c] || { links: [] };
      var ptitle = v.byType
        ? '번호이동 ' + esc(v.byType.MNP.name) + ' ' + Number(v.byType.MNP.monthly).toLocaleString('ko-KR') + '원 · 기기변경 ' +
          esc(v.byType.CHG.name) + ' ' + Number(v.byType.CHG.monthly).toLocaleString('ko-KR') + '원'
        : esc(v.name) + ' · ' + Number(v.monthly).toLocaleString('ko-KR') + '원';
      return '<div class="dc">' +
        '<div class="dc-head"><b>' + esc(c) + '</b><span>' + ptitle + '</span></div>' +
        '<ul class="dc-list">' +
          '<li>약정 24개월 · 요금제 ' + esc(v.keep) + ' 유지</li>' +
          '<li>이후 ' + esc(v.after) + '</li>' +
          '<li>' + esc(v.extras) + ' · 제휴카드 선택</li>' +
          '<li>현금완납 기준 · 할부 시 +5만원, 연 5.9% 이자 별도</li>' +
        '</ul>' +
        '<div class="dc-links">' + (of.links || []).map(function (l) {
          return '<a href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + '</a>';
        }).join('') + '</div>' +
      '</div>';
    }).join('');
  }

  /* ── 판매 상세: 사업자 정보 ───────────────────────────── */
  function renderBiz() {
    var s = state.site, box = $('#bizInfo');
    if (!s || !box) return;
    var b = branch();
    var rows = [];
    if (b.legal) rows.push(['사업자명', esc(b.legal)]);
    if (b.ceo) rows.push(['대표자', esc(b.ceo)]);
    if (b.businessNo) rows.push(['사업자번호', esc(b.businessNo)]);
    if (b.address) rows.push(['주소', esc(b.address + (b.addressExtra ? ' ' + b.addressExtra : ''))]);
    if (b.phoneDisplay) rows.push(['전화', '<a href="tel:' + esc(b.phone) + '">' + esc(b.phoneDisplay) + '</a>']);
    if (b.opened) rows.push(['개업일', esc(b.opened)]);
    if (b.carriers && b.carriers.length) rows.push(['취급 통신사', esc(b.carriers.join(' · '))]);
    var appr = (s.links && s.links.approvalLetter) || '';
    if (appr) {
      var id = (appr.match(/PRECON_REQ_ID=([A-Z0-9]+)/) || [])[1] || '';
      rows.push(['무선 사전승낙서', '<a href="' + esc(appr) + '" target="_blank" rel="noopener">' +
        esc(id || '확인하기') + ' · 확인하기</a>']);
    }
    if (b.certNo) rows.push(['인증서 번호', esc(b.certNo)]);
    box.innerHTML = rows.map(function (r) {
      return '<div><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>';
    }).join('');
  }

  /* ── 통신사 공식 지원금·제휴카드 링크 ─────────────────── */
  function renderOfficial() {
    var s = state.site, box = $('#officialGrid');
    if (!s || !box || !s.officialLinks) return;
    box.innerHTML = (s.officialLinks.items || []).map(function (it) {
      return '<article class="of-card">' +
        '<span class="of-carrier">' + esc(it.name) + '</span>' +
        (it.note ? '<span class="of-note">' + esc(it.note) + '</span>' : '') +
        '<div class="of-links">' + (it.links || []).map(function (l) {
          return '<a href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + '</a>';
        }).join('') + '</div></article>';
    }).join('');
  }

  /* ── 지점 카드 ────────────────────────────────────────── */
  function renderBranches() {
    var s = state.site;
    if (!s || !s.branches) return;
    $('#branchGrid').innerHTML = s.branches.map(function (b) {
      var naver = 'https://map.naver.com/p/search/' + encodeURIComponent(b.address);
      var route = 'https://map.kakao.com/link/to/' + encodeURIComponent('꿀폰 ' + b.name) + ',' + b.lat + ',' + b.lng;
      return '<article class="branch">' +
        '<div class="branch-info">' +
          '<div class="branch-top"><span class="branch-name">' + esc(b.name) + '</span>' +
            (b.label ? '<span class="branch-label">' + esc(b.label) + '</span>' : '') + '</div>' +
          '<dl class="branch-dl">' +
            '<div><dt>주소</dt><dd>' + esc(b.address) + '<br><span class="muted">' + esc(b.addressExtra) + '</span></dd></div>' +
            '<div><dt>전화</dt><dd><a href="tel:' + esc(b.phone) + '">' + esc(b.phoneDisplay) + '</a></dd></div>' +
            '<div><dt>영업시간</dt><dd>' + esc(b.hours) + '</dd></div>' +
            '<div><dt>오시는 길</dt><dd>' + esc(b.transit) + '</dd></div>' +
            '<div><dt>당근</dt><dd><a href="' + esc(b.daangn) + '" target="_blank" rel="noopener">★ ' +
              esc(b.rating.score) + ' · 후기 ' + esc(b.rating.reviews) + ' · 단골 ' + esc(b.rating.regulars) + '</a></dd></div>' +
          '</dl>' +
          '<div class="branch-actions">' +
            '<a class="btn btn-ghost btn-sm" href="tel:' + esc(b.phone) + '">전화</a>' +
            '<a class="btn btn-ghost btn-sm" href="' + esc(route) + '" target="_blank" rel="noopener">길찾기</a>' +
            '<a class="btn btn-solid btn-sm" href="' + esc(b.daangn) + '" target="_blank" rel="noopener">당근 단골</a>' +
          '</div>' +
        '</div>' +
        '<a class="branch-map" href="' + esc(naver) + '" target="_blank" rel="noopener" aria-label="' + esc(b.name) + ' 네이버 지도에서 열기">' +
          '<img src="assets/map-' + esc(b.id) + '.png" alt="' + esc(b.name) + ' 위치 지도" width="720" height="400" loading="lazy">' +
          '<span class="map-link">지도에서 보기 →</span>' +
        '</a>' +
      '</article>';
    }).join('');
  }

  /* ── 탭 ───────────────────────────────────────────────── */
  function initTabs() {
    var tabs = [$('#tabPrice'), $('#tabTerms')];
    var panels = [$('#panelPrice'), $('#panelTerms')];
    function select(i) {
      tabs.forEach(function (t, j) {
        t.setAttribute('aria-selected', String(i === j));
        t.tabIndex = i === j ? 0 : -1;
        panels[j].hidden = i !== j;
      });
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { select(i); });
      t.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var n = (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
        tabs[n].focus(); select(n);
      });
    });
    select(0);
    if (location.hash === '#terms-detail') select(1);
  }

  /* ── 채널 코드 복사 ───────────────────────────────────── */
  function initCode() {
    $$('.cb-item').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var code = btn.getAttribute('data-code') || (btn.textContent || '').trim();
        var done = function () {
          btn.classList.add('is-copied');
          setTimeout(function () { btn.classList.remove('is-copied'); }, 1600);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(code).then(done, function () {});
        }
      });
    });
  }

  function initHeader() {
    var head = $('#siteHead');
    var onScroll = function () { head.classList.toggle('is-stuck', window.scrollY > 8); };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    // assets/logo.png 가 있으면 실제 로고로 교체하고, 없으면 벌집 SVG를 그대로 쓴다.
    var logo = $('.brand-logo');
    if (logo) {
      if (logo.complete && logo.naturalWidth > 0) useLogo(logo);
      logo.addEventListener('load', function () { useLogo(logo); });
      logo.addEventListener('error', function () { logo.remove(); });
    }
    function useLogo(img) {
      img.hidden = false;
      var svg = $('.brand-svg');
      if (svg) svg.style.display = 'none';
      var brand = img.closest('.brand');
      if (brand) brand.classList.add('has-logo');
    }
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function openOffer(carrier, type, i) {
    state.carrier = carrier;
    state.type = type;
    buildSegs();
    renderTable();
    openCond(i);
  }
  window.GGUL = { openOffer: openOffer };

  function boot() {
    initHeader();
    initTabs();
    initCode();

    Promise.all([loadJSON('prices.json'), loadJSON('site.json')])
      .then(function (res) {
        state.prices = res[0];
        state.site = res[1];
        state.branch = (state.site.branches && state.site.branches[0].id) || null;
        // 지점에서 취급하지 않는 통신사(SK 별도 문의)는 기본 탭에서 건너뛴다.
        var keys = Object.keys(state.prices.offers || {});
        state.carrier = keys.filter(function (c) { return !isBlocked(c); })[0] || keys[0] || state.carrier;

        var label = state.prices.label || '';
        $$('[data-asof]').forEach(function (n) { n.textContent = label; });
        $$('[data-asof-detail]').forEach(function (n) { n.textContent = label; });
        $$('[data-basis]').forEach(function (n) { n.textContent = state.prices.basis || ''; });

        applySite();
        buildSegs();
        renderBoard();
        renderTable();
        renderNotes();
        renderEquation();
        renderBenefits();
        renderReviews();
        renderBranches();
        renderPlanTable();
        renderOfficial();
        renderDetailCarriers();
        renderBiz();
      })
      .catch(function (err) {
        console.error(err);
        var body = $('#priceBody');
        if (body) body.innerHTML = '<tr><td colspan="5" class="empty">시세표를 불러오지 못했습니다. 전화로 오늘 시세를 확인해 주세요.</td></tr>';
        var board = $('#boardList');
        if (board) board.innerHTML = '<li class="board-row"><span class="m">오늘 시세는 전화로 확인해 주세요</span></li>';
      });

    var dlg = $('#condDialog');
    $('#dlgClose').addEventListener('click', closeCond);
    dlg.addEventListener('close', function () { document.body.style.overflow = ''; });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) closeCond(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
