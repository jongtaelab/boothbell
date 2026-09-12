export function Hero() {
    return <>
    <section className={"hero-v2"} id={"top"}>
    <div className={"wrap"}>
    <h1>{"축제 부스 주문,"}<br />
    <span>{"접수부터 호출까지 한눈에."}</span>
    </h1>
    <p className={"hero-lead"}>{"축제 부스의 주문부터 입금 확인, 조리와 호출까지."}<br />{"같은 주문을 함께 보고, 맡은 일을 이어갑니다."}</p>
    <div className={"hero-ctas"}>
    <a className={"btn btn-primary btn-lg"} href={"#features"}>{"기능 살펴보기 "}<svg className={"ic"}>
    <use href={"#i-arrow"}>
    </use>
    </svg>
    </a>
    <a className={"quiet-link"} href={"#setup"}>{"우리 부스 준비하기"}</a>
    </div>
    <div className={"overview reveal"}>
    <div className={"overview-head"}>
    <div className={"brand"}>
    <img className={"brand-icon"} src={"/brand/boothbell.png"} alt={""} width={"24"} height={"24"}/>{"부스벨 "}<span>{"컴공과 주점"}</span>
    </div>
    <span>{"운영 화면 예시"}</span>
    </div>
    <div className={"overview-grid"}>
    <div className={"overview-col"}>
    <h3>{"입금 확인 "}<small>{"2"}</small>
    </h3>
    <article className={"ticket featured"}>
    <div className={"ticket-num"}>{"47 "}<span>{"계좌이체"}</span>
    </div>
    <p>{"떡볶이 1 · 순대 1 · 콜라 2"}</p>
    <div className={"ticket-meta"}>{"13,000원 · 오후 7:02"}</div>
    <div className={"ticket-button"}>{"입금 확인"}</div>
    </article>
    <div className={"ticket-lite"}>
    <b>{"48"}</b>
    <span>{"어묵 2 · 콜라 1"}</span>
    </div>
    </div>
    <div className={"overview-col"}>
    <h3>{"조리 "}<small>{"3"}</small>
    </h3>
    <article className={"ticket"}>
    <div className={"ticket-num"}>{"45 "}<span>{"조리 중"}</span>
    </div>
    <p>{"떡볶이 2 · 순대 1"}</p>
    <div className={"ticket-meta"}>{"14,000원 · 오후 6:58"}</div>
    <div className={"ticket-button pale"}>{"조리 완료"}</div>
    </article>
    <div className={"ticket-lite"}>
    <b>{"44"}</b>
    <span>{"어묵 3 · 콜라 2"}</span>
    </div>
    </div>
    <div className={"overview-col ready-col"}>
    <h3>{"준비됐어요"}</h3>
    <div className={"overview-ready"}>
    <b>{"42"}</b>
    <span>{"번호가 보이면"}<br />{"부스에서 받아 주세요."}</span>
    </div>
    </div>
    </div>
    <div className={"overview-foot"}>
    <span>{"손님은 태블릿에서 주문"}</span>
    <span>{"운영팀은 확인하고 조리"}</span>
    <span>{"부스 앞 화면으로 호출"}</span>
    </div>
    </div>
    <div className={"hero-facts"}>
    <span>{"가진 태블릿·폰으로"}</span>
    <span>{"앱 설치 없이"}</span>
    <a href={"#money"}>{"손님 돈은 부스 계좌로 직접 ↗"}</a>
    </div>
    </div>
    </section>
  </>;
}
