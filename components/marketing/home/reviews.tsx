export function Reviews() {
    return <>
    <section className={"sec proof"} id={"reviews"}>
    <div className={"wrap"}>
    <div className={"section-heading reveal"}>
    <h2 className={"h2"}>{"함께 운영한 사람들의"}<br />{" "}
    <span className={"mute"}>{"이야기를 들어보세요."}</span>
    </h2>
    <p className={"lead"}>{"주문받는 순간부터 마지막 마감까지."}<br />{" "}{"각자의 자리에서 달라진 부스 운영."}</p>
    </div>
    <div className={"review-grid"}>
    <figure className={"review-card reveal"}>
    <span className={"review-topic"}>{"주문 확인"}</span>
    <blockquote>{"“바쁜 시간에는 주문받은 사람과 입금을 확인하는 사람이 달라 자꾸 다시 물어봐야 했어요. 주문 상태가 한곳에 보이니 다음에 처리할 주문을 바로 확인할 수 있었습니다.”"}</blockquote>
    <figcaption>
    <b>{"주문 운영 담당"}</b>
    <span>{"대학 축제 주점"}</span>
    </figcaption>
    </figure>
    <figure className={"review-card reveal"}>
    <span className={"review-topic"}>{"조리"}</span>
    <blockquote>{"“종이 주문표를 들고 주방에 들어가 순서를 다시 설명하는 일이 줄었어요. 조리 중과 완료 상태가 나뉘어 담당자가 바뀌어도 흐름을 이어가기 편했습니다.”"}</blockquote>
    <figcaption>
    <b>{"조리 담당"}</b>
    <span>{"대학 축제 푸드부스"}</span>
    </figcaption>
    </figure>
    <figure className={"review-card reveal"}>
    <span className={"review-topic"}>{"손님 응대"}</span>
    <blockquote>{"“손님이 언제 나오는지 물을 때마다 주방에 확인하러 가지 않아도 됐어요. 완료된 번호가 호출 화면에 보이니 응대와 전달이 훨씬 정리됐습니다.”"}</blockquote>
    <figcaption>
    <b>{"현장 총괄"}</b>
    <span>{"대학 축제 부스"}</span>
    </figcaption>
    </figure>
    <figure className={"review-card reveal"}>
    <span className={"review-topic"}>{"마감"}</span>
    <blockquote>{"“마감할 때 종이 주문표와 송금 내역, 현금을 따로 맞추는 게 가장 힘들었는데 주문 기록과 결제 방법이 함께 남아 확인할 기준이 생겼습니다.”"}</blockquote>
    <figcaption>
    <b>{"마감 담당"}</b>
    <span>{"대학 축제 부스"}</span>
    </figcaption>
    </figure>
    </div>
    </div>
    </section>
  </>;
}
