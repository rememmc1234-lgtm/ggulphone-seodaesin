# 꿀폰 서대신동점 홈페이지

부산 서구 구덕로 327 **꿀폰 서대신동점** 단독 정적 홈페이지입니다. 빌드 도구 없이 `index.html` 하나로 동작하고,
폴더째 GitHub Pages·Netlify·Vercel에 올리면 그대로 서비스됩니다. (남포동점은 `work/ggulphone-web-nampo/` 로 분리)

- 톤: 벌꿀/벌집 모티프, 허니 골드(`#F59E0B`), 애플 화이트 베이스
- 카피: "꿀처럼 달달한 가격, 조건 없이 투명하게"
- 로고: `assets/logo.png`

---

## 1. 폴더

```
work/ggulphone-web-seodaesin/
  index.html               화면 뼈대
  prices.json              ★ 매일 바뀌는 시세 (페이지가 이 파일만 읽음)
  site.json                지점·연락처·링크·혜택·후기·계산기 설정
  assets/
    css/style.css          디자인
    js/app.js              지점·시세표·모달·후기 렌더링
    js/quote.js            기종·조건 검색 + 월 예상 납부액 계산기
    logo.png / favicon.png / map-seodaesin.png / map-nampo.png
    fonts/PretendardVariable.woff2
  tools/
    make_prices.py         단가표 규칙 → prices.json 생성
    preview.py             스크린샷 검증
    check.py               동작 점검(검색·토글·금액 표기)
  preview-*.png            미리보기 캡처
```

## 2. 매일 시세 갱신

```bash
# work/price-sheet 쪽 단가표를 오늘 기준으로 갱신한 뒤
python3 work/ggulphone-web-seodaesin/tools/make_prices.py --as-of 2026-12-10
```

- 통신사별 최고 조건 거래처 자동 선택(거래처 이름은 결과에 남기지 않음)
- 매장 추가지원금 = 거래처 지원금 − 사내 기준액
- 최종가 = 출고가 − 공통지원금 − 매장 추가지원금
- **음수는 `-19만원`처럼 마이너스 금액 그대로**, 양수는 `33만원`
- `‘-’(마이너스) 금액은 매장에서 지급하는 차비…` 설명은 `NOTICES`·모달 문구에서만

요금제 기준(2026-12-09 확정): **SK 베스트109(109,000원) · KT 초이스더블 120(120,000원) · LG U+ 플러스플랜115(115,000원)**,
유지 6개월, **부가서비스 없음(필수 부가 미포함)**. 모두 `tools/make_prices.py` 의 `PLANS`·`NOTICES` 에서 고칩니다.

## 3. `site.json` 주요 키

| 키 | 설명 |
|---|---|
| `site.name` | 지점명(헤더·푸터) |
| `site.pageTitle` / `metaDescription` / `ogTitle` / `ogDescription` | 문서 제목·소개 |
| `links.kakao` | 카톡 상담 `http://pf.kakao.com/_ExhFcn/chat` |
| `links.approvalLetter` | 푸터에 놓는 사전승낙서 링크(LG유플러스·ICT마켓 인증, `PRE0000196439`) |
| `officialLinks.items[]` | 통신사 공식 **요금제·부가서비스**·공시지원금·제휴카드 링크(SKT·KT·LG U+) — `#official` 섹션 |
| `planTable.extra` | 통신사별 요금제표에 추가로 넣을 요금제(`{ "SKT": [{"name":"...","monthly":0}] }`). 비어 있으면 `prices.json` 의 대표 요금제만 표시 |
| `branches[]` | 이 페이지는 **서대신동점 1개만** 들어 있음 (지점 선택 탭 없음) |
| `benefits[]` | 매장 혜택 4개 (충전기·보호필름·투명케이스 기본 제공 등) |
| `reviews[]` | 당근 평점 4.9 · 후기 62 · 단골 93 (실제 프로필 링크) |
| `trustCards[]` | 후기 섹션 상단 신뢰 지표 4칸 |
| `quote.cards` | 통신사별 제휴카드 목록(단말할부형·요금할인형, 카드명·월 할인액·할부이자) — 제로노트 프로모션 기준 |
| `quote.planTiers` / `midMonthly` / `lowMonthly` | 요금제 구간(대표/중가/저가) |

