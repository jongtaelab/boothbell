const temporaryPlans = [
  { name: '1일권', description: '하루만 여는 작은 부스', period: '24시간', tablets: '2대', displays: '1대' },
  { name: '축제권', description: '2~3일 축제를 함께하는 부스', period: '7일', tablets: '4대', displays: '2대' },
  { name: '대형 부스', description: '여러 주문 창구가 필요한 부스', period: '7일', tablets: '10대', displays: '3대' },
];

export function Pricing({ standalone = false }: { standalone?: boolean }) {
  const Heading = standalone ? 'h1' : 'h2';
  return (
    <section className="sec pricing" id="pricing" aria-labelledby="pricing-title">
      <div className="wrap">
        <div className="section-heading reveal">
          <Heading className="h2" id="pricing-title">우리 부스에 맞게,<br />{' '}
            <span className="mute">필요한 만큼 시작하세요.</span>
          </Heading>
          <p className="lead">운영 기간과 주문 창구에 맞춰 고를 수 있도록 준비하고 있습니다.</p>
          <p className="pricing-draft">현재는 임시 구성안입니다. 가격과 이용 기간·기기 수는 추후 확정됩니다.</p>
        </div>
        <div className="plans temporary-plans">
          {temporaryPlans.map((plan, index) => (
            <article className={`plan${index === 1 ? ' feat' : ''}`} key={plan.name}>
              <h3>{plan.name}</h3>
              <p className="for">{plan.description}</p>
              <div className="draft-price"><strong>가격 미정</strong><span>확정되면 안내해 드립니다</span></div>
              <dl className="plan-specs">
                <div><dt>이용 기간</dt><dd>{plan.period}</dd></div>
                <div><dt>주문 태블릿</dt><dd>{plan.tablets}</dd></div>
                <div><dt>호출 화면</dt><dd>{plan.displays}</dd></div>
              </dl>
              <a className={`btn ${index === 1 ? 'btn-primary' : 'btn-ghost'}`} href="/signup">부스 준비하기</a>
            </article>
          ))}
        </div>
        <div className="plan-includes">
          <h3>주문부터 마감까지, 기본 기능은 함께.</h3>
          <p>메뉴 관리 · 입금 확인 · 조리 · 번호 호출 · 매출 기록</p>
          <small>손님 주문대금은 부스로 직접 들어갑니다. 부스벨 이용료와는 별개입니다.<br />{' '}
            문자 알림 비용과 충전 방식은 별도로 안내합니다.</small>
        </div>
        {standalone ? <a className="pricing-more" href="/#features">기능 살펴보기 ↗</a> :
          <a className="pricing-more" href="/pricing">요금 안내 자세히 보기 ↗</a>}
      </div>
    </section>
  );
}
