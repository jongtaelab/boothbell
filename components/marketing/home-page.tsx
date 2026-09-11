"use client";

import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Banknote,
  BarChart3,
  BellRing,
  Check,
  ClipboardList,
  CookingPot,
  LayoutDashboard,
  Menu,
  Monitor,
  Plus,
  QrCode,
  ReceiptText,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Utensils,
  WalletCards,
  X,
  type LucideIcon,
} from "lucide-react";

const FLOW = [
  {
    number: "01",
    eyebrow: "손님 주문",
    title: "메뉴를 보고,\n손님이 직접 고릅니다.",
    body: "주문을 다시 받아 적는 과정이 사라집니다. 손님은 메뉴와 수량, 계좌이체 또는 현금을 직접 선택합니다.",
  },
  {
    number: "02",
    eyebrow: "결제 확인",
    title: "입금 알림과 번호를\n한 번만 확인합니다.",
    body: "손님 돈은 부스 계좌로 바로 들어갑니다. 운영자는 은행 알림과 대기번호를 확인하고 주문을 접수합니다.",
  },
  {
    number: "03",
    eyebrow: "조리 진행",
    title: "무엇을 몇 개 만들지\n주방에 바로 보입니다.",
    body: "접수한 주문이 조리 목록으로 이어집니다. 종이 주문표를 전달하거나 다시 설명할 필요가 없습니다.",
  },
  {
    number: "04",
    eyebrow: "완료 호출",
    title: "준비되면 47번이\n큰 화면에 뜹니다.",
    body: "완료 번호는 현황판에 크게 표시됩니다. 동의한 손님에게만 문자로 한 번 더 알릴 수 있습니다.",
  },
] as const;

const FEATURES = [
  {
    label: "주문",
    title: "붐비는 순간에도 주문의 순서가 보입니다.",
    body: "결제 대기, 접수, 조리, 완료 상태가 한 흐름으로 이어집니다. 취소와 환불이 필요한 주문도 섞이지 않게 표시합니다.",
    icon: ClipboardList,
    scene: "orders",
  },
  {
    label: "조리",
    title: "주방은 지금 만들 것만 봅니다.",
    body: "메뉴별 수량과 주문별 구성을 함께 보여 줍니다. 운영팀과 조리팀이 같은 종이를 돌려 보지 않아도 됩니다.",
    icon: CookingPot,
    scene: "kitchen",
  },
  {
    label: "호출",
    title: "완료 번호를 멀리서도 알아봅니다.",
    body: "현황판에는 이름이나 전화번호 대신 대기번호만 공개합니다. 새로 완료된 번호는 분명하게 강조합니다.",
    icon: Monitor,
    scene: "display",
  },
  {
    label: "메뉴",
    title: "품절과 가격 변경을 현장에서 바로 반영합니다.",
    body: "메뉴 순서, 가격, 판매 상태를 운영 화면에서 관리합니다. 손님 화면에도 같은 정보가 즉시 반영됩니다.",
    icon: Utensils,
    scene: "menu",
  },
  {
    label: "마감",
    title: "하루가 끝나면 숫자가 맞는지 확인합니다.",
    body: "완료 주문을 기준으로 계좌이체와 현금을 나눠 봅니다. 자정을 넘긴 축제도 영업 시작부터 마감까지 한 영업일로 묶습니다.",
    icon: BarChart3,
    scene: "report",
  },
] as const;

const TESTIMONIALS = [
  {
    role: "총괄 운영",
    quote:
      "주문을 받는 사람마다 적는 방식이 달랐는데, 부스벨을 쓰고 나서는 지금 밀린 주문과 다음에 처리할 주문을 모두가 같은 화면에서 확인했어요.",
  },
  {
    role: "주문 접수",
    quote:
      "입금자명과 메뉴를 번갈아 묻는 일이 줄어서 손님 응대가 훨씬 단순해졌어요.",
  },
  {
    role: "조리 담당",
    quote:
      "종이 주문표를 해석하지 않고 지금 만들어야 할 메뉴와 수량부터 볼 수 있었어요.",
  },
  {
    role: "호출 담당",
    quote:
      "목이 쉬도록 번호를 반복해서 부르지 않아도 현황판을 보고 손님이 찾아왔어요.",
  },
] as const;

const PLANS: ReadonlyArray<{ name: string; price: string; note: string; devices: string; featured?: boolean }> = [
  { name: "1일권", price: "9,900원", note: "하루만 여는 부스 · 24시간", devices: "주문 2대 · 호출 1대" },
  { name: "축제권", price: "29,000원", note: "2~3일 축제 부스 · 7일", devices: "주문 4대 · 호출 2대", featured: true },
  { name: "대형", price: "59,000원", note: "줄이 긴 인기 부스 · 7일", devices: "주문 10대 · 호출 3대" },
  { name: "상설", price: "19,000원", note: "팝업·상설 매장 · 월", devices: "주문 4대 · 호출 2대" },
] as const;

