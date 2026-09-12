export function Pricing() {
    return (<section className="sec pricing" id="pricing">
      <div className="wrap">
        <div className="section-heading reveal">
          <h2 className="h2">우리 축제에서 시작하는<br />
    <span className="mute">첫 축제 파트너.</span>
    </h2>
          <p className="lead">현재는 현장에서 함께 검증하는 단계입니다.<br />정식 유료 요금은 운영 경험을 바탕으로 확정합니다.</p>
        </div>
        <div className="partner-plan reveal">
          <div className="partner-price">
            <h3>첫 축제 파트너</h3>
            <p>
    <strong>선정 팀 무료</strong>
    <span>현장 관찰과 사후 인터뷰에 함께하는 팀</span>
    </p>
            <a className="btn btn-primary btn-lg" href="/signup">부스 계정 만들기</a>
            <a className="partner-link" href="/pricing">파트너·요금 안내 자세히 보기 ↗</a>
          </div>
          <div className="partner-features">
            <h4>축제 하루에 필요한 기능을 함께.</h4>
            <ul>
              <li>메뉴와 주문 수 제한 없음</li>
              <li>손님 주문 · 입금 확인 · 조리 · 번호 호출</li>
              <li>계좌이체와 현금 기록</li>
              <li>완료 매출 리포트와 정산표 내려받기</li>
            </ul>
          </div>
        </div>
        <p className="partner-note">손님 주문대금은 부스에 직접 들어갑니다. 부스벨 이용료와 섞이지 않습니다.<br />문자 알림 비용과 충전 방식은 유료 전환 전에 별도로 안내합니다.</p>
      </div>
    </section>);
}
