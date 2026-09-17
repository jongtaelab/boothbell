/**
 * 인증 화면 공통 틀 — 공개 화면 상단바 + 가운데 좁은 카드.
 *
 * 2026-09-16 (D-092) — 제목 위 화면 코드(A1·A2…)를 지웠다. 설계 문서용 이름이지 사용자에게 보일 말이 아니다.
 * 카드 위 "부스벨" 글자 대신 홈·요금제와 같은 상단바를 둔다 — 로그인 화면에서도 홈으로 돌아갈 길이 보이게.
 */
import { MarketingHeader } from "@/components/marketing";
import { ProductFrame } from "@/components/product-frame";

export function AuthShell({ title, description, current, children, footer }: {
  title: string;
  description?: React.ReactNode;
  current?: "login" | "signup";
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <ProductFrame>
      <MarketingHeader current={current} />
      <main className="flex justify-center px-4 py-10 sm:py-16">
        <div className="w-full max-w-[400px]">
          <div className="rounded-lg border border-ink-200 bg-white p-6">
            <h1 className="text-2xl font-bold text-ink-900">{title}</h1>
            {description && <div className="mt-2 text-[15px] leading-relaxed text-ink-600">{description}</div>}
            <div className="mt-6">{children}</div>
          </div>
          {footer && <div className="mt-4 text-center text-sm text-ink-500">{footer}</div>}
        </div>
      </main>
    </ProductFrame>
  );
}