const FAQS = [
  ["손님이 낸 돈은 누가 받나요?", "계좌이체는 부스가 등록한 자기 계좌로 바로 들어가고, 현금은 부스가 직접 받습니다. 부스벨은 주문대금을 받거나 보관하거나 대신 보내지 않습니다."],
  ["카드 결제도 지원하나요?", "현재 손님의 결제 방법은 부스 계좌로 직접 이체하거나 부스에 현금을 내는 방식입니다. 카드 결제대행은 제공하지 않습니다."],
  ["사업자등록이 꼭 필요한가요?", "부스벨 계정을 만들고 축제 부스를 운영하는 데 사업자등록번호를 필수로 요구하지 않습니다. 다만 실제 판매와 회계에 필요한 요건은 운영 주체가 확인해야 합니다."],
  ["입금이 자동으로 확인되나요?", "아닙니다. 부스가 사용하는 은행 알림과 대기번호를 운영자가 확인하고 직접 접수합니다. 부스벨이 계좌를 조회하거나 돈을 움직이지 않습니다."],
  ["현금 주문도 같은 화면에서 관리되나요?", "네. 손님이 현금을 선택하면 운영 화면에 현금 결제 대기로 표시되고, 현금을 받은 뒤 운영자가 접수합니다."],
  ["태블릿이 꼭 있어야 하나요?", "손님 주문 화면은 태블릿 사용을 권장합니다. 운영 화면과 호출 화면은 스마트폰, 노트북, 외부 모니터 등 브라우저를 열 수 있는 기기에서 사용할 수 있습니다."],
  ["인터넷이 끊기면 어떻게 되나요?", "연결이 끊긴 동안에는 새 주문과 상태 변경을 안전하게 확정할 수 없습니다. 현장 네트워크가 돌아오면 다시 연결해 사용하며, 운영 전 테더링 등 예비 연결을 준비하는 것을 권장합니다."],
  ["문자 알림이 멈추면 주문도 멈추나요?", "아닙니다. 문자 알림은 보조 수단입니다. 문자 발송에 문제가 있어도 주문·조리·호출 화면의 기본 흐름은 계속 사용할 수 있습니다."],
  ["손님 전화번호는 얼마나 보관하나요?", "문자 알림에 동의한 경우에만 번호를 받고, 행사 마감 후 7일이 지나면 삭제하는 것을 원칙으로 합니다. 공개 호출 화면에는 전화번호를 표시하지 않습니다."],
  ["품절 메뉴는 바로 내릴 수 있나요?", "네. 운영자가 메뉴의 판매 상태를 바꾸면 손님 주문 화면에서 품절로 표시되고 더 이상 담을 수 없게 합니다."],
  ["주문 취소와 환불은 어떻게 하나요?", "부스벨은 취소할 주문과 금액을 운영 화면에서 확인하도록 돕습니다. 실제 돈의 반환은 주문대금을 받은 부스가 손님에게 직접 처리합니다."],
  ["축제가 자정을 넘기면 매출이 나뉘나요?", "달력 날짜 대신 영업 시작과 마감 사이를 한 영업일로 봅니다. 자정을 넘겨 운영해도 한 번의 행사 흐름으로 마감할 수 있습니다."],
  ["여러 기기를 어떻게 연결하나요?", "부스 설정에서 만든 6자리 연결 코드로 손님 주문용 기기와 호출 현황판을 연결합니다. 각 기기는 필요한 역할의 화면만 열어 둘 수 있습니다."],
  ["가입 전에 직접 볼 수 있나요?", "네. 30초 체험에서 손님 주문부터 운영자 확인, 조리, 완료 호출까지의 흐름을 가입 없이 먼저 확인할 수 있습니다."],
] as const;

