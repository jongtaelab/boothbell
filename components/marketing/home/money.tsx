export function Money() {
    return <>
    <section className={"sec money"} id={"money"}>
    <div className={"wrap"}>
    <div className={"section-heading reveal"}>
    <h2 className={"h2"}>{"손님 돈은"}<br />{" "}
    <span className={"mute"}>{"부스벨을 거치지 않습니다."}</span>
    </h2>
    <p className={"lead"}>{"계좌이체는 부스 계좌로, 현금은 부스에서 직접."}<br />{" "}{"부스벨은 주문과 상태를 기록합니다."}</p>
    </div>
    <div className={"money-grid"}>
    <div className={"money-copy reveal"}>
    <h3>{"돈은 바로 받고,"}<br />{" "}{"주문은 함께 확인하세요."}</h3>
    <p>{"돈이 처음부터 부스에 있으니,"}<br />{" "}{"축제 뒤 정산금을 기다릴 필요가 없습니다."}</p>
    <dl className={"m-facts"}>
    <div className={"fee-zero"}>
    <dt>{"주문대금 수수료"}</dt>
    <dd>
    <b>{"0원"}</b>
    <span>{"부스벨 서비스 이용료와는 별개입니다."}</span>
    </dd>
    </div>
    <div>
    <dt>{"입금 확인과 환불"}</dt>
    <dd>{"운영자가 직접 확인하고 처리합니다."}</dd>
    </div>
    </dl>
    </div>
    <figure className={"money-map reveal"} aria-label={"손님이 계좌이체 또는 현금으로 부스에 직접 지불합니다. 부스벨은 돈을 받지 않고 주문 상태만 기록합니다."}>
    <figcaption>{"47번 주문, 13,000원의 흐름"}</figcaption>
    <div className={"money-paths money-paths-v2"}>
    <div className={"money-person"}>
    <svg className={"ic"} aria-hidden={"true"}>
    <use href={"#i-user"}>
    </use>
    </svg>
    <strong>{"손님"}</strong>
    <span>{"결제 방법 선택"}</span>
    </div>
    <div className={"money-curve"} aria-hidden={"true"}>
    <svg className={"money-curve-desktop"} viewBox={"0 0 360 240"} preserveAspectRatio={"none"}>
    <path d={"M0 120 C72 120 104 120 150 120"} />
    <path d={"M150 120 C220 120 220 54 360 54"} />
    <path d={"M150 120 C220 120 220 186 360 186"} />
    <circle cx={"150"} cy={"120"} r={"5"} />
    <circle cx={"356"} cy={"54"} r={"4"} />
    <circle cx={"356"} cy={"186"} r={"4"} />
    </svg>
    <svg className={"money-curve-mobile"} viewBox={"0 0 360 110"} preserveAspectRatio={"none"}>
    <path d={"M180 0 C180 28 180 34 180 45"} />
    <path d={"M180 45 C180 68 82 64 82 110"} />
    <path d={"M180 45 C180 68 278 64 278 110"} />
    <circle cx={"180"} cy={"45"} r={"5"} />
    <circle cx={"82"} cy={"106"} r={"4"} />
    <circle cx={"278"} cy={"106"} r={"4"} />
    </svg>
    <span className={"curve-label curve-label-bank"}>{"계좌이체"}</span>
    <span className={"curve-label curve-label-cash"}>{"현금"}</span>
    </div>
    <div className={"money-targets"}>
    <div className={"money-target"}>
    <svg className={"ic"} aria-hidden={"true"}>
    <use href={"#i-bank"}>
    </use>
    </svg>
    <div>
    <strong>{"부스 계좌"}</strong>
    <span>{"운영자가 입금 확인"}</span>
    </div>
    </div>
    <div className={"money-target"}>
    <svg className={"ic"} aria-hidden={"true"}>
    <use href={"#i-cash"}>
    </use>
    </svg>
    <div>
    <strong>{"부스 현금함"}</strong>
    <span>{"현장에서 직접 수령"}</span>
    </div>
    </div>
    </div>
    </div>
    <div className={"money-record"}>
    <img src={"/brand/boothbell.png"} width={"32"} height={"32"} alt={""}/>
    <div>
    <strong>{"부스벨에는 주문 기록만 남습니다"}</strong>
    <span>{"주문 번호 · 처리 상태 · 결제 방법 · 메뉴만 함께 확인"}</span>
    <em>{"손님 돈을 받거나 보관하지 않습니다"}</em>
    </div>
    </div>
    </figure>
    </div>
    </div>
    </section>
  </>;
}
