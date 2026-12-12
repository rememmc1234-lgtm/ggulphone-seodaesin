#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""브라우저 없이 돌리는 구조 점검 (check.py 의 playwright 판이 안 되는 환경용).

- HTML 태그 균형·id 중복·내부 앵커
- JSON-LD(MobilePhoneStore·FAQPage) 파싱
- 지점 규칙(남포 SK·서대신 문구·사전승낙서 ID)
- 폰파는녀석들 벤치마킹 구성 요소(상담 4문·채널 코드·시세표 보는 법·판매 상세 11조건·사업자 정보·원칙 3)
- 금칙어(페이백·최저가·공짜) 및 유선(인터넷+TV) 문구
"""
import json
import os
import re
import sys
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link",
        "meta", "param", "source", "track", "wbr"}


class Doc(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = []
        self.errors = []
        self.ids = []
        self.hrefs = []
        self.text = []
        self.ld = []
        self._in_ld = False
        self._ld_buf = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if a.get("id"):
            self.ids.append(a["id"])
        if tag == "a" and a.get("href"):
            self.hrefs.append(a["href"])
        if tag == "script" and a.get("type") == "application/ld+json":
            self._in_ld = True
            self._ld_buf = []
        if tag not in VOID:
            self.stack.append(tag)

    def handle_startendtag(self, tag, attrs):
        a = dict(attrs)
        if a.get("id"):
            self.ids.append(a["id"])

    def handle_endtag(self, tag):
        if tag == "script" and self._in_ld:
            self._in_ld = False
            self.ld.append("".join(self._ld_buf))
            if self.stack and self.stack[-1] == "script":
                self.stack.pop()
            return
        if tag in VOID:
            return
        if not self.stack:
            self.errors.append("닫는 태그 과다: </%s>" % tag)
            return
        if self.stack[-1] != tag:
            self.errors.append("태그 불일치: </%s> 인데 열린 태그는 <%s>" % (tag, self.stack[-1]))
            if tag in self.stack:
                while self.stack and self.stack.pop() != tag:
                    pass
        else:
            self.stack.pop()

    def handle_data(self, data):
        if self._in_ld:
            self._ld_buf.append(data)
        else:
            self.text.append(data)


def main():
    fails = []
    site = json.load(open(os.path.join(ROOT, "site.json"), encoding="utf-8"))
    prices = json.load(open(os.path.join(ROOT, "prices.json"), encoding="utf-8"))
    html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
    d = Doc()
    d.feed(html)
    body_text = re.sub(r"\s+", " ", "".join(d.text))

    if d.errors:
        fails += d.errors
    if d.stack:
        fails.append("닫히지 않은 태그: %s" % d.stack)

    dup = sorted({i for i in d.ids if d.ids.count(i) > 1})
    if dup:
        fails.append("id 중복: %s" % dup)

    ids = set(d.ids)
    for href in d.hrefs:
        if href.startswith("#") and len(href) > 1 and href[1:] not in ids:
            fails.append("내부 앵커 대상 없음: %s" % href)

    # JSON-LD
    if len(d.ld) < 2:
        fails.append("JSON-LD 블록이 2개 미만: %d" % len(d.ld))
    types = []
    for block in d.ld:
        try:
            data = json.loads(block)
        except Exception as e:
            fails.append("JSON-LD 파싱 실패: %s" % e)
            continue
        types.append(data.get("@type"))
    for need in ["MobilePhoneStore", "FAQPage"]:
        if need not in types:
            fails.append("JSON-LD %s 없음 (%s)" % (need, types))

    # 지점 규칙
    sid = site["site"]["id"]
    if sid == "nampo":
        for bad in ["서대신", "PRE0000196439", "_ExhFcn", "109,000원", "베스트109"]:
            if bad in html:
                fails.append("남포 페이지에 '%s' 남음" % bad)
        if "PRE0000193103" not in html:
            fails.append("남포 사전승낙서 링크 없음")
        for t in prices["offers"]["SKT"]:
            for o in prices["offers"]["SKT"][t]:
                if o.get("price") is not None or o.get("final") is not None:
                    fails.append("prices.json SK 가격 남음: %s" % o.get("model"))
    else:
        if "PRE0000196439" not in html:
            fails.append("서대신 사전승낙서 링크 없음")
        if "PRE0000193103" in html:
            fails.append("서대신 페이지에 남포 사전승낙서 ID")
    if prices["asOf"] != "2026-12-11":
        fails.append("prices.json asOf 변경됨: %s" % prices["asOf"])
    lg = [o for o in prices["offers"]["LGU+"]["MNP"] if o["model"] == "갤럭시 S26"]
    if not lg or lg[0]["price"] != 1254000:
        fails.append("LG S26 기준가가 기존(1,254,000)과 다름: %s" % (lg[0]["price"] if lg else None))

    # 금칙어 · 유선 문구
    for bad in ["페이백", "최저가", "공짜"]:
        if bad in html:
            fails.append("금지어 '%s'" % bad)
    for f in ["index.html", "assets/js/app.js", "assets/js/quote.js"]:
        t = open(os.path.join(ROOT, f), encoding="utf-8").read()
        if "인터넷" in t or "인터넷+TV" in t:
            fails.append("%s 에 유선(인터넷) 문구" % f)

    # 구성 요소
    checks = [
        ("#contact", 'id="contact"'),
        ("상담 4문", 'class="door-grid"'),
        ("채널 코드", 'class="codebox"'),
        ("시세표 보는 법", 'class="read-guide"'),
        ("판매 상세", 'id="detail"'),
        ("사업자 정보", 'id="bizInfo"'),
        ("통신사별 조건", 'id="detailCarriers"'),
        ("사전승낙서(상담 섹션)", 'id="approvalLinkInline"'),
        ("고객 인용", 'class="voice"'),
        ("원칙 3", 'class="principle"'),
        ("지인소개 마무리", 'class="concern-sign"'),
    ]
    for label, needle in checks:
        if needle not in html:
            fails.append("구성 요소 누락: %s (%s)" % (label, needle))
    if html.count('class="door"') != 4:
        fails.append("상담 문 개수 %d (4개여야 함)" % html.count('class="door"'))
    if html.count('class="cb-item"') != 3:
        fails.append("채널 코드 버튼 %d (3개여야 함)" % html.count('class="cb-item"'))
    if html.count('<li>') < 11:
        fails.append("판매 조건 항목 부족")
    for data in ["data-kakao", "data-tel", "data-phone", "data-daangn", "data-approval"]:
        if data not in html:
            fails.append("데이터 훅 없음: %s" % data)
    for k in ["제휴카드", "부가서비스", "차비", "알뜰폰"]:
        if k not in body_text:
            fails.append("본문 키워드 없음: %s" % k)
    if "불법보조금을 지원하지 않습니다" not in body_text:
        fails.append("불법보조금 미지원 고지 없음")

    print("실패:" if fails else "구조 점검 통과")
    for f in fails:
        print(" -", f)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