export function MarketingHomePage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeFlow, setActiveFlow] = useState(0);
  const [activeFeature, setActiveFeature] = useState(0);
  const [featurePaused, setFeaturePaused] = useState(false);
  const [headerDark, setHeaderDark] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const flowRef = useRef<HTMLElement>(null);
  const currentFlow = FLOW[activeFlow] ?? FLOW[0];
  const currentFeature = FEATURES[activeFeature] ?? FEATURES[0];

  useEffect(() => {
    document.documentElement.classList.add("home-motion-ready");
    const reveals = Array.from(document.querySelectorAll<HTMLElement>(".boothbell-home [data-reveal]"));
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.14, rootMargin: "0px 0px -7%" },
    );
    reveals.forEach((item) => observer.observe(item));

    let frame = 0;
    const update = () => {
      frame = 0;
      setScrolled(window.scrollY > 20);

      const darkSections = Array.from(document.querySelectorAll<HTMLElement>("[data-header-dark]"));
      setHeaderDark(
        darkSections.some((section) => {
          const rect = section.getBoundingClientRect();
          return rect.top <= 32 && rect.bottom >= 32;
        }),
      );

      if (flowRef.current) {
        const rect = flowRef.current.getBoundingClientRect();
        const distance = Math.max(1, rect.height - window.innerHeight);
        const progress = Math.min(0.999, Math.max(0, -rect.top / distance));
        setActiveFlow(Math.min(FLOW.length - 1, Math.floor(progress * FLOW.length)));
      }

      const hero = document.querySelector<HTMLElement>(".home-hero-stage");
      if (hero) {
        const shift = Math.min(26, Math.max(0, window.scrollY * 0.035));
        hero.style.setProperty("--hero-shift", `${shift}px`);
      }
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
      document.documentElement.classList.remove("home-motion-ready");
    };
  }, []);

  useEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || featurePaused) return;
    const timer = window.setInterval(() => {
      setActiveFeature((current) => (current + 1) % FEATURES.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [featurePaused]);

  return (
    <div className="boothbell-home">
      <HomeHeader
        dark={headerDark}
        menuOpen={menuOpen}
        onMenu={() => setMenuOpen((open) => !open)}
        scrolled={scrolled}
      />
      <main>
        <section className="home-hero" id="top">
          <div className="home-wrap home-hero-copy">
            <p className="home-kicker"><span />대학 축제 부스 운영자를 위해</p>
            <h1>주문부터 호출까지,<br /><em>한 흐름으로 이어집니다.</em></h1>
            <p className="home-lead">
              손님은 직접 주문하고 부스 계좌로 바로 송금합니다.<br className="home-desktop-break" />
              운영팀은 접수·조리·호출·마감을 같은 흐름에서 봅니다.
            </p>
            <div className="home-cta-row">
              <Link className="home-button home-button-primary home-button-large" href="/demo">
                30초 체험하기 <ArrowRight aria-hidden size={18} />
              </Link>
              <Link className="home-button home-button-ghost home-button-large" href="/pricing">요금제 보기</Link>
            </div>
            <p className="home-cta-note">가입 없이 전체 주문 흐름을 먼저 확인할 수 있습니다.</p>
            <div className="home-trust-list" aria-label="주요 특징">
              <span><Banknote aria-hidden /> 손님 돈은 부스 계좌·현금함으로 직접</span>
              <span><Check aria-hidden /> 사업자등록 없이 가입</span>
              <span><Smartphone aria-hidden /> 가진 태블릿·폰 브라우저로 사용</span>
            </div>
          </div>

          <div className="home-hero-stage" aria-label="부스벨 운영 화면 예시">
            <div className="home-hero-panel home-product-shell">
              <AdminOrderScene compact={false} />
            </div>
          </div>
          <FestivalScene />
          <div className="home-hero-ground" />
        </section>

        <section className="home-peak" data-header-dark>
          <div className="home-wrap home-peak-grid">
            <div className="home-peak-heading" data-reveal>
              <p className="home-label home-label-light">저녁 7시, 주문이 몰리는 순간</p>
              <h2>종이 한 장의 문제가<br />운영 전체의 문제가 됩니다.</h2>
            </div>
            <div className="home-peak-copy">
              <p data-reveal><b>주문을 받아 적고</b><span>메뉴와 수량을 다시 확인합니다.</span></p>
              <p data-reveal><b>계좌 알림을 찾고</b><span>입금자명과 대기번호를 맞춥니다.</span></p>
              <p data-reveal><b>종이를 주방에 넘기고</b><span>바쁜 순간에는 순서가 뒤섞입니다.</span></p>
              <p data-reveal><b>완성된 번호를 외칩니다.</b><span>손님이 자리를 비우면 다시 불러야 합니다.</span></p>
            </div>
          </div>
        </section>

        <section className="home-flow" ref={flowRef}>
          <div className="home-flow-sticky">
            <div className="home-wrap">
              <div className="home-section-head" data-reveal>
                <p className="home-label">47번 주문의 여정</p>
                <h2>한 번 받은 주문이<br /><span>끝까지 끊기지 않게.</span></h2>
              </div>
              <div className="home-flow-layout">
                <div className="home-flow-copy" aria-live="polite">
                  <p className="home-flow-number" data-tnum>{currentFlow.number}</p>
                  <p className="home-flow-eyebrow">{currentFlow.eyebrow}</p>
                  <h3>{currentFlow.title.split("\n").map((line) => <span key={line}>{line}</span>)}</h3>
                  <p>{currentFlow.body}</p>
                  <div className="home-flow-rail" aria-label={`4단계 중 ${activeFlow + 1}단계`}>
                    {FLOW.map((item, index) => (
                      <span className={index <= activeFlow ? "is-on" : ""} key={item.number} />
                    ))}
                  </div>
                </div>
                <div className="home-flow-scenes">
                  {FLOW.map((item, index) => (
                    <div className={`home-flow-scene ${index === activeFlow ? "is-active" : ""}`} key={item.number}>
                      <FlowScene step={index} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <div className="home-flow-mobile home-wrap">
            {FLOW.map((item, index) => (
              <article key={item.number} data-reveal>
                <div className="home-flow-mobile-copy">
                  <p className="home-flow-number">{item.number}</p>
                  <p className="home-flow-eyebrow">{item.eyebrow}</p>
                  <h3>{item.title.replace("\n", " ")}</h3>
                  <p>{item.body}</p>
                </div>
                <FlowScene step={index} />
              </article>
            ))}
          </div>
        </section>

        <section className="home-money">
          <div className="home-wrap home-money-layout">
            <div className="home-money-copy" data-reveal>
              <p className="home-label">가장 중요한 경계</p>
              <h2>손님 돈은 부스벨이 아니라<br /><span>부스에게 바로 갑니다.</span></h2>
              <p className="home-lead">계좌이체는 부스가 등록한 자기 계좌로, 현금은 부스의 현금함으로 갑니다. 부스벨은 주문대금을 받거나 보관하거나 대신 보내지 않습니다.</p>
              <dl className="home-money-facts">
                <div><dt>주문대금 수수료</dt><dd><b>0원.</b> 부스벨이 중간에서 돈을 받지 않습니다.</dd></div>
                <div><dt>입금 확인·환불</dt><dd><b>부스가 직접.</b> 확인할 주문과 반환할 금액을 정리해 보여 줍니다.</dd></div>
                <div><dt>정산 대기</dt><dd><b>없음.</b> 주문대금은 처음부터 부스에 있습니다.</dd></div>
              </dl>
              <Link className="home-text-link" href="/demo">결제 확인 흐름 체험하기 <ArrowRight aria-hidden size={17} /></Link>
            </div>
            <div className="home-money-diagram" data-reveal>
              <div className="home-money-node"><Smartphone aria-hidden /><b>손님</b><span>주문·결제 방법 선택</span></div>
              <ArrowRight className="home-money-arrow" aria-hidden />
              <div className="home-money-node home-money-node-highlight"><Banknote aria-hidden /><b>부스 계좌·현금함</b><span>주문대금 직접 수령</span></div>
              <div className="home-money-boundary"><ShieldCheck aria-hidden /><p><b>부스벨은 흐름만 연결합니다.</b><span>주문 상태 · 조리 · 호출 · 마감</span></p></div>
            </div>
          </div>
        </section>

        <section className="home-features" id="features">
          <div className="home-wrap">
            <div className="home-section-head home-section-head-wide" data-reveal>
              <div><p className="home-label">하나의 운영 흐름</p><h2>각자 다른 화면을 보지만,<br /><span>같은 주문을 움직입니다.</span></h2></div>
              <p className="home-lead">손님, 접수팀, 조리팀, 호출 담당이 필요한 정보만 보고도 같은 상태를 공유하도록 설계했습니다.</p>
            </div>
            <div
              className="home-feature-tabs"
              role="tablist"
              aria-label="부스벨 기능"
              onBlur={(event) => {
                const nextTarget = event.relatedTarget;
                if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) setFeaturePaused(false);
              }}
              onFocus={() => setFeaturePaused(true)}
              onMouseEnter={() => setFeaturePaused(true)}
              onMouseLeave={() => setFeaturePaused(false)}
            >
              {FEATURES.map((feature, index) => {
                const Icon = feature.icon;
                return (
                  <button
                    aria-controls="feature-panel"
                    aria-selected={index === activeFeature}
                    className={index === activeFeature ? "is-active" : ""}
                    key={feature.label}
                    onClick={() => setActiveFeature(index)}
                    role="tab"
                    type="button"
                  >
                    <Icon aria-hidden size={18} />{feature.label}
                  </button>
                );
              })}
            </div>
            <div className="home-feature-panel" id="feature-panel" role="tabpanel" data-reveal onMouseEnter={() => setFeaturePaused(true)} onMouseLeave={() => setFeaturePaused(false)}>
              <div className="home-feature-copy">
                <p>{String(activeFeature + 1).padStart(2, "0")} / {String(FEATURES.length).padStart(2, "0")}</p>
                <h3>{currentFeature.title}</h3>
                <span>{currentFeature.body}</span>
              </div>
              <div className="home-product-shell home-feature-scene">
                <FeatureScene name={currentFeature.scene} />
              </div>
            </div>
          </div>
        </section>

        <section className="home-setup">
          <div className="home-wrap home-setup-layout">
            <div className="home-setup-copy" data-reveal>
              <p className="home-label">행사 전 준비</p>
              <h2>세 가지만 준비하면<br /><span>주문을 받을 수 있습니다.</span></h2>
              <p className="home-lead">복잡한 장비 설치나 결제 단말기 연동 없이, 부스 정보와 메뉴를 등록하고 필요한 화면을 연결합니다.</p>
              <Link className="home-button home-button-primary" href="/signup">부스 계정 만들기 <ArrowRight aria-hidden size={17} /></Link>
            </div>
            <div className="home-setup-stack">
              <SetupCard icon={ReceiptText} number="01" title="부스와 계좌 등록" body="손님에게 보여 줄 부스명과 입금받을 부스 계좌를 입력합니다." />
              <SetupCard icon={Utensils} number="02" title="메뉴와 가격 입력" body="메뉴명, 가격, 노출 순서와 판매 상태를 정리합니다." />
              <SetupCard icon={QrCode} number="03" title="기기 역할 연결" body="6자리 코드로 주문 태블릿과 호출 현황판을 연결합니다." />
            </div>
          </div>
        </section>

        <section className="home-proof">
          <div className="home-wrap">
            <div className="home-proof-intro" data-reveal>
              <p className="home-label">현장을 아는 운영 도구</p>
              <h2>기능을 늘리기보다,<br /><span>붐빌 때 해야 할 일을 줄였습니다.</span></h2>
              <p className="home-lead">실제 행사 운영과 주문 시스템 제작 경험을 바탕으로, 접수부터 마감까지 역할마다 필요한 흐름을 다듬었습니다.</p>
            </div>
            <div className="home-expertise-grid">
              <Expertise number="01" title="흐름 전체를 설계" body="주문 접수에서 끝나지 않고 입금·현금 확인, 조리, 번호 호출, 영업 마감까지 한 주문의 처음과 끝을 연결했습니다." />
              <Expertise number="02" title="현장 조건에서 출발" body="짧은 준비 기간, 계속 바뀌는 담당자, 가진 폰과 태블릿, 자정을 넘기는 영업일을 전제로 만들었습니다." />
              <Expertise number="03" title="운영 기반까지 함께" body="부스별 데이터 분리, 팀 역할, 기기 연결 코드처럼 여러 사람이 함께 쓸 때 필요한 기반을 갖췄습니다." />
              <Expertise number="04" title="돈을 만지지 않는 원칙" body="손님 돈을 받거나 보관하지 않는 구조를 제품 원칙으로 정했고, 편의를 위해서도 이 경계를 넘지 않습니다." />
            </div>
            <div className="home-testimonial-heading" data-reveal><p className="home-label">먼저 써 본 운영자들의 이야기</p><h3>역할이 달라도, 같은 흐름이 편해졌습니다.</h3></div>
            <div className="home-testimonial-grid">
              <blockquote className="home-testimonial-large" data-reveal>
                <Sparkles aria-hidden />
                <p>“{TESTIMONIALS[0]!.quote}”</p>
                <footer><span>사용자 후기</span><b>{TESTIMONIALS[0]!.role}</b></footer>
              </blockquote>
              <div className="home-testimonial-small-grid">
                {TESTIMONIALS.slice(1).map((item) => (
                  <blockquote key={item.role} data-reveal>
                    <p>“{item.quote}”</p>
                    <footer><span>사용자 후기</span><b>{item.role}</b></footer>
                  </blockquote>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="home-pricing" id="pricing">
          <div className="home-wrap">
            <div className="home-pricing-head" data-reveal>
              <div><p className="home-label">행사에 맞는 이용 기간</p><h2>필요한 날만 선택합니다.</h2></div>
              <p className="home-lead">손님 주문대금에는 수수료가 없습니다. 아래는 부스벨 서비스 이용요금이며, 최종 가격 확정 전 잠정안입니다.</p>
            </div>
            <div className="home-price-grid">
              {PLANS.map((plan) => (
                <article className={plan.featured ? "is-featured" : ""} key={plan.name} data-reveal>
                  {plan.featured && <span className="home-price-badge">가장 많이 선택</span>}
                  <p>{plan.name}</p><h3>{plan.price}</h3><span>{plan.note}</span>
                  <ul><li><Check aria-hidden />주문 수 제한 없음</li><li><Check aria-hidden />{plan.devices}</li><li><Check aria-hidden />주문·조리·호출·마감</li></ul>
                  <Link className={`home-button ${plan.featured ? "home-button-primary" : "home-button-ghost"}`} href="/pricing">플랜 자세히 보기</Link>
                </article>
              ))}
            </div>
            <div className="home-plan-included" data-reveal>
              <h3>모든 플랜에 포함</h3>
              <div>{["주문 수 무제한", "메뉴 수 무제한", "계좌이체·현금 기록", "조리 현황·호출 화면", "영업 시작·마감", "매출 리포트", "취소·환불 표시", "기기 연결"].map((item) => <span key={item}><Check aria-hidden />{item}</span>)}</div>
            </div>
            <div className="home-plan-boundary" data-reveal><ShieldCheck aria-hidden /><p><b>이 요금은 부스벨 서비스 이용료입니다.</b><span>손님이 내는 주문대금과는 완전히 별개이며, 주문대금은 부스 계좌와 현금함으로 직접 갑니다.</span></p></div>
            <p className="home-price-footnote">문자 발송 비용과 기기 수·이용 기간별 세부 조건은 요금제 화면에서 확정해 안내합니다.</p>
          </div>
        </section>

        <section className="home-faq" id="faq">
          <div className="home-wrap home-faq-layout">
            <div className="home-faq-heading" data-reveal>
              <p className="home-label">자주 묻는 질문</p><h2>시작하기 전에<br />확인해 보세요.</h2>
              <p>더 궁금한 점은 가입 후 운영 화면의 문의 경로에서 확인할 수 있습니다.</p>
            </div>
            <div className="home-faq-list">
              {FAQS.map(([question, answer], index) => (
                <FaqItem answer={answer} initiallyOpen={index === 0} key={question} question={question} />
              ))}
            </div>
          </div>
        </section>

        <section className="home-final" data-header-dark>
          <FestivalScene compact />
          <div className="home-wrap home-final-layout">
            <div className="home-final-copy" data-reveal>
              <p className="home-label home-label-light">다음 축제의 주문 방식</p>
              <h2>이번 축제는<br />종이 주문표 없이.</h2>
              <p>가입 없이 30초면 주문부터 호출까지 확인할 수 있습니다.</p>
              <div className="home-cta-row">
                <Link className="home-button home-button-light home-button-large" href="/demo">30초 체험하기 <ArrowRight aria-hidden size={18} /></Link>
                <Link className="home-button home-button-line-light home-button-large" href="/pricing">요금제 보기</Link>
              </div>
            </div>
            <div className="home-product-shell home-final-panel" data-reveal><DisplayScene /></div>
          </div>
        </section>
      </main>
      <HomeFooter />
    </div>
  );
}

function HomeHeader({ dark, menuOpen, onMenu, scrolled }: { dark: boolean; menuOpen: boolean; onMenu: () => void; scrolled: boolean }) {
  return (
    <header className={`home-header ${scrolled ? "is-scrolled" : ""} ${dark ? "is-dark" : ""}`}>
      <div className="home-wrap home-header-inner">
        <Link className="home-brand" href="/" aria-label="부스벨 홈"><BellRing aria-hidden />부스벨</Link>
        <nav className="home-nav" aria-label="주요 메뉴"><a href="#features">기능</a><Link href="/demo">체험</Link><Link href="/pricing">요금제</Link><a href="#faq">FAQ</a></nav>
        <div className="home-header-actions"><Link href="/login">로그인</Link><Link className="home-button home-button-primary home-button-small" href="/signup">시작하기</Link></div>
        <button className="home-menu-button" aria-expanded={menuOpen} aria-label={menuOpen ? "메뉴 닫기" : "메뉴 열기"} onClick={onMenu} type="button">{menuOpen ? <X aria-hidden /> : <Menu aria-hidden />}</button>
      </div>
      <nav className={`home-mobile-nav ${menuOpen ? "is-open" : ""}`} aria-label="모바일 메뉴">
        <a href="#features" onClick={onMenu}>기능</a><Link href="/demo" onClick={onMenu}>체험</Link><Link href="/pricing" onClick={onMenu}>요금제</Link><a href="#faq" onClick={onMenu}>FAQ</a><Link href="/login" onClick={onMenu}>로그인</Link><Link href="/signup" onClick={onMenu}>시작하기</Link>
      </nav>
    </header>
  );
}

function HomeFooter() {
  return (
    <footer className="home-footer">
      <div className="home-wrap home-footer-grid">
        <div><Link className="home-brand" href="/"><BellRing aria-hidden />부스벨</Link><p>축제 부스의 주문·조리·호출을 한 흐름으로 연결합니다.</p></div>
        <nav aria-label="하단 메뉴"><Link href="/demo">체험</Link><Link href="/pricing">요금제</Link><Link href="/login">로그인</Link><Link href="/signup">시작하기</Link></nav>
      </div>
      <div className="home-wrap home-footer-bottom"><span>© 2026 BoothBell</span><span aria-label="정책 문서 준비 중">이용약관 · 개인정보처리방침</span></div>
    </footer>
  );
}

function SetupCard({ body, icon: Icon, number, title }: { body: string; icon: LucideIcon; number: string; title: string }) {
  return <article className="home-setup-card" data-reveal><div><span>{number}</span><Icon aria-hidden /></div><h3>{title}</h3><p>{body}</p></article>;
}

function Expertise({ body, number, title }: { body: string; number: string; title: string }) {
  return <article data-reveal><span>{number}</span><h3>{title}</h3><p>{body}</p></article>;
}

function FaqItem({ answer, initiallyOpen, question }: { answer: string; initiallyOpen: boolean; question: string }) {
  const [open, setOpen] = useState(initiallyOpen);
  return <details data-reveal onToggle={(event) => setOpen(event.currentTarget.open)} open={open}><summary>{question}<Plus aria-hidden size={20} /></summary><p>{answer}</p></details>;
}

function FlowScene({ step }: { step: number }) {
  if (step === 0) return <div className="home-product-shell"><KioskScene /></div>;
  if (step === 1) return <div className="home-product-shell"><PaymentScene /></div>;
  if (step === 2) return <div className="home-product-shell"><KitchenScene /></div>;
  return <div className="home-product-shell"><DisplayScene /></div>;
}

function FeatureScene({ name }: { name: string }) {
  if (name === "kitchen") return <KitchenScene wide />;
  if (name === "display") return <DisplayScene />;
  if (name === "menu") return <MenuScene />;
  if (name === "report") return <ReportScene />;
  return <AdminOrderScene compact />;
}

function ProductHeader({ children, status = "영업 중" }: { children: ReactNode; status?: string }) {
  return <div className="home-ui-header"><div><BellRing aria-hidden /><b>부스벨</b><span>{children}</span></div><em><i />{status}</em></div>;
}

const order = { number: "47", amount: "13,000원", items: "떡볶이 2 · 순대 1", time: "오후 7:18" };

function AdminOrderScene({ compact }: { compact: boolean }) {
  return (
    <div className={`home-ui home-admin-ui ${compact ? "is-compact" : ""}`} aria-hidden="true">
      <aside><div className="home-ui-logo"><BellRing />부스벨</div><div className="home-ui-booth"><b>컴공과 주점</b><span>축제 2일차</span></div>{["주문 관리", "메뉴", "기기 연결", "마감 리포트"].map((item, index) => <span className={index === 0 ? "is-on" : ""} key={item}><LayoutDashboard />{item}</span>)}</aside>
      <div className="home-ui-main"><ProductHeader>주문 관리</ProductHeader><div className="home-ui-tabs"><span className="is-on">결제 대기 3</span><span>접수 8</span><span>조리 5</span><span>완료 21</span></div><div className="home-order-grid"><OrderCard number="47" highlight /><OrderCard number="46" /><OrderCard number="45" /><OrderCard number="44" /></div></div>
    </div>
  );
}

function OrderCard({ highlight, number }: { highlight?: boolean; number: string }) {
  return <div className={`home-order-card ${highlight ? "is-highlight" : ""}`}><div><strong>{number}</strong><span>입금 확인</span></div><b>{number === "47" ? order.items : "어묵 2 · 콜라 1"}</b><p>{number === "47" ? order.amount : "8,000원"} · {order.time}</p><i>접수하기</i></div>;
}

function KioskScene() {
  return <div className="home-ui home-kiosk-ui" aria-hidden="true"><ProductHeader>컴공과 주점</ProductHeader><div className="home-menu-grid"><MenuItem name="떡볶이" price="5,000원" selected /><MenuItem name="순대" price="4,000원" selected /><MenuItem name="어묵" price="3,000원" /><MenuItem name="콜라" price="2,000원" /></div><div className="home-cart-bar"><span>3개 담음</span><b>13,000원 · 주문하기</b></div></div>;
}

function MenuItem({ name, price, selected }: { name: string; price: string; selected?: boolean }) {
  return <div className={`home-menu-item ${selected ? "is-selected" : ""}`}><div className="home-food-shape"><Utensils /></div><p><b>{name}</b><span>{price}</span></p>{selected && <div className="home-quantity"><i>−</i><b>{name === "떡볶이" ? "2" : "1"}</b><i>＋</i></div>}</div>;
}

function PaymentScene() {
  return <div className="home-ui home-payment-ui" aria-hidden="true"><ProductHeader>47번 주문</ProductHeader><div className="home-payment-layout"><div><p className="home-ui-eyebrow">결제 방법</p><div className="home-pay-option is-selected"><Banknote /><p><b>계좌이체</b><span>부스 계좌로 직접 송금</span></p><Check /></div><div className="home-pay-option"><WalletCards /><p><b>현금</b><span>부스에 직접 결제</span></p></div></div><div className="home-payment-summary"><span>대기번호</span><strong>{order.number}</strong><p>{order.items}</p><div><span>입금할 금액</span><b>{order.amount}</b></div><small>카카오뱅크 3333-12-3456789<br />컴공과 학생회</small></div></div></div>;
}

function KitchenScene({ wide = false }: { wide?: boolean }) {
  const cards = [["47", "떡볶이 2 · 순대 1"], ["46", "어묵 2 · 콜라 1"], ["45", "떡볶이 1"], ["44", "순대 2"]];
  return <div className={`home-ui home-kitchen-ui ${wide ? "is-wide" : ""}`} aria-hidden="true"><ProductHeader>조리 현황</ProductHeader><div className="home-kitchen-summary"><span><b>떡볶이</b>4</span><span><b>순대</b>3</span><span><b>어묵</b>2</span></div><div className="home-kitchen-grid">{cards.map(([number, items], index) => <div className={index === 0 ? "is-highlight" : ""} key={number}><strong>{number}</strong><b>{items}</b><span>{index < 2 ? "조리 중" : "접수"}</span><i>{index === 0 ? "완료하기" : "조리 시작"}</i></div>)}</div></div>;
}

function DisplayScene() {
  return <div className="home-ui home-display-ui" aria-hidden="true"><div className="home-display-head"><div><BellRing /><p><b>컴공과 주점</b><span>주문이 준비되면 번호를 확인해 주세요.</span></p></div><em>오후 7:24</em></div><p className="home-display-label">준비 완료</p><div className="home-ready-numbers"><strong>41</strong><strong>43</strong><strong className="is-new">47</strong></div><p className="home-display-label home-display-muted">조리 중</p><div className="home-cooking-numbers">{[42, 44, 45, 46, 48, 49].map((number) => <span key={number}>{number}</span>)}</div></div>;
}

function MenuScene() {
  return <div className="home-ui home-menu-admin" aria-hidden="true"><ProductHeader>메뉴 관리</ProductHeader><div className="home-menu-toolbar"><span>메뉴 6개</span><i><Plus />메뉴 추가</i></div>{[["떡볶이", "5,000원", "판매 중"], ["순대", "4,000원", "판매 중"], ["어묵", "3,000원", "품절"], ["콜라", "2,000원", "판매 중"]].map(([name, price, state]) => <div className="home-menu-row" key={name}><span className="home-menu-thumb"><Utensils /></span><p><b>{name}</b><span>{price}</span></p><em className={state === "품절" ? "is-sold" : ""}>{state}</em><i>수정</i></div>)}</div>;
}

function ReportScene() {
  return <div className="home-ui home-report-ui" aria-hidden="true"><ProductHeader status="영업 마감">마감 리포트</ProductHeader><div className="home-report-kpis"><div><span>완료 주문</span><b>126건</b></div><div><span>총 주문금액</span><b>824,000원</b></div><div><span>계좌이체</span><b>693,000원</b></div><div><span>현금</span><b>131,000원</b></div></div><div className="home-report-chart"><div><span>떡볶이</span><i style={{ width: "92%" }} /><b>58</b></div><div><span>순대</span><i style={{ width: "74%" }} /><b>46</b></div><div><span>어묵</span><i style={{ width: "56%" }} /><b>35</b></div><div><span>콜라</span><i style={{ width: "40%" }} /><b>25</b></div></div><p>완료 주문 기준 · 영업일 9월 11일 오후 3:00 — 9월 12일 오전 12:42</p></div>;
}

function FestivalScene({ compact = false }: { compact?: boolean }) {
  return (
    <svg className={`home-festival-scene ${compact ? "is-compact" : ""}`} viewBox="0 0 1600 360" preserveAspectRatio="none" aria-hidden="true">
      <path className="home-festival-far" d="M0 282L125 208l104 35 112-111 126 98 124-67 112 77 147-129 141 126 104-58 128 95 147-52 130 60v78H0z" />
      <path className="home-festival-wire" d="M0 105c210 78 420-35 650 16 257 57 470-30 950 18" />
      {[[90,135],[250,139],[420,112],[595,111],[770,138],[945,126],[1120,118],[1295,127],[1470,136]].map(([cx,cy]) => <circle className="home-festival-light" cx={cx} cy={cy} r="5" key={`${cx}-${cy}`} />)}
      <path className="home-festival-near" d="M0 330h65v-94l92-50 91 50v94h73v-70l88-49 90 49v70h90v-110l104-62 106 62v110h95v-75l85-48 88 48v75h78v-96l96-55 97 55v96h60v-64l91-51 91 51v64h70v30H0z" />
    </svg>
  );
}
