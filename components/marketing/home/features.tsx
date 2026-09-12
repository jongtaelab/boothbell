export function Features() {
    return <>
    <section className={"sec features"} id={"features"} data-tone={"light"}>
    <div className={"wrap"}>
    <div className={"head-split section-heading"}>
    <div>
    <h2 className={"h2 reveal d1"}>{"손님이 주문하면,"}<br />{" "}
    <span className={"mute"}>{"부스의 다음 할 일이 보입니다."}</span>
    </h2>
    </div>
    <p className={"lead reveal d2"}>{"47번 주문의 접수부터 준비 완료까지."}<br />{" "}{"손님과 운영팀이 같은 주문을 보고, 하루의 마감까지 이어갑니다."}</p>
    </div>
    <div className={"feat-block reveal"}>
    <div className={"tabs"} role={"tablist"} aria-label={"기능 화면"}>
    <button className={"tab on"} role={"tab"} id={"t0"} aria-controls={"p0"} aria-selected={"true"}>{"주문"}<span className={"prog"}>
    <i>
    </i>
    </span>
    </button>
    <button className={"tab"} role={"tab"} id={"t1"} aria-controls={"p1"} aria-selected={"false"} tabIndex={-1}>{"확인"}<span className={"prog"}>
    <i>
    </i>
    </span>
    </button>
    <button className={"tab"} role={"tab"} id={"t2"} aria-controls={"p2"} aria-selected={"false"} tabIndex={-1}>{"조리"}<span className={"prog"}>
    <i>
    </i>
    </span>
    </button>
    <button className={"tab"} role={"tab"} id={"t3"} aria-controls={"p3"} aria-selected={"false"} tabIndex={-1}>{"호출"}<span className={"prog"}>
    <i>
    </i>
    </span>
    </button>
    <button className={"tab"} role={"tab"} id={"t4"} aria-controls={"p4"} aria-selected={"false"} tabIndex={-1}>{"마감"}<span className={"prog"}>
    <i>
    </i>
    </span>
    </button>
    </div>
    <div className={"feat-stage"}>
    <div className={"feat-panels"}>
    <div className={"feat-panel on"} role={"tabpanel"} tabIndex={0} id={"p0"} aria-labelledby={"t0"} data-title={"손님이 직접 고르고, 금액은 자동으로."} data-description={"품절 메뉴는 바로 막히고, 결제 방법은 계좌이체와 현금 중에서 손님이 고릅니다."}>
    <div className={"panel ui fp-kiosk"}>
    <div className={"ui-kiosk"}>
    <div className={"k-head"}>
    <b>{"컴공과 주점"}</b>
    <span className={"plain-status"}>{"영업 중"}</span>
    </div>
    <div className={"k-grid c3"}>
    <div className={"k-item sel"}>
    <div className={"k-img t1"}>
    <img src={"/illustrations/food/tteokbokki.webp"} alt={""} width={"400"} height={"400"} loading={"lazy"} decoding={"async"}/>
    </div>
    <div className={"k-body"}>
    <div className={"k-name"}>{"떡볶이"}</div>
    <div className={"k-price"}>{"5,000원"}</div>
    </div>
    </div>
    <div className={"k-item sel"}>
    <div className={"k-img t2"}>
    <img src={"/illustrations/food/sundae.webp"} alt={""} width={"400"} height={"400"} loading={"lazy"} decoding={"async"}/>
    </div>
    <div className={"k-body"}>
    <div className={"k-name"}>{"순대"}</div>
    <div className={"k-price"}>{"4,000원"}</div>
    </div>
    </div>
    <div className={"k-item out"}>
    <div className={"k-img t3"}>
    <img src={"/illustrations/food/eomuk.webp"} alt={""} width={"400"} height={"400"} loading={"lazy"} decoding={"async"}/>
    </div>
    <div className={"k-body"}>
    <div className={"k-name"}>{"어묵"}<span className={"k-sold"}>{"품절"}</span>
    </div>
    <div className={"k-price"}>{"3,000원"}</div>
    </div>
    </div>
    <div className={"k-item sel"}>
    <div className={"k-img t4"}>
    <img src={"/illustrations/food/cola.webp"} alt={""} width={"400"} height={"400"} loading={"lazy"} decoding={"async"}/>
    </div>
    <div className={"k-body"}>
    <div className={"k-name"}>{"콜라"}</div>
    <div className={"k-price"}>{"2,000원"}</div>
    </div>
    </div>
    <div className={"k-item"}>
    <div className={"k-img t5"}>
    <img src={"/illustrations/food/skewer.webp"} alt={""} width={"400"} height={"400"} loading={"lazy"} decoding={"async"}/>
    </div>
    <div className={"k-body"}>
    <div className={"k-name"}>{"닭꼬치"}</div>
    <div className={"k-price"}>{"4,000원"}</div>
    </div>
    </div>
    <div className={"k-item"}>
    <div className={"k-img t6"}>
    <img src={"/illustrations/food/cider.webp"} alt={""} width={"400"} height={"400"} loading={"lazy"} decoding={"async"}/>
    </div>
    <div className={"k-body"}>
    <div className={"k-name"}>{"사이다"}</div>
    <div className={"k-price"}>{"2,000원"}</div>
    </div>
    </div>
    </div>
    </div>
    <div style={{ "padding": "18px", "background": "#fff" }}>
    <p className={"ui-h"} style={{ "fontSize": "17px" }}>{"장바구니"}</p>
    <div className={"k-lines"} style={{ "marginTop": "10px" }}>
    <div>
    <span>{"떡볶이 × 1"}</span>
    <b>{"5,000원"}</b>
    </div>
    <div>
    <span>{"순대 × 1"}</span>
    <b>{"4,000원"}</b>
    </div>
    <div>
    <span>{"콜라 × 2"}</span>
    <b>{"4,000원"}</b>
    </div>
    </div>
    <div className={"k-total"}>
    <span>{"합계"}</span>
    <b>{"13,000원"}</b>
    </div>
    <p style={{ "fontWeight": "700", "color": "var(--i900)", "marginTop": "8px" }}>{"어떻게 결제할까요?"}</p>
    <div className={"k-pay"} style={{ "gridTemplateColumns": "1fr 1fr" }}>
    <div className={"sel"}>
    <svg className={"ic"}>
    <use href={"#i-bank"}>
    </use>
    </svg>
    <b>{"계좌이체"}</b>
    <span>{"스마트폰으로 직접 송금"}</span>
    </div>
    <div>
    <svg className={"ic"}>
    <use href={"#i-cash"}>
    </use>
    </svg>
    <b>{"현금"}</b>
    <span>{"부스에 직접 내기"}</span>
    </div>
    </div>
    <div className={"k-cart"} style={{ "justifyContent": "center", "padding": "12px" }}>
    <span className={"k-cta"} style={{ "flex": "1", "textAlign": "center", "background": "none", "padding": "0" }}>{"주문하기"}</span>
    </div>
    <p className={"k-fine"}>{"부스벨은 결제를 받거나 대신 송금하지 않습니다. 결제는 부스에 직접 해주세요."}</p>
    </div>
    </div>
    </div>
    <div className={"feat-panel"} role={"tabpanel"} tabIndex={0} id={"p1"} aria-labelledby={"t1"} data-title={"입금 확인과 현금 수령을 한 번에."} data-description={"현금은 받은 금액을 넣으면 거스름돈까지 계산하고, 취소된 주문은 직접 돌려줄 금액을 따로 모아 보여줍니다."}>
    <div className={"panel ui ui-app"} style={{ "minHeight": "0" }}>
    <aside className={"ui-side"}>
    <div className={"ui-logo"}>
    <img className={"brand-icon"} src={"/brand/boothbell.png"} alt={""} width={"24"} height={"24"}/>{"부스벨"}</div>
    <nav className={"ui-nav"}>
    <span className={"on"}>
    <svg className={"ic"}>
    <use href={"#i-receipt"}>
    </use>
    </svg>{"주문"}<span className={"cnt"}>{"2"}</span>
    </span>
    <span>
    <svg className={"ic"}>
    <use href={"#i-pot"}>
    </use>
    </svg>{"조리"}</span>
    <span>
    <svg className={"ic"}>
    <use href={"#i-monitor"}>
    </use>
    </svg>{"호출 화면"}</span>
    <span>
    <svg className={"ic"}>
    <use href={"#i-list"}>
    </use>
    </svg>{"메뉴"}</span>
    <span>
    <svg className={"ic"}>
    <use href={"#i-chart"}>
    </use>
    </svg>{"마감·리포트"}</span>
    </nav>
    </aside>
    <div className={"ui-main"} style={{ "position": "relative", "paddingBottom": "70px" }}>
    <div className={"ui-top"}>
    <p className={"ui-h"}>{"주문"}</p>
    <span className={"plain-status"}>{"실시간"}</span>
    </div>
    <div className={"ui-refund"}>
    <span>{"환불 1건 · 4,000원"}</span>
    <span>{"›"}</span>
    </div>
    <div className={"ui-seg"}>
    <span className={"on"}>{"결제 대기 2"}</span>
    <span className={"dg"}>{"환불 필요 1"}</span>
    <span>{"취소 1"}</span>
    </div>
    <div className={"ui-cards"}>
    <div className={"ui-card"}>
    <div className={"ui-row"}>
    <div className={"ui-qn"}>{"47"}</div>
    <div>
    <div className={"ui-meta"}>
    <span className={"bd"}>{"이체"}</span>
    <span className={"ui-amt"}>{"13,000원"}</span>
    </div>
    <p className={"ui-items"}>{"떡볶이 1, 순대 1, 콜라 2"}</p>
    <p className={"ui-time"}>{"접수 19:09"}</p>
    </div>
    </div>
    <div className={"ui-act"}>
    <span className={"ui-btn"}>{"입금 확인"}</span>
    <span className={"ui-btn gh"}>{"취소"}</span>
    </div>
    </div>
    <div className={"ui-card"}>
    <div className={"ui-row"}>
    <div className={"ui-qn"}>{"48"}</div>
    <div>
    <div className={"ui-meta"}>
    <span className={"bd"}>{"현금"}</span>
    <span className={"ui-amt"}>{"8,000원"}</span>
    </div>
    <p className={"ui-items"}>{"어묵 2, 콜라 1"}</p>
    <p className={"ui-time"}>{"접수 19:08"}</p>
    </div>
    </div>
    <div className={"ui-act"}>
    <span className={"ui-btn"}>
    <svg className={"ic"}>
    <use href={"#i-cash"}>
    </use>
    </svg>{"현금 받음"}</span>
    <span className={"ui-btn gh"}>{"취소"}</span>
    </div>
    </div>
    </div>
    <div className={"ui-toast"}>
    <svg className={"ic"}>
    <use href={"#i-check"}>
    </use>
    </svg>{"52번 현금 10,000원 받음 · 거스름돈 2,000원"}</div>
    </div>
    </div>
    </div>
    <div className={"feat-panel"} role={"tabpanel"} tabIndex={0} id={"p2"} aria-labelledby={"t2"} data-title={"무엇을 몇 개 만들지 한눈에."} data-description={"메뉴별로 대기·조리 중 수량을 모아 보고, 완료를 누르면 그 번호가 부스 앞 호출 화면으로 넘어갑니다."}>
    <div className={"panel ui ui-app"} style={{ "minHeight": "0" }}>
    <aside className={"ui-side"}>
    <div className={"ui-logo"}>
    <img className={"brand-icon"} src={"/brand/boothbell.png"} alt={""} width={"24"} height={"24"}/>{"부스벨"}</div>
    <nav className={"ui-nav"}>
    <span>
    <svg className={"ic"}>
    <use href={"#i-receipt"}>
    </use>
    </svg>{"주문"}</span>
    <span className={"on"}>
    <svg className={"ic"}>
    <use href={"#i-pot"}>
    </use>
    </svg>{"조리"}<span className={"cnt"}>{"4"}</span>
    </span>
    <span>
    <svg className={"ic"}>
    <use href={"#i-monitor"}>
    </use>
    </svg>{"호출 화면"}</span>
    <span>
    <svg className={"ic"}>
    <use href={"#i-list"}>
    </use>
    </svg>{"메뉴"}</span>
    <span>
    <svg className={"ic"}>
    <use href={"#i-chart"}>
    </use>
    </svg>{"마감·리포트"}</span>
    </nav>
    </aside>
    <div className={"ui-main"}>
    <div className={"ui-top"}>
    <p className={"ui-h"}>{"조리"}</p>
    <span className={"plain-status"}>{"실시간"}</span>
    </div>
    <div className={"ui-sum"}>
    <div className={"ui-sum-h"}>
    <span>{"메뉴별 현황"}</span>
    <span style={{ "color": "var(--i500)" }}>{"접기"}</span>
    </div>
    <div className={"ui-sum-g"}>
    <div>
    <b>{"떡볶이"}</b>
    <span>{"대기 1 · 조리 중 2"}</span>
    </div>
    <div>
    <b>{"순대"}</b>
    <span>{"대기 0 · 조리 중 2"}</span>
    </div>
    <div>
    <b>{"닭꼬치"}</b>
    <span>{"대기 1 · 조리 중 0"}</span>
    </div>
    </div>
    </div>
    <div className={"ui-seg"}>
    <span className={"on"}>{"전체 4"}</span>
    <span>{"조리 대기 1"}</span>
    <span>{"조리 중 3"}</span>
    <span>{"완료 12"}</span>
    </div>
    <div className={"ui-cards"}>
    <div className={"ui-card"}>
    <div className={"ui-row"}>
    <div className={"ui-qn"}>{"47"}</div>
    <div>
    <div className={"ui-meta"}>
    <span className={"bd cook"}>{"조리 중"}</span>
    <span className={"bd"}>{"이체"}</span>
    </div>
    <p className={"ui-items"} style={{ "fontWeight": "600" }}>{"떡볶이 1, 순대 1, 콜라 2"}</p>
    </div>
    </div>
    <div className={"ui-act"}>
    <span className={"ui-btn"}>{"완료"}</span>
    <span className={"ui-btn gh"}>{"취소"}</span>
    </div>
    </div>
    <div className={"ui-card"}>
    <div className={"ui-row"}>
    <div className={"ui-qn"}>{"54"}</div>
    <div>
    <div className={"ui-meta"}>
    <span className={"bd"}>{"조리 대기"}</span>
    <span className={"bd"}>{"이체"}</span>
    </div>
    <p className={"ui-items"} style={{ "fontWeight": "600" }}>{"떡볶이 1, 닭꼬치 1, 사이다 1"}</p>
    </div>
    </div>
    <div className={"ui-act"}>
    <span className={"ui-btn"}>{"조리 시작"}</span>
    <span className={"ui-btn gh"}>{"취소"}</span>
    </div>
    </div>
    </div>
    </div>
    </div>
    </div>
    <div className={"feat-panel"} role={"tabpanel"} tabIndex={0} id={"p3"} aria-labelledby={"t3"} data-title={"부스 앞에는 번호만 크게."} data-description={"남는 폰이나 노트북을 호출 화면으로 켜 두면 됩니다. 이름이나 전화번호는 표시하지 않습니다."}>
    <div className={"panel ui ui-display"} style={{ "minHeight": "460px" }}>
    <div className={"d-head"}>
    <div>
    <p>{"컴공과 주점"}</p>
    <h4>{"주문 현황"}</h4>
    </div>
    <span>{"자동 갱신 중"}</span>
    </div>
    <p className={"d-h"}>{"준비됐어요"}</p>
    <div className={"d-ready w6"}>
    <div className={"new"}>{"47"}</div>
    <div>{"45"}</div>
    <div>{"44"}</div>
    <div>{"42"}</div>
    <div>{"41"}</div>
    <div>{"39"}</div>
    </div>
    <p className={"d-h g"}>{"준비 중이에요"}</p>
    <div className={"d-cook w12"}>
    <div>{"48"}</div>
    <div>{"49"}</div>
    <div>{"50"}</div>
    <div>{"51"}</div>
    <div>{"52"}</div>
    <div>{"53"}</div>
    <div>{"54"}</div>
    </div>
    <p className={"d-foot"}>{"번호가 보이면 부스에서 주문을 받아 주세요"}</p>
    </div>
    </div>
    <div className={"feat-panel"} role={"tabpanel"} tabIndex={0} id={"p4"} aria-labelledby={"t4"} data-title={"마감은 숫자를 맞추는 일로 끝나게."} data-description={"영업 시작과 마감 사이를 하루로 묶어 완료 주문만 이체·현금으로 나눠 집계하고, 현금 시재도 함께 맞춥니다."}>
    <div className={"panel ui"} style={{ "padding": "22px 26px" }}>
    <div className={"ui-top"}>
    <div>
    <p className={"ui-h"}>{"오늘 영업 리포트"}</p>
    <p className={"ui-sub"}>{"18:00 영업 시작 · 23:40 마감 · 예시 데이터"}</p>
    </div>
    <span className={"ui-btn ol"} style={{ "flex": "0 0 auto", "padding": "0 12px" }}>
    <svg className={"ic"}>
    <use href={"#i-download"}>
    </use>
    </svg>{"정산표 내려받기"}</span>
    </div>
    <div className={"r-kpi"}>
    <div>
    <span>{"완료 주문"}</span>
    <b>{"86건"}</b>
    </div>
    <div>
    <span>{"매출"}</span>
    <b>{"412,000원"}</b>
    </div>
    <div>
    <span>{"이체"}</span>
    <b>{"286,000원"}</b>
    </div>
    <div>
    <span>{"현금"}</span>
    <b>{"126,000원"}</b>
    </div>
    </div>
    <div className={"r-bar"}>
    <i style={{ "width": "69.4%" }}>
    </i>
    <i style={{ "width": "30.6%" }}>
    </i>
    </div>
    <div className={"r-leg"}>
    <span>
    <i style={{ "background": "var(--b700)" }}>
    </i>{"이체 69%"}</span>
    <span>
    <i style={{ "background": "var(--b200)" }}>
    </i>{"현금 31%"}</span>
    </div>
    <div className={"r-two"}>
    <div className={"r-box"}>
    <h5>{"현금 시재"}</h5>
    <div className={"r-line"}>
    <span>{"시작 시재"}</span>
    <span>{"50,000원"}</span>
    </div>
    <div className={"r-line"}>
    <span>{"현금 매출"}</span>
    <span>{"+126,000원"}</span>
    </div>
    <div className={"r-line t"}>
    <span>{"있어야 할 현금"}</span>
    <span>{"176,000원"}</span>
    </div>
    <div className={"r-line"}>
    <span>{"실제로 센 현금"}</span>
    <span className={"r-ok"}>{"176,000원 · 일치"}</span>
    </div>
    </div>
    <div className={"r-box"}>
    <h5>{"메뉴별 판매"}</h5>
    <div className={"r-line"}>
    <span>{"떡볶이"}</span>
    <span>{"38개 · 190,000원"}</span>
    </div>
    <div className={"r-line"}>
    <span>{"순대"}</span>
    <span>{"24개 · 96,000원"}</span>
    </div>
    <div className={"r-line"}>
    <span>{"어묵"}</span>
    <span>{"22개 · 66,000원"}</span>
    </div>
    <div className={"r-line"}>
    <span>{"콜라"}</span>
    <span>{"30개 · 60,000원"}</span>
    </div>
    </div>
    </div>
    </div>
    </div>
    </div>
    </div>
    <div className={"feat-foot"}>
    <p className={"feat-cap"}>
    <b>{"손님이 직접 고르고, 금액은 자동으로."}</b>
    <span>{"품절 메뉴는 바로 막히고, 결제 방법은 계좌이체와 현금 중에서 손님이 고릅니다."}</span>
    </p>
    <div className={"feat-nav"}>
    <button type={"button"} className={"auto-toggle"} aria-label={"기능 화면 자동 전환 켜기"} aria-pressed={"false"}>{"자동 보기"}</button>
    <button type={"button"} className={"prev"} aria-label={"이전 기능"}>
    <svg className={"ic"}>
    <use href={"#i-left"}>
    </use>
    </svg>
    </button>
    <button type={"button"} className={"next"} aria-label={"다음 기능"}>
    <svg className={"ic"}>
    <use href={"#i-right"}>
    </use>
    </svg>
    </button>
    </div>
    </div>
    <p className={"sample"}>{"기능을 설명하기 위한 예시 화면입니다. 탭을 눌러 차례로 살펴보세요."}</p>
    </div>
    </div>
    </section>
  </>;
}
