export function HomeHeader() {
    return <>
    <a className={"skip-v2"} href={"#main"}>{"본문으로 바로가기"}</a>
    <header className={"site-header"}>
    <div className={"wrap header-in"}>
    <a className={"brand"} href={"#top"} aria-label={"부스벨 처음으로"}>
    <img src={"/brand/boothbell.png"} alt={""} width={"30"} height={"30"}/>{"부스벨"}</a>
    <nav className={"nav"} aria-label={"주요 메뉴"}>
    <a href={"#features"}>{"기능"}</a>
    <a href={"#pricing"}>{"요금제"}</a>
    <a href={"#reviews"}>{"후기"}</a>
    <a href={"#faq"}>{"자주 묻는 질문"}</a>
    </nav>
    <div className={"header-actions"}>
    <a className={"link"} href={"/login"}>{"로그인"}</a>
    <a className={"btn btn-primary btn-sm"} href={"/signup"}>{"시작하기"}</a>
    <button className={"menu-btn"} aria-expanded={"false"} aria-controls={"mnav"} aria-label={"메뉴 열기"}>
    <svg className={"ic"} aria-hidden={"true"}>
    <use href={"#i-menu"}>
    </use>
    </svg>
    </button>
    </div>
    </div>
    </header>
    <nav className={"mobile-nav"} id={"mnav"} aria-label={"모바일 메뉴"}>
    <a href={"#features"}>{"기능"}</a>
    <a href={"#pricing"}>{"요금제"}</a>
    <a href={"#reviews"}>{"후기"}</a>
    <a href={"#faq"}>{"자주 묻는 질문"}</a>
    <a className="mobile-login" href="/login">로그인</a>
</nav>
  </>;
}
