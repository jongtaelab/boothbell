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
    <a className={"btn btn-ghost btn-lg"} href={"/demo"}>{"30초 체험하기"}</a>
    </div>
    <ol className={"hero-flow reveal"} aria-label={"주문 흐름"}>
    <li><b>{"01"}</b><strong>{"손님이 주문"}</strong><span>{"태블릿에서 직접"}</span></li>
    <li><b>{"02"}</b><strong>{"운영팀이 확인·조리"}</strong><span>{"같은 주문을 함께"}</span></li>
    <li><b>{"03"}</b><strong>{"번호로 호출"}</strong><span>{"부스 앞 화면에"}</span></li>
    </ol>
    </div>
    </section>
  </>;
}
