#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""꿀폰 홈페이지 - 오늘의 시세 데이터(prices.json) 생성기

매일 쓰는 방법
--------------
1) work/price-sheet/ 의 확정 규칙을 그대로 쓴다.
   - 통신사별 최고 조건 거래처 자동 선택 (거래처는 내부 계산용, 결과에 남기지 않음)
   - 매장 추가지원금 = 거래처 지원금 - 사내 기준액
   - 최종가 = 출고가 - 공통지원금 - 매장 추가지원금
   - 음수 금액(매장 지급, -19만원 형태)은 부가세 10% 차감 후 만원 단위, 양수는 만원 올림
   - 가격 칸에는 마이너스 금액만 쓰고, '차비'라는 말은 고지·모달 설명에서만 쓴다.
2) 단가표가 새로 오면 work/price-sheet 쪽 데이터를 갱신한 뒤 이 스크립트만 실행:
       python3 work/ggulphone-web/tools/make_prices.py --as-of 2026-12-10
3) 결과는 work/ggulphone-web/prices.json 하나. 페이지는 이 파일만 읽는다.

공개 페이지에 절대 넣지 않는 것
-------------------------------
도매 거래처 이름, 리베이트 원액, 내부 마진.
고객에게 보여 주는 값만 남긴다: 출고가 · 공통지원금 · 매장 추가지원금 · 최종가(음수는 -19만원) · 부가세.
"""
import argparse
import datetime as dt
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SITE_DIR = os.path.dirname(HERE)
PRICE_SHEET_DIR = os.path.join(os.path.dirname(SITE_DIR), "price-sheet")

if not os.path.isdir(PRICE_SHEET_DIR):
    sys.exit(f"단가표 규칙 폴더를 찾을 수 없습니다: {PRICE_SHEET_DIR}")
sys.path.insert(0, PRICE_SHEET_DIR)

import rules  # noqa: E402  (work/price-sheet/rules.py)

STORAGE = "256GB"

# 요금제 유지 조건(단가표 표준 요금제). 화면 표와 상세 조건에 그대로 쓴다.
PLANS = {
    "SKT": dict(name="베스트109", monthly=109000, keep="6개월", after="42,000원 이상 요금제로 변경 가능",
                extras="부가서비스 없음"),
    "KT": dict(name="초이스더블 120", monthly=120000, keep="6개월", after="47,000원 이상 요금제로 변경 가능",
               extras="부가서비스 없음"),
    # 2027-01-02 동훈님 확정(홈페이지·채널용 이중 기준): LG U+는 6개월 유지 요금제 자체가 타사 대표 요금제보다
    # 훨씬 저렴하다. 번호이동 = 85군(데이터플랜MAX 85,000원) / 기기변경 = 95군(플러스플랜95 95,000원).
    # 매장 비치용 PPT만 125군(플러스플랜125) 고정.
    "LGU+": dict(name="데이터플랜MAX(번호이동) / 플러스플랜95(기기변경)", monthly=85000, keep="6개월",
                 after="6개월 후 낮은 요금제로 변경 가능", extras="부가서비스 없음",
                 byType={
                     "MNP": dict(name="데이터플랜MAX", monthly=85000, keep="6개월",
                                 after="6개월 후 낮은 요금제로 변경 가능", extras="부가서비스 없음"),
                     "CHG": dict(name="플러스플랜95", monthly=95000, keep="6개월",
                                 after="6개월 후 낮은 요금제로 변경 가능", extras="부가서비스 없음"),
                 }),
}

CARRIERS = [("SK", "SKT"), ("KT", "KT"), ("LG", "LGU+")]
TYPES = [("MNP", "번호이동"), ("CHG", "기기변경")]

# 시세표 화면·모달에 항상 함께 나가는 고지. 문구는 여기서만 고치면 된다.
NOTICES = [
    "LG U+는 6개월 유지 요금제도 번호이동 데이터플랜MAX 85,000원 · 기기변경 플러스플랜95 95,000원으로, 타사 대표 요금제(109~125요금제)보다 훨씬 저렴합니다.",
    "표시 금액은 공시지원금(공통지원금)과 매장 추가지원금을 반영한 현금완납 기준 금액이며, 요금제 유지 조건을 지켜야 합니다.",
    "기본 시세는 부가서비스 미포함 기준입니다. 부가서비스 가입, 기타 결합 상품, 다른 요금제로 개통을 원하시는 경우 별도 문의해 주세요.",
    "‘-’(마이너스) 금액은 매장에서 지급하는 차비(부가세 10% 차감 반영)입니다.",
    "선택약정(요금 25% 할인)으로 개통하면 공시지원금은 적용되지 않습니다. 기기값은 단가표의 선택약정 기준(출고가 − 선택약정 추가지원금)으로 계산하고, 월 요금에서 25%를 할인합니다.",
    "할부 개통 시 추가 +5만원이 발생하며, 연 5.9% 할부이자는 별도입니다.",
    "재고와 통신사 정책에 따라 시세가 변동될 수 있습니다.",
]

CONDITION_ROWS = [
    ("요금제", "대표 요금제와 유지 기간을 지켜야 지원금이 유지됩니다. LG U+는 번호이동 데이터플랜MAX 85,000원 · 기기변경 플러스플랜95 95,000원 6개월 유지 기준입니다."),
    ("부가서비스", "기본 시세는 부가서비스 미포함 기준입니다. 부가서비스·기타 결합 상품·다른 요금제는 별도 문의해 주세요."),
    ("결제 방식", "시세표는 현금완납 기준입니다. 할부 개통 시 +5만원과 연 5.9% 할부이자가 발생합니다."),
    ("선택약정", "선택약정(요금 25% 할인) 개통 시 기기값은 출고가 − 선택약정 추가지원금(단가표 선약 열)으로 계산하고 월 요금에서 25%를 할인합니다."),
    ("재고·정책", "재고와 통신사 정책에 따라 금액이 달라질 수 있습니다."),
]


def man(v):
    """원 -> 만원 표기(소수 1자리, .0 제거). 출고가 등 큰 금액 보조 표기용."""
    s = f"{v / 10000:.1f}"
    return s[:-2] if s.endswith(".0") else s


def final_text(display, cash):
    """최종가 표기: 매장 지급(음수)은 '-19만원', 할부원금은 '33만원'."""
    if cash:
        return f"-{abs(display)}만원"
    return f"{display}만원"


def calc_text(r, common, store):
    """계산식 한 줄. 음수 결과는 부가세 차감을 괄호로 표시하고 -19만원으로 마무리."""
    base = (f"출고가 {r['price']:,} − 공통지원금 {common:,} − 매장 추가지원금 {store:,}")
    if r["final"] < 0:
        return f"{base} = −{abs(r['final']):,}원 (부가세 {r['vat']:,} 차감) → -{abs(r['display'])}만원"
    return f"{base} = {r['final']:,}원 → {r['display']}만원"


def sy_block(r):
    """선택약정 기준 기기값(부가서비스 없음 기준). KT처럼 단가표 선약 열이 없으면 None."""
    sy = r.get("seonyak")
    if not sy:
        return None
    base = f'출고가 {r["price"]:,} − 선택약정 추가지원금 {sy["extra"]:,}'
    if sy["final"] < 0:
        calc = f'{base} = −{abs(sy["final"]):,}원 (부가세 {sy["vat"]:,} 차감) → -{abs(sy["display"])}만원'
    else:
        calc = f'{base} = {sy["final"]:,}원 → {sy["display"]}만원'
    return {
        "final": sy["final"], "display": sy["display"], "extra": sy["extra"],
        "support": sy["support"], "text": sy["text"], "cash": sy["final"] < 0, "calc": calc,
    }


def offer(r):
    label = rules.CARRIER_LABEL[r["carrier"]]
    plan = PLANS[label]
    if plan.get("byType"):
        plan = plan["byType"][r["type"]]
    # 매장 추가지원금 = 고객에게 공개하는 추가지원금. 거래처 지원금 원액은 내보내지 않는다.
    store = r["extra"]
    return {
        "model": r["label"],
        "code": r["code"],
        "price": r["price"],
        "priceMan": man(r["price"]),
        "common": r["gongsi"],
        "commonMan": man(r["gongsi"]),
        "store": store,
        "storeMan": man(store),
        "final": r["final"],
        "display": r["display"],
        "text": final_text(r["display"], r["final"] < 0),
        "cash": r["final"] < 0,
        "vat": r["vat"],
        "calc": calc_text(r, r["gongsi"], store),
        "vas": r.get("vas", 0),
        "seonyak": sy_block(r),
        "plan": {
            "name": plan["name"],
            "monthly": plan["monthly"],
            "keep": plan["keep"],
            "after": plan["after"],
            "extras": plan["extras"],
            "text": f'{plan["name"]} {plan["monthly"]:,}원 {plan["keep"]} 유지',
        },
    }


def build(as_of, note, branch="all"):
    rows = rules.all_rows()
    offers = {}
    for ck, clabel in CARRIERS:
        offers[clabel] = {}
        for tk, _ in TYPES:
            offers[clabel][tk] = [offer(r) for r in rows if r["carrier"] == ck and r["type"] == tk]

    # 남포동점은 SK 사전승낙이 없어 가격을 내보내지 않는다(별도 문의).
    if branch == "nampo":
        for tk in offers.get("SKT", {}):
            for o in offers["SKT"][tk]:
                for k in ("price", "priceMan", "common", "commonMan", "store", "storeMan", "final", "display", "vat"):
                    o[k] = None
                o["seonyak"] = None
                o["text"] = "별도 문의"
                o["calc"] = ""
                o["cash"] = False
                o["ask"] = True

    models, seen = [], set()
    for r in rows:
        if r["model_key"] not in seen:
            seen.add(r["model_key"])
            models.append({"key": r["model_key"], "label": r["model"]["label"]})

    return {
        "asOf": as_of,
        "label": as_of.replace("-", "."),
        "generatedAt": dt.datetime.now().astimezone().isoformat(timespec="seconds"),
        "basis": f"공시지원금(공통지원금) + 현금완납 기준 · {STORAGE} · 번호이동/기기변경",
        "note": note,
        "notices": NOTICES,
        "conditions": [{"label": a, "text": b} for a, b in CONDITION_ROWS],
        "models": models,
        "types": [{"key": k, "label": v} for k, v in TYPES],
        "plans": PLANS,
        "offers": offers,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--as-of", default=None, help="단가표 기준일 (YYYY-MM-DD). 기본: 오늘")
    ap.add_argument("--note", default="", help="시세표 상단에 함께 노출할 한 줄 안내")
    ap.add_argument("--out", default=os.path.join(SITE_DIR, "prices.json"))
    ap.add_argument("--branch", default="all", choices=["all", "seodaesin", "nampo"],
                    help="지점별 공개 범위. nampo 는 SK 가격을 빼고 '별도 문의'로만 낸다.")
    args = ap.parse_args()

    as_of = args.as_of or dt.date.today().isoformat()
    data = build(as_of, args.note, args.branch)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")

    n = sum(len(v) for c in data["offers"].values() for v in c.values())
    priced = [o for c in data["offers"].values() for t in c.values() for o in t if o["final"] is not None]
    best = min(priced, key=lambda o: o["final"]) if priced else None
    print(f"prices.json 생성: {args.out}")
    print(f"  기준일 {data['label']} · {n}개 조합 · 최저 {best['model']} {best['text']}")

    banned = ["페이백", "성지", "최저가", "무조건 무료", "010-3393-2242"]
    raw = json.dumps(data, ensure_ascii=False)
    hits = [w for w in banned if w in raw]
    print("  금지어 검사:", "통과" if not hits else f"발견 {hits}")


if __name__ == "__main__":
    main()
