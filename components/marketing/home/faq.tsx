export function Faq() {
    return <>
    <section className={"sec faq"} id={"faq"} data-tone={"light"}>
    <div className={"wrap faq-grid"}>
    <div className={"faq-side"}>
    <h2 className={"h2"}>{"자주 묻는 질문"}</h2>
    <p className={"lead"}>{"돈을 받는 방법부터 기기 준비까지, 시작 전에 확인해 주세요."}</p>
    <nav className={"faq-cats"} aria-label={"질문 분류"}>
    <a href={"#faq-money"} className={"on"}>{"돈과 결제"}</a>
    <a href={"#faq-start"}>{"시작하기"}</a>
    <a href={"#faq-ops"}>{"기기와 운영"}</a>
    <a href={"#faq-privacy"}>{"개인정보와 데이터"}</a>
    </nav>
    </div>
    <div>
    <div className={"faq-group"} id={"faq-money"}>
    <h3>{"돈과 결제"}</h3>
    <details className={"qa"} open={true}>
    <summary>{"손님 돈은 누가 받나요?"}<span className={"pm"}>
    </span>
    </summary>
    <p>{"부스가 직접 받습니다. 계좌이체는 부스가 등록한 계좌로 바로 들어가고, 현금은 부스가 받습니다. "}<b>{"부스벨은 손님의 돈을 받거나 보관하거나 대신 보내지 않습니다."}</b>
    </p>
    </details>
    <details className={"qa"}>
    <summary>{"입금 확인은 자동으로 되나요?"}<span className={"pm"}>
    </span>
    </summary>
    <p>{"아니요. 부스가 자기 계좌 알림을 보고 ‘입금 확인’을 누릅니다. 대신 손님 화면에서 입금자명을 대기번호로 바꾸도록 안내해, 누가 보낸 돈인지 바로 알아볼 수 있게 했습니다."}</p>
    </details>
    <details className={"qa"}>
    <summary>{"카드 결제도 되나요?"}<span className={"pm"}>
    </span>
    </summary>
    <p>{"지원하지 않습니다. 부스벨은 결제대행을 하지 않기 때문에 계좌이체와 현금 두 가지만 기록합니다."}</p>
    </details>
    <details className={"qa"}>
    <summary>{"환불은 어떻게 하나요?"}<span className={"pm"}>
    </span>
    </summary>
    <p>{"주문을 취소하면 운영 화면이 돌려줄 주문과 금액을 따로 모아 보여줍니다. 실제 환불은 부스가 손님에게 직접 하고, 마친 뒤 ‘환불 완료’로 표시합니다."}</p>
    </details>
    <details className={"qa"}>
    <summary>{"부스벨 이용료는 어떻게 내나요?"}<span className={"pm"}>
    </span>
    </summary>
    <p>{"1일권 9,900원, 축제권 19,900원, 대형 축제권 34,900원이며 모두 VAT 포함입니다. 이용 기간과 기기 대수는 위 요금표 기준이고, 온라인 결제는 준비가 끝나는 대로 엽니다. 부스벨 이용료는 손님이 부스에 내는 주문대금과 별개입니다."}</p>
    </details>
    </div>
    <div className={"faq-group"} id={"faq-start"}>
    <h3>{"시작하기"}</h3>
    <details className={"qa"}>
    <summary>{"사업자등록이 필요한가요?"}<span className={"pm"}>
    </span>
    </summary>
    <p>{"부스벨 가입에는 필요하지 않습니다. 대학 축제 부스 운영에 맞춘 서비스입니다."}</p>
    </details>
    <details className={"qa"}>
    <summary>{"준비하는 데 얼마나 걸리나요?"}<span className={"pm"}>
    </span>
    </summary>
    <p>{"부스 정보와 계좌, 메뉴를 등록하고 기기에 6자리 코드를 입력하면 끝납니다. 메뉴가 정리돼 있다면 축제 전날 밤에도 충분히 준비할 수 있습니다."}</p>
    </details>
    </div>
    <div className={"faq-group"} id={"faq-ops"}>
    <h3>{"기기와 운영"}</h3>
    <details className={"qa"}>
    <summary>{"태블릿이 꼭 있어야 하나요?"}<span className={"pm"}>
    </span>
    </summary>
    <p>{"손님 주문용으로는 태블릿을 권장하지만, 남는 스마트폰이나 노트북 브라우저로도 열 수 있습니다. 호출 화면은 저사양 기기로도 충분합니다."}</p>
    </details>
    <details className={"qa"}>
    <summary>{"문자 알림 없이도 운영할 수 있나요?"}<span className={"pm"}>
    </span>
    </summary>
    <p>{"네. 주문 접수와 부스 앞 호출 화면으로 운영할 수 있습니다. 준비 완료 문자 알림은 별도로 준비 중입니다."}</p>
    </details>
    <details className={"qa"}>
    <summary>{"축제가 자정을 넘기면 매출은 어떻게 나뉘나요?"}<span className={"pm"}>
    </span>
    </summary>
    <p>{"날짜가 아니라 ‘영업 시작’과 ‘마감’ 버튼 사이를 하루로 계산합니다. 밤 12시를 넘겨도 그날 영업은 한 번에 집계됩니다."}</p>
    </details>
    <details className={"qa"}>
    <summary>{"이용 기간이 끝나면 데이터는 어떻게 되나요?"}<span className={"pm"}>
    </span>
    </summary>
    <p>{"새 주문은 받을 수 없지만, 로그인해서 매출 리포트와 주문 기록을 90일 동안 보고 내려받을 수 있습니다. 축제가 끝난 뒤 정산할 때 필요하니까요."}</p>
    </details>
    </div>
    <div className={"faq-group"} id={"faq-privacy"}>
    <h3>{"개인정보와 데이터"}</h3>
    <details className={"qa"}>
    <summary>{"손님 전화번호는 얼마나 보관하나요?"}<span className={"pm"}>
    </span>
    </summary>
    <p>{"준비 완료 알림에 동의한 손님의 번호만 받고, 영업 마감 후 7일이 지나면 삭제합니다. 호출 화면에는 대기번호만 표시됩니다."}</p>
    </details>
    <details className={"qa"}>
    <summary>{"다른 부스가 우리 주문을 볼 수 있나요?"}<span className={"pm"}>
    </span>
    </summary>
    <p>{"볼 수 없습니다. 데이터는 부스별로 분리되어 있고, 우리 부스 화면은 초대받은 팀원과 연결된 기기에서만 열립니다."}</p>
    </details>
    </div>
    </div>
    </div>
    </section>
  </>;
}