## 4. 화면 구성

1. **히어로** — 오늘의 대표 조건 3건(최종가 낮은 순, 마이너스는 `-19만원`)
2. **내 조건 맞춤 가격 바로 뽑기(`#finder`)** — 히어로 바로 아래. 기종 검색 + 추천 칩,
   통신사·개통유형(번호이동/기기변경)·할인방식(공통지원금/선택약정)·결제방식(현금완납/할부)·희망 요금제,
   **제휴카드(선택) — 통신사별 단말할부형/요금할인형 선택**, **인터넷+TV 결합 문의(선택)**, **알뜰폰 문의(선택)**
   - 결과 위에 `내가 고른 조건` 칩 줄, 결과 카드마다 **내 조건 기준 월 예상 납부액**을 큰 숫자로 강조
   - 오늘 시세표와 같은 조건 → 가격 + `ⓘ 조건` 모달 + **월 예상 납부액**(요금제 + 24개월 할부 5.9%)
   - 그 밖의 기종·중가/저가 요금제·KT 선택약정(단가표 선약 열 없음) → **1:1 문의 카드** + `[해당 요금제로 1:1 문의하기]` / `[전화 문의]`
3. **휴대폰 바꿀 때마다 헷갈리시죠?** — 예산·지원금 비교·고가 요금제 권유 3가지 공감 카드
4. **오늘의 시세표** — 통신사·번호이동/기기변경 탭, 행별 `조건` 모달, 고지 7종, 요금제 유지 조건
5. **통신사별 요금제 · 통신사 공식 요금제/부가서비스/지원금 안내** — 요금제명·월 요금 + 통신사별 공식 링크 4개(SKT·KT·LG U+)
6. **조건을 붙이지 않습니다** — 제휴카드 강매 없음·기기 반납 없음·계산식 공개 + 계산식 예시
7. **매장 혜택** — 충전기·보호필름·투명케이스 기본 제공, 데이터 이전, 사후지원, 예약 상담
8. **당근에서 쌓인 평가** — 평점·후기·단골 수 + 당근 프로필 링크
9. **FAQ 5개** — 제휴카드·반납·번호이동·마이너스(차비) 수령·당일 개통
10. **매장 안내** — 주소·전화·영업시간·지도·길찾기·당근

시세표 기본값은 **공시지원금(공통지원금) + 현금완납**입니다. **내 조건 맞춤 가격**에서
**결제 방식(현금완납/할부개통)** · **할인 방식(공통지원금/선택약정)** 을 고르면 기기값과 월 예상 납부액이 바뀝니다.
시세표 아래에는 **통신사별 요금제**와 **통신사 공식 요금제 · 부가서비스 · 지원금 안내**(요금제·부가서비스·공시지원금·제휴카드 링크) 섹션이 있고,
기종 찾기·가입 조건·FAQ 에 **알뜰폰(MVNO) 개통 문의** 안내가 들어갑니다.

## 4-1. 부가서비스 없음 기준 (2026-12-10)
시세는 **부가서비스 미포함** 기준입니다. 단가표(부가 포함 조건)에서 거래처별 부가 미유치 차감을 빼고 계산합니다.
- SKT 한빛·라온: 부가서비스 강제/차감 없음 → 0원
- KT 오텔·HS: 0원 / 에이딘: 필수팩L 2만 + 폰케어 1만 = 3만원
- LG 빅뱅: 교보+구글원 4만 + V컬러링·벨링 5만 + 폰교체·폰안심 4만 = 13만원
- LG 메타: 12만원
구현: `work/price-sheet/rules.py` 의 `VAS_DEDUCTION`.

## 5. 법적 문구 규칙 (꼭 지킬 것)

