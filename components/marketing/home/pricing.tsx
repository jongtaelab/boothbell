import {
  FESTIVAL_PLANS,
  comparePrice,
  formatWon,
  planPeriodLabel,
  savingsRate,
} from '@/lib/billing/plans';

export function Pricing({ standalone = false }: { standalone?: boolean }) {
  const Heading = standalone ? 'h1' : 'h2';
  return (
    <section className="sec pricing" id="pricing" aria-labelledby="pricing-title">
      <div className="wrap">
        <div className="section-heading reveal">
          <Heading className="h2" id="pricing-title">우리 부스에 맞게,<br />{' '}
            <span className="mute">필요한 만큼 시작하세요.</span>
          </Heading>
          <p className="lead">축제 기간과 기기 수에 맞춰 고르면 됩니다. 기본 기능은 모든 이용권에서 같습니다.</p>
          <p className="pricing-draft">가격은 VAT 포함입니다. 결제는 준비가 끝나는 대로 열어요.<br />{' '}지금 가입하면 메뉴와 기기를 미리 준비할 수 있어요.</p>
        </div>
        <div className="plans festival-plans">
          {FESTIVAL_PLANS.map((plan) => {
            const compare = comparePrice(plan);
            const rate = savingsRate(plan);
            return (
              <article className={`plan${plan.featured ? ' feat' : ''}`} key={plan.key}>
                <span className="plan-badge">결제 오픈 준비 중</span>
                <h3>{plan.name}{plan.featured ? <em className="plan-pick">추천</em> : null}</h3>
                <p className="for">{plan.description}</p>
                <div className="plan-price">
                  <p className="plan-compare">
                    {compare !== null ? <>
                      <s>{formatWon(compare)}</s>
                      <span>1일권 {plan.days}장 기준</span>
                    </> : null}
                  </p>
                  <p className="plan-sale">
                    <strong>{formatWon(plan.price)}</strong>
                    {rate !== null ? <b>{rate}% 절약</b> : null}
                  </p>
                  <p className="plan-period">{planPeriodLabel(plan)}</p>
                </div>
                <dl className="plan-specs">
                  <div><dt>주문 태블릿</dt><dd>{plan.devices.order}대</dd></div>
                  <div><dt>주문 현황판</dt><dd>{plan.devices.display}대</dd></div>
                  <div><dt>기본 기능</dt><dd>모두 포함</dd></div>
                  <div><dt>결제 방식</dt><dd>1회 결제</dd></div>
                </dl>
                <a className={`btn ${plan.featured ? 'btn-primary' : 'btn-ghost'}`} href="/signup">부스 준비하기</a>
              </article>
            );
          })}
        </div>
        <div className="plan-includes">
          <h3>주문부터 마감까지, 기본 기능은 함께.</h3>
          <p>메뉴 관리 · 입금 확인 · 조리 · 번호 호출 · 매출 기록</p>
          <small>손님 주문대금은 부스로 직접 들어갑니다. 부스벨 이용료와는 별개입니다.<br />{' '}
            준비 완료 문자 알림은 준비 중이며 현재 플랜에 포함하지 않습니다.</small>
        </div>
        <div className="pricing-links">
          {standalone ? <a className="pricing-more" href="/#features">기능 살펴보기 ↗</a> :
            <a className="pricing-more" href="/pricing">요금 안내 자세히 보기 ↗</a>}
          <a className="pricing-more" href="/demo">30초 체험하기 ↗</a>
        </div>
      </div>
    </section>
  );
}
