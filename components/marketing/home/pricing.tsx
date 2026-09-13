import { FESTIVAL_PLANS } from '@/lib/billing/plans';

export function Pricing({ standalone = false }: { standalone?: boolean }) {
  const Heading = standalone ? 'h1' : 'h2';
  return (
    <section className="sec pricing" id="pricing" aria-labelledby="pricing-title">
      <div className="wrap">
        <div className="section-heading reveal">
          <Heading className="h2" id="pricing-title">우리 부스에 맞게,<br />{' '}
            <span className="mute">필요한 만큼 시작하세요.</span>
          </Heading>
          <p className="lead">축제를 운영하는 날짜 수만 고르면 됩니다. 기본 기능은 모든 이용권에서 같습니다.</p>
          <p className="pricing-draft">현재는 기간 구성안입니다. 가격과 이용 조건이 확정되면 결제를 열 예정입니다.</p>
        </div>
        <div className="plans temporary-plans">
          {FESTIVAL_PLANS.map((plan, index) => (
            <article className={`plan${index === 1 ? ' feat' : ''}`} key={plan.name}>
              <h3>{plan.name}</h3>
              <p className="for">{plan.description}</p>
              <div className="draft-price"><strong>가격 미정</strong><span>확정되면 안내해 드립니다</span></div>
              <dl className="plan-specs">
                <div><dt>이용 기간</dt><dd>{plan.days}일</dd></div>
                <div><dt>기본 기능</dt><dd>모두 포함</dd></div>
                <div><dt>결제 방식</dt><dd>1회 결제</dd></div>
              </dl>
              <a className={`btn ${index === 1 ? 'btn-primary' : 'btn-ghost'}`} href="/signup">부스 준비하기</a>
            </article>
          ))}
        </div>
        <div className="plan-includes">
          <h3>주문부터 마감까지, 기본 기능은 함께.</h3>
          <p>메뉴 관리 · 입금 확인 · 조리 · 번호 호출 · 매출 기록</p>
          <small>손님 주문대금은 부스로 직접 들어갑니다. 부스벨 이용료와는 별개입니다.<br />{' '}
            문자 사용권과 충전 상품은 현재 플랜에 포함하지 않습니다.</small>
        </div>
        {standalone ? <a className="pricing-more" href="/#features">기능 살펴보기 ↗</a> :
          <a className="pricing-more" href="/pricing">요금 안내 자세히 보기 ↗</a>}
      </div>
    </section>
  );
}
