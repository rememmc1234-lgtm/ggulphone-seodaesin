#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""홈페이지 동작 점검(헤드리스)
- 시세표 기본 = 공시지원금 + 현금완납, 할부개통 +5만원·연 5.9%
- 선택약정 = 현금완납가 + 공시지원금, 월 요금 25% 할인
- 통신사별 요금제표 · 통신사 공식 링크 · 알뜰폰 문의 · 사전승낙 문구 정리 확인
"""
import http.server, os, sys, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARGS = ["--no-zygote", "--disable-gpu", "--disable-dev-shm-usage", "--single-process"]

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self,*a,**k): super().__init__(*a, directory=ROOT, **k)
    def log_message(self,*a): pass

def serve():
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    s = http.server.ThreadingHTTPServer(("127.0.0.1",0), H); s.daemon_threads=True
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s, s.server_address[1]

def static_checks(fails):
    files = ["index.html", "prices.json", "site.json", "assets/js/app.js", "assets/js/quote.js"]
    for f in files:
        path = os.path.join(ROOT, f)
        if not os.path.exists(path):
            continue
        txt = open(path, encoding="utf-8").read()
        if "최종 기준" in txt or "최종 금액" in txt:
            fails.append(f"{f} 에 시세 최종 금액 문구 남음")
        if "페이백" in txt or "최저가" in txt:
            fails.append(f"{f} 에 금지어(페이백/최저가)")

def main():
    fails=[]
    static_checks(fails)
    httpd, port = serve()
    url=f"http://127.0.0.1:{port}/index.html"
    with sync_playwright() as pw:
        b=pw.chromium.launch(args=ARGS); pg=b.new_page(viewport={"width":1280,"height":900})
        errs=[]
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(url, wait_until="load"); pg.wait_for_timeout(1400)
        def txt(sel):
            return pg.inner_text(sel).strip() if pg.query_selector(sel) else ""
        body = pg.inner_text("body")

        # ── 맞춤 가격: 히어로 바로 아래(고민·시세표보다 위) ──
        if "내 조건 맞춤 가격" not in txt("#finder"): fails.append("맞춤 가격 제목 없음")
        top_f = pg.eval_on_selector("#finder", "el => el.getBoundingClientRect().top + window.scrollY")
        top_p = pg.eval_on_selector("#price", "el => el.getBoundingClientRect().top + window.scrollY")
        top_c = pg.eval_on_selector("#concern", "el => el.getBoundingClientRect().top + window.scrollY")
        if not (top_f < top_p and top_f < top_c): fails.append("맞춤 가격이 히어로 바로 아래가 아님")

        # ── 시세표: 기본이 현금완납 기준 ─────────────────────
        if "-9만원" not in body: fails.append("LG U+ 기본 시세표/히어로에 -9만원(부가서비스 없음 기준) 없음")
        if "차비" in pg.inner_text("#priceTable"): fails.append("시세표에 '차비' 단어")
        if "현금완납가" not in pg.inner_text("#priceTable thead"): fails.append("시세표 머리글이 현금완납가 아님")
        pay = txt(".pay-flag")
        if "현금완납" not in pay or "+5만원" not in pay or "5.9%" not in pay:
            fails.append(f"현금완납·할부 안내 문구 부족: {pay[:60]}")
        if "최종 기준" in body or "최종 금액" in body: fails.append("본문에 시세 최종 금액 문구")

        # ── 통신사별 요금제표 ────────────────────────────────
        cards = pg.query_selector_all("#planCards .plan-card")
        if len(cards) != 3: fails.append(f"요금제 카드 3개 아님: {len(cards)}")
        pt = txt("#planCards")
        for need in ["베스트109", "109,000원", "초이스더블 120", "120,000원", "데이터플랜MAX", "85,000원", "플러스플랜95", "95,000원"]:
            if need not in pt: fails.append(f"요금제표에 '{need}' 없음")
        for bad in ["유지", "지원금", "6개월"]:
            if bad in pt: fails.append(f"요금제표에 정책 문구 '{bad}'")

        # ── 통신사 공식 링크 ────────────────────────────────
        links = pg.eval_on_selector_all("#officialGrid a", "els => els.map(a => a.href)")
        if len(links) != 12: fails.append(f"공식 링크 12개 아님: {len(links)}")
        for need in ["shop.tworld.co.kr/notice", "m.tworld.co.kr/product/renewal/mobileplan/list?filters=F02101",
                     "m.tworld.co.kr/product/mobileplan-add", "www.tworld.co.kr",
                     "help.kt.com/serviceinfo/ShopMobileJoinGuide.do?gubun=sale",
                     "product.kt.com/wDic/index.do?CateCode=6002",
                     "product.kt.com/wDic/index.do?CateCode=6003",
                     "product.kt.com/benefit/membership/web/card.html",
                     "www.lguplus.com/mobile/plan/addon/addon-all", "www.lguplus.com/mobile/plan/mplan/plan-all",
                     "www.lguplus.com", "www.lguplus.com/benefit-affiliate/card-discount"]:
            if not any(need in l for l in links): fails.append(f"공식 링크 누락: {need}")

        # ── 사전승낙: 푸터 링크만 ───────────────────────────
        foot = txt(".site-foot")
        if "사전승낙" in txt("#price"): fails.append("시세표/조건 영역에 사전승낙 설명 남음")
        if "사전승낙" in txt("#terms"): fails.append("조건 영역에 사전승낙 설명 남음")
        if "사전승낙" in txt("#faq"): fails.append("FAQ 에 사전승낙 설명 남음")
        if "사전승낙" not in foot: fails.append("푸터에 사전승낙서 링크 없음")
        if "PRE0000196439" not in (pg.get_attribute("#approvalLink", "href") or ""):
            fails.append("푸터 사전승낙서 링크 주소 다름")

        # ── 알뜰폰 문의 ─────────────────────────────────────
        if "알뜰폰" not in body: fails.append("알뜰폰 개통 문의 안내 없음")

        # ── 검색: 현금완납(기본) ────────────────────────────
        pg.fill("#findModel","갤럭시 S26"); pg.wait_for_timeout(500)
        t=txt("#findResult")
        if "8만원" not in t: fails.append(f"검색 결과 현금완납가(8만원) 없음: {t[:80]}")
        if "현금완납가" not in t: fails.append("검색 카드에 현금완납가 표기 없음")
        if "월 예상 납부액" not in t: fails.append("월 예상 납부액 없음")
        if "109,000원" not in t: fails.append("현금완납 시 월 납부액이 요금제만(109,000원) 아님")
        if "기기 할부금" in t: fails.append("현금완납인데 기기 할부금 표시")

        # ── 할부개통: +5만원 + 5.9% ─────────────────────────
        pg.click("#findPay button[data-key='install']"); pg.wait_for_timeout(500)
        t=txt("#findResult")
        if "할부 기기값" not in t: fails.append("할부개통 선택 시 '할부 기기값' 없음")
        if "123,600원" not in t: fails.append(f"할부 기기값 123,600원(8만원+5만원) 아님: {t[:80]}")
        if "기기 할부금" not in t or "5.9%" not in t: fails.append("할부이자 안내 없음")
        cash_monthly = 109000
        import re
        m = re.search(r"월 예상 납부액\s*([\d,]+)원", t)
        if not m: fails.append("할부 시 월 예상 납부액 없음")
        elif int(m.group(1).replace(",","")) <= cash_monthly:
            fails.append("할부 선택 후 월 납부액이 늘지 않음")
        pg.click("#findPay button[data-key='cash']"); pg.wait_for_timeout(400)

        # ── 제휴카드: 통신사별 단말할부형/요금할인형 선택 ────
        base_price = pg.inner_text(".fr-price b")
        base_total = pg.inner_text(".fr-total strong")
        pg.select_option("#cardType", "installment"); pg.wait_for_timeout(300)
        n_inst = len(pg.query_selector_all("#cardSelect option")) - 1
        if n_inst < 1: fails.append("단말할부형 카드 목록 없음")
        pg.select_option("#cardSelect", "0"); pg.wait_for_timeout(400)
        if pg.inner_text(".fr-price b") == base_price: fails.append("단말할부형 카드가 기기값을 바꾸지 않음")
        pg.select_option("#cardType", "bill"); pg.wait_for_timeout(300)
        pg.select_option("#cardSelect", "0"); pg.wait_for_timeout(400)
        t = txt("#findResult")
        if "요금할인" not in t: fails.append("요금할인형 카드 안내 없음")
        if pg.inner_text(".fr-total strong") == base_total: fails.append("요금할인형 카드가 월 납부액을 바꾸지 않음")
        pg.select_option("#cardType", ""); pg.wait_for_timeout(300)

        # ── 선택약정: 단가표 선약 기준(출고가 − 선약 추가지원금), 25% 할인 ─
        pg.click("#findDiscount button[data-key='seonyak']"); pg.wait_for_timeout(500)
        t=txt("#findResult")
        if "선택약정 기기값" not in t: fails.append("선택약정 기기값 표기 없음")
        if "653,600원" not in t: fails.append(f"SKT 선택약정 기기값 653,600원 아님: {t[:90]}")
        if "25%" not in t: fails.append("선택약정 25% 할인 안내 없음")
        if "81,750원" not in t: fails.append(f"25% 할인 월 요금 81,750원 아님: {t[:90]}")
        if "상담" not in t: fails.append("선택약정 정확한 조건 상담 안내 없음")
        pg.click("#findDiscount button[data-key='gongsi']"); pg.wait_for_timeout(300)

        # ── 미등록 기종 · 저가 요금제 → 견적 카드 ───────────
        pg.fill("#findModel","아이폰 17"); pg.wait_for_timeout(500)
        t3=txt("#findResult")
        if "1:1 문의하기" not in t3: fails.append("미등록 기종 견적 카드 없음")
        if "아이폰 17" not in t3: fails.append("견적 카드에 기종 없음")
        pg.fill("#findModel","갤럭시 S26"); pg.wait_for_timeout(400)
        pg.click("#findPlan button[data-key='low']"); pg.wait_for_timeout(400)
        if "1:1 문의하기" not in txt("#findResult"): fails.append("저가요금제 견적 카드 없음")
        pg.fill("#findModel",""); pg.click("#findPlan button[data-key='main']"); pg.wait_for_timeout(300)

        # ── 부가서비스 · 견적 카드 문구 ─────────────────────
        if "부가서비스 없음" not in body: fails.append("부가서비스 없음 문구 없음")
        if "부가서비스 미포함" not in body: fails.append("부가서비스 미포함 안내 없음")

        # ── 모달 ────────────────────────────────────────────
        pg.click("#tabPrice"); pg.wait_for_timeout(200)
        pg.click("#priceBody .cond-btn"); pg.wait_for_timeout(500)
        dlg = txt("#condDialog")
        if "현금완납가" not in dlg: fails.append("모달에 현금완납가 없음")
        if "+5만원" not in dlg: fails.append("모달에 할부 +5만원 안내 없음")
        if "알뜰폰" not in dlg: fails.append("모달에 알뜰폰 안내 없음")
        pg.keyboard.press("Escape"); pg.wait_for_timeout(300)


        # ── 폰파는녀석들 벤치마킹 구성 요소 ─────────────────
        for sel in ["#detail", "#contact", "#detailCarriers", "#bizInfo", "#approvalLinkInline", "#finder"]:
            if not pg.query_selector(sel): fails.append(f"{sel} 없음")
        n_doors = len(pg.query_selector_all("#contact .door"))
        if n_doors != 4: fails.append(f"상담 문 개수 {n_doors} (4개여야 함)")
        n_dc = len(pg.query_selector_all("#detailCarriers .dc"))
        if n_dc != 3: fails.append(f"통신사별 조건 {n_dc}개 (3개여야 함)")
        if len(pg.query_selector_all("#detail .detail-list li")) != 11:
            fails.append("판매 조건 11개 아님")
        if len(pg.query_selector_all("#contact .cb-item")) != 3:
            fails.append("채널 코드 버튼 3개 아님")
        if len(pg.query_selector_all("#bizInfo > div")) < 6:
            fails.append("사업자 정보 항목 부족")
        if "불법보조금을 지원하지 않습니다" not in txt("#detail"):
            fails.append("불법보조금 미지원 고지 없음")
        if "사전승낙" not in txt("#contact"):
            fails.append("상담 영역에 무선 사전승낙서 없음")
        if "인터넷" in body or "유선" in body:
            fails.append("유선(인터넷) 문구 남음")
        href = pg.get_attribute("#formBtn", "href") or ""
        if not href or href == "#": fails.append("상담 신청서 버튼 링크 비어 있음")

        # ── 콘솔 오류 ───────────────────────────────────────
        pg.reload(wait_until="load"); pg.wait_for_timeout(1000)
        if errs: fails.append(f"pageerror {errs}")
        b.close()
    httpd.shutdown()
    print("실패:" if fails else "모든 점검 통과")
    for f in fails: print(" -", f)
    return 1 if fails else 0

if __name__ == "__main__":
    sys.exit(main())
