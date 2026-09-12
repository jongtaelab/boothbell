export function Closing() {
    return <>
    <section className={"close-v2"}>
    <div className={"wrap"}>
    <h2>{"전날에는 준비를."}<br />{"당일에는 우리 부스에 집중을."}</h2>
    <div>
    <p>{"메뉴와 기기를 준비하고,"}<br />{"부스벨로 주문을 이어가세요."}</p>
    <a className={"btn btn-light btn-lg"} href={"/signup"}>{"부스 시작하기 "}<svg className={"ic"}>
    <use href={"#i-arrow"}>
    </use>
    </svg>
    </a>
    </div>
    </div>
    </section>
  </>;
}
