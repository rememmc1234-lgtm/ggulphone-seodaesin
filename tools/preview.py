#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""꿀폰 서대신동점 홈페이지 렌더링 확인 + 미리보기 스크린샷

정적 서버를 임시로 띄워(fetch가 막히지 않도록) 데스크톱 1440x900,
모바일 390x844 화면을 찍는다. 메모리 사정상 단계마다 브라우저를 새로 띄운다.

    python3 tools/preview.py            # 전체
    python3 tools/preview.py desktop    # 한 단계만

결과: preview-desktop.png / preview-mobile.png
      preview-desktop-full.png / preview-mobile-full.png
      preview-price.png / preview-conditions.png / preview-modal.png
      preview-finder.png / preview-calc.png / preview-calc-install.png / preview-seonyak.png
      preview-plans.png / preview-official.png / preview-faq.png / preview-mobile-price.png
"""
import http.server
import os
import socket
import sys
import threading
import time

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

ARGS = ["--no-zygote", "--disable-gpu", "--disable-dev-shm-usage", "--single-process"]

MOBILE_UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
             "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass


def start_server():
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    httpd.daemon_threads = True
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    for _ in range(50):
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.3):
                break
        except OSError:
            time.sleep(0.1)
    return httpd, port


def run_phase(name, url, viewport, dsf, mobile, steps, log):
    """브라우저를 새로 띄워 한 단계만 처리한다."""
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=ARGS)
        ctx = browser.new_context(viewport=viewport, device_scale_factor=dsf, is_mobile=mobile,
                                  has_touch=mobile, locale="ko-KR", timezone_id="Asia/Seoul",
                                  user_agent=MOBILE_UA if mobile else None)
        page = ctx.new_page()
        page.on("console", lambda m: log.append(f"{name} {m.type}: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: log.append(f"{name} pageerror: {e}"))
        page.goto(url, wait_until="load", timeout=60000)
        page.wait_for_timeout(900)
        page.evaluate("document.fonts.ready")
        page.wait_for_timeout(1600)
        steps(page)
        browser.close()
    print(f"  {name} ok", flush=True)


def scroll_all(page):
    page.evaluate("document.documentElement.style.scrollBehavior='auto'")
    h = page.evaluate("document.body.scrollHeight")
    y = 0
    while y < h:
        y += 600
        page.evaluate(f"window.scrollTo(0,{y})")
        page.wait_for_timeout(120)
    page.wait_for_timeout(2500)
    page.evaluate("window.scrollTo(0,0)")
    page.wait_for_timeout(700)


def main():
    httpd, port = start_server()
    url = f"http://127.0.0.1:{port}/index.html"
    log = []
    desktop = {"width": 1440, "height": 900}
    phone = {"width": 390, "height": 844}
    p = lambda n: os.path.join(ROOT, n)

    def s_desktop(page):
        page.screenshot(path=p("preview-desktop.png"), animations="disabled")
        page.locator("#price").screenshot(path=p("preview-price.png"), animations="disabled")
        page.click("#tabTerms")
        page.wait_for_timeout(500)
        page.locator("#price").screenshot(path=p("preview-conditions.png"), animations="disabled")
        page.click("#tabPrice")
        page.wait_for_timeout(300)
        page.click("#priceBody .cond-btn")
        page.wait_for_timeout(500)
        page.screenshot(path=p("preview-modal.png"), animations="disabled")
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        page.click("#carrierTabs button[data-key='KT']")
        page.wait_for_timeout(500)
        page.locator("#price").screenshot(path=p("preview-price-minus.png"), animations="disabled")
        page.click("#priceBody .cond-btn")
        page.wait_for_timeout(500)
        page.screenshot(path=p("preview-modal-minus.png"), animations="disabled")
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)

    def s_desktop_finder(page):
        page.locator("#finder").scroll_into_view_if_needed()
        page.fill("#findModel", "갤럭시 S26")
        page.wait_for_timeout(600)
        page.locator("#finder").screenshot(path=p("preview-finder.png"), animations="disabled")
        page.click("label.switch")
        page.wait_for_timeout(600)
        page.locator("#findResult").screenshot(path=p("preview-calc.png"), animations="disabled")
        page.click("label.switch")
        page.wait_for_timeout(300)
        page.click("#findPay button[data-key='install']")
        page.wait_for_timeout(600)
        page.locator("#findResult").screenshot(path=p("preview-calc-install.png"), animations="disabled")
        page.click("#findPay button[data-key='cash']")
        page.click("#findDiscount button[data-key='seonyak']")
        page.wait_for_timeout(600)
        page.locator("#findResult").screenshot(path=p("preview-seonyak.png"), animations="disabled")
        page.click("#findDiscount button[data-key='gongsi']")
        page.fill("#findModel", "아이폰 17")
        page.wait_for_timeout(600)
        page.locator("#findResult").screenshot(path=p("preview-quote.png"), animations="disabled")
        page.locator("#plans").scroll_into_view_if_needed()
        page.wait_for_timeout(400)
        page.locator("#plans").screenshot(path=p("preview-plans.png"), animations="disabled")
        page.locator("#official").scroll_into_view_if_needed()
        page.wait_for_timeout(400)
        page.locator("#official").screenshot(path=p("preview-official.png"), animations="disabled")
        page.locator("#faq").scroll_into_view_if_needed()
        page.click(".faq-item:nth-child(7) summary")
        page.wait_for_timeout(400)
        page.locator("#faq").screenshot(path=p("preview-faq.png"), animations="disabled")

    def s_desktop_full(page):
        scroll_all(page)
        page.screenshot(path=p("preview-desktop-full.png"), full_page=True, animations="disabled")

    def s_mobile(page):
        page.screenshot(path=p("preview-mobile.png"), animations="disabled")
        page.locator("#price").scroll_into_view_if_needed()
        page.wait_for_timeout(500)
        page.screenshot(path=p("preview-mobile-price.png"), animations="disabled")
        page.click("#priceBody .cond-btn")
        page.wait_for_timeout(500)
        page.screenshot(path=p("preview-mobile-modal.png"), animations="disabled")
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        page.locator("#finder").scroll_into_view_if_needed()
        page.fill("#findModel", "갤럭시 S26")
        page.wait_for_timeout(600)
        page.screenshot(path=p("preview-mobile-finder.png"), animations="disabled")
        r = page.evaluate("""() => {
          const doc = document.documentElement;
          const over = doc.scrollWidth - doc.clientWidth;
          const bad = [];
          document.querySelectorAll('body *').forEach(el => {
            if (el.closest('.table-scroll') || el.tagName === 'IFRAME' || el.classList.contains('skip')) return;
            const b = el.getBoundingClientRect();
            if (b.width > 0 && (b.right > window.innerWidth + 1 || b.left < -1)) bad.push(el.className || el.tagName);
          });
          return {over, bad: [...new Set(bad)].slice(0, 8)};
        }""")
        print("    모바일 가로 넘침:", r["over"], "px", r["bad"] or "")

    def s_mobile_full(page):
        scroll_all(page)
        page.screenshot(path=p("preview-mobile-full.png"), full_page=True, animations="disabled")

    steps = [
        ("desktop", desktop, 2, False, s_desktop),
        ("finder", desktop, 1, False, s_desktop_finder),
        ("desktop-full", desktop, 1, False, s_desktop_full),
        ("mobile", phone, 2, True, s_mobile),
        ("mobile-full", phone, 1, True, s_mobile_full),
    ]
    only = sys.argv[1] if len(sys.argv) > 1 else None
    for name, vp, dsf, mob, fn in steps:
        if only and name != only:
            continue
        try:
            run_phase(name, url, vp, dsf, mob, fn, log)
        except Exception as e:
            print(f"  {name} FAIL: {str(e)[:160]}", flush=True)

    httpd.shutdown()
    print("콘솔 오류:", [e for e in log if "Failed to load resource" not in e] or "없음")
    for f in sorted(os.listdir(ROOT)):
        if f.startswith("preview-") and f.endswith(".png"):
            print(f"  {f}: {os.path.getsize(p(f)) // 1024} KB")


if __name__ == "__main__":
    sys.exit(main())