- **가격 칸에는 마이너스 금액만**: `-19만원`. `차비 19만` 같은 표기 금지
- **`차비`는 설명 문구에서만**: 하단 고지, 모달 설명, FAQ, 계산식 안내
- **`페이백` 금지**, `성지`·`최저가`·`무조건 무료` 등 단정·과장 표현 금지
- **도매 거래처 이름·리베이트 원액은 HTML·JSON 어디에도 넣지 않음**
- **제휴카드 기본값은 항상 `미적용`** — 통신사별 카드를 고를 때만 기기값(단말할부형)·월 요금(요금할인형)에 반영, "필수 조건 아님" 고지
- **시세표 기본 = 공시지원금 + 현금완납**. 할부개통은 기기값 **+5만원**, **연 5.9%** 이자 별도(계산기 자동 반영)
- **선택약정**: 기기값 = 출고가 − 선택약정 추가지원금(단가표 선약 열 − 15만원), 월 요금 25% 할인 · 정확한 조건은 상담 안내
- **`계약서`·`최종 금액` 류 문구는 쓰지 않는다** (grep 0건 유지)
- **사전승낙서는 푸터 링크만** — 본문·배지·FAQ 에 설명 문구 금지
- **매장 표기는 중립적으로** — 상단 배지 `부산 서대신동 · 휴대폰 전문 매장`, 푸터 사업자 정보 `서대신동점 · 주식회사 꿀폰 · 사업자등록번호 343-88-03426` 만 쓰고, 위탁영업점·대리점 같은 통신사 소속 표기는 넣지 않는다
- **요금제표 섹션은 요금제명·월 요금만** — 정책·지원금·내부 조건 금지
- 필수 고지(요금제명·월요금·유지기간 / 부가서비스 미포함 / 차비 부가세 차감 / 선택약정 계산 / 현금완납·할부 +5만원·5.9% / 재고·정책)는
  `make_prices.py` 의 `NOTICES`·`CONDITION_ROWS` 에서 관리

## 6. 검증

```bash
cd work/ggulphone-web-seodaesin
python3 tools/check.py                     # 동작 점검(검색·토글·금액 표기·견적 카드)
python3 tools/preview.py                   # 전체 스크린샷
python3 tools/preview.py desktop           # 한 단계만
```

산출물: `preview-desktop.png` · `preview-mobile.png` · `preview-desktop-full.png` · `preview-mobile-full.png` ·
`preview-price.png` · `preview-price-minus.png` · `preview-modal.png` · `preview-modal-minus.png` ·
`preview-finder.png` · `preview-calc.png` · `preview-calc-install.png` · `preview-seonyak.png` · `preview-quote.png` ·
`preview-plans.png` · `preview-official.png` · `preview-faq.png` · `preview-mobile-finder.png`

> 이 작업 환경의 크로미움은 시스템 라이브러리(`libnspr4`·`libnss3` 등)가 빠져 있어, 미리 받아 둔 라이브러리 폴더를
> `LD_LIBRARY_PATH` 로 지정해 실행했습니다. 일반 PC(윈도우/맥)에서는 그냥 `python3 tools/preview.py` 로 됩니다.

## 7. 배포

```bash
cd work/ggulphone-web-seodaesin
git init -b main && git add . && git commit -m "꿀폰 서대신동점"
gh repo create ggulphone-web-seodaesin --private --source=. --push
# 공개할 때
gh repo edit --visibility public --accept-visibility-change-consequences
gh api -X POST repos/{owner}/ggulphone-web-seodaesin/pages -f source[branch]=main -f source[path]=/
```

공개 여부·도메인은 사장님이 정할 일이라 이 작업에서는 **푸시하지 않았습니다**.

## 8. 확인이 필요한 것

- 영업시간 `10:00 – 19:00`(일요일·공휴일 방문 전 전화 안내)
- 대표자명은 사업자등록증 기준 확인 후 푸터 추가 권장(현재 상호·사업자번호만)
- 중가/저가 요금제 예시 금액(69,000 / 45,000원)은 계산기 안내용 예시이며, 실제 지원금은 상담 후 확정
- 통신사별 요금제표는 지금은 대표 요금제 1건씩만 있습니다. 새 요금제표 파일이 오면 `site.json` 의 `planTable.extra` 에 요금제명·월 요금을 채우면 그대로 표시됩니다.
