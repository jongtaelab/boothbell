export function Setup() {
    return <>
    <section className={"sec setup"} id={"setup"} data-tone={"light"}>
    <div className={"wrap"}>
    <div className={"head-split section-heading"}>
    <div>
    <h2 className={"h2 reveal d1"}>{"준비는 전날 밤에."}<br />{" "}
    <span className={"mute"}>{"당일에는 켜기만 하세요."}</span>
    </h2>
    </div>
    <p className={"lead reveal d2"}>{"부스 정보와 메뉴를 등록하고, 가진 기기를 연결하세요."}<br />{" "}{"별도 단말기나 앱 설치 없이 브라우저에서 시작합니다."}</p>
    </div>
    <div className={"mobile-story-status"} aria-hidden={"true"}>
    <span>{"준비 순서"}</span>
    <strong><b className={"mobile-step-current"}>{"1"}</b>{" / 3"}</strong>
    <i><span></span></i>
    </div>
    <div className={"stack"} data-scroll-scenes={"3"}>
    <div className={"stack-stage"}>
    <article className={"stack-card"}>
    <div className={"sc-copy"}>
    <span className={"no"}>{"01 / 03"}</span>
    <h3>{"부스와 계좌를"}<br />{" "}{"등록합니다"}</h3>
    <p>{"부스 이름과 손님이 송금할 부스 계좌를 입력하고, 우리 부스에 맞는 주문 처리 단계를 고릅니다. 음료만 파는 부스는 결제 확인과 동시에 완료로 끝낼 수 있습니다."}</p>
    <p className={"sc-foot"}>
    <svg className={"ic"}>
    <use href={"#i-bank"}>
    </use>
    </svg>{"계좌는 손님의 주문 완료 화면에만 표시됩니다"}</p>
    </div>
    <div className={"sc-visual"}>
    <div className={"panel ui"} aria-hidden={"true"}>
    <h4>{"부스 설정"}</h4>
    <p className={"ui-sub"}>{"손님 화면과 호출 화면에 바로 반영됩니다"}</p>
    <div className={"f-row"}>
    <label>{"부스 이름"}</label>
    <div className={"f-in"}>{"컴공과 주점"}</div>
    </div>
    <div className={"f-row"}>
    <label>{"입금 받을 계좌"}</label>
    <div className={"f-grid"}>
    <div className={"f-in"}>{"○○은행"}</div>
    <div className={"f-in"}>{"●●●-●●●●-●●●●"}</div>
    <div className={"f-in"}>{"부스 대표"}</div>
    </div>
    </div>
    <div className={"f-row"}>
    <label>{"주문 처리 단계"}</label>
    <div className={"f-radio sel"}>
    <i>
    </i>
    <div>
    <b>{"3단계"}</b>
    <span>{"결제 확인 → 조리 시작 → 완료 · 조리가 있는 부스"}</span>
    </div>
    </div>
    <div className={"f-radio"}>
    <i>
    </i>
    <div>
    <b>{"2단계"}</b>
    <span>{"결제 확인 → 완료 · 조리 시작 버튼이 필요 없을 때"}</span>
    </div>
    </div>
    <div className={"f-radio"}>
    <i>
    </i>
    <div>
    <b>{"1단계"}</b>
    <span>{"결제 확인하면 바로 완료 · 음료나 즉석 전달"}</span>
    </div>
    </div>
    </div>
    </div>
    </div>
    </article>
    <article className={"stack-card"}>
    <div className={"sc-copy"}>
    <span className={"no"}>{"02 / 03"}</span>
    <h3>{"메뉴를 올리고"}<br />{" "}{"품절은 스위치로"}</h3>
    <p>{"메뉴 이름과 가격을 등록하면 손님 화면에 바로 나타납니다. 재료가 떨어지면 스위치 하나로 품절 처리하고, 모든 주문 태블릿에 즉시 반영됩니다."}</p>
    <p className={"sc-foot"}>
    <svg className={"ic"}>
    <use href={"#i-list"}>
    </use>
    </svg>{"메뉴 이름과 가격을 미리 정리해 두세요"}</p>
    </div>
    <div className={"sc-visual"}>
    <div className={"panel ui"} aria-hidden={"true"}>
    <div className={"ui-top"}>
    <div>
    <h4>{"메뉴"}</h4>
    <p className={"ui-sub"}>{"5개 · 품절 1"}</p>
    </div>
    <span className={"ui-btn"} style={{ "flex": "0 0 auto", "padding": "0 12px" }}>
    <svg className={"ic"}>
    <use href={"#i-plus"}>
    </use>
    </svg>{"메뉴 추가"}</span>
    </div>
    <div style={{ "marginTop": "8px" }}>
    <div className={"m-row"}>
    <span className={"m-thumb t1"}>
    <img src={"/illustrations/food/tteokbokki.webp"} alt={""} width={"400"} height={"400"} loading={"lazy"} decoding={"async"}/>
    </span>
    <div>
    <b>{"떡볶이"}</b>
    <span>{"5,000원"}</span>
    </div>
    <span className={"sw-l"}>{"판매"}</span>
    <span className={"sw"}>
    </span>
    </div>
    <div className={"m-row"}>
    <span className={"m-thumb t2"}>
    <img src={"/illustrations/food/sundae.webp"} alt={""} width={"400"} height={"400"} loading={"lazy"} decoding={"async"}/>
    </span>
    <div>
    <b>{"순대"}</b>
    <span>{"4,000원"}</span>
    </div>
    <span className={"sw-l"}>{"판매"}</span>
    <span className={"sw"}>
    </span>
    </div>
    <div className={"m-row"}>
    <span className={"m-thumb t3"}>
    <img src={"/illustrations/food/eomuk.webp"} alt={""} width={"400"} height={"400"} loading={"lazy"} decoding={"async"}/>
    </span>
    <div>
    <b>{"어묵"}</b>
    <span>{"3,000원"}</span>
    </div>
    <span className={"sw-l"} style={{ "color": "var(--b700)", "fontWeight": "700" }}>{"품절"}</span>
    <span className={"sw on"}>
    </span>
    </div>
    <div className={"m-row"}>
    <span className={"m-thumb t5"}>
    <img src={"/illustrations/food/skewer.webp"} alt={""} width={"400"} height={"400"} loading={"lazy"} decoding={"async"}/>
    </span>
    <div>
    <b>{"닭꼬치"}</b>
    <span>{"4,000원"}</span>
    </div>
    <span className={"sw-l"}>{"판매"}</span>
    <span className={"sw"}>
    </span>
    </div>
    <div className={"m-row"} style={{ "border": "0" }}>
    <span className={"m-thumb t4"}>
    <img src={"/illustrations/food/cola.webp"} alt={""} width={"400"} height={"400"} loading={"lazy"} decoding={"async"}/>
    </span>
    <div>
    <b>{"콜라"}</b>
    <span>{"2,000원"}</span>
    </div>
    <span className={"sw-l"}>{"판매"}</span>
    <span className={"sw"}>
    </span>
    </div>
    </div>
    </div>
    </div>
    </article>
    <article className={"stack-card"}>
    <div className={"sc-copy"}>
    <span className={"no"}>{"03 / 03"}</span>
    <h3>{"태블릿과 폰을"}<br />{" "}{"코드로 연결합니다"}</h3>
    <p>{"주문용 태블릿이나 호출 화면으로 쓸 기기에서 연결 페이지를 열고 6자리 코드를 입력하면 바로 우리 부스 화면이 열립니다. 줄이 길면 태블릿을 한 대 더 연결해 창구를 늘리면 됩니다."}</p>
    <p className={"sc-foot"}>
    <svg className={"ic"}>
    <use href={"#i-tablet"}>
    </use>
    </svg>{"코드는 5분 동안만 유효합니다"}</p>
    </div>
    <div className={"sc-visual"}>
    <div className={"panel ui"} aria-hidden={"true"}>
    <h4>{"기기 연결"}</h4>
    <p className={"ui-sub"}>{"연결할 기기에서 입력할 6자리 코드"}</p>
    <div className={"code"}>
    <span>{"4"}</span>
    <span>{"8"}</span>
    <span>{"2"}</span>
    <span className={"gap"}>
    </span>
    <span>{"9"}</span>
    <span>{"1"}</span>
    <span>{"3"}</span>
    </div>
    <p className={"ui-time"} style={{ "marginTop": "6px", "color": "var(--warn)", "fontWeight": "600" }}>{"4:52 남음"}</p>
    <div style={{ "marginTop": "14px" }}>
    <div className={"dv"}>
    <svg className={"ic"}>
    <use href={"#i-tablet"}>
    </use>
    </svg>
    <div>
    <b>{"주문 태블릿 1"}</b>
    <span>{"입구 왼쪽"}</span>
    </div>
    <em>{"연결됨"}</em>
    </div>
    <div className={"dv"}>
    <svg className={"ic"}>
    <use href={"#i-tablet"}>
    </use>
    </svg>
    <div>
    <b>{"주문 태블릿 2"}</b>
    <span>{"입구 오른쪽"}</span>
    </div>
    <em>{"연결됨"}</em>
    </div>
    <div className={"dv"}>
    <svg className={"ic"}>
    <use href={"#i-monitor"}>
    </use>
    </svg>
    <div>
    <b>{"호출 화면"}</b>
    <span>{"부스 앞 노트북"}</span>
    </div>
    <em>{"연결됨"}</em>
    </div>
    </div>
    </div>
    </div>
    </article>
    </div>
    </div>
    </div>
    </section>
  </>;
}
