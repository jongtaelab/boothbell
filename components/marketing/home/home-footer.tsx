export function HomeFooter() {
    return <>
    <footer className={"footer-v2"}>
    <div className={"wrap"}>
    <a className={"brand"} href={"#top"}>
    <img src={"/brand/boothbell.png"} alt={""} width={"28"} height={"28"}/>{"부스벨"}</a>
    <nav aria-label={"하단 메뉴"}>
    <a href={"#features"}>{"기능"}</a>
    <a href={"#pricing"}>{"요금제"}</a>
    <a href={"#reviews"}>{"후기"}</a>
    <a href={"#faq"}>{"자주 묻는 질문"}</a>
    </nav>
    <span>{"© 2026 부스벨"}</span>
    </div>
    </footer>
  </>;
}
