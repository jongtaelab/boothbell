import { cn } from "@/lib/cn";

/**
 * 로그인 이후 이용권 선택부터 부스 운영까지 이어지는 제품 화면의 데스크톱 경계.
 *
 * 태블릿 이하에서는 화면을 모두 쓰고, 더 넓은 화면에서는 1024px 제품 영역만
 * 가운데에 남겨 사용자가 한 흐름에 집중할 수 있게 한다.
 */
export function ProductFrame({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className="min-h-dvh bg-ink-100 print:bg-white">
      <div
        className={cn(
          "mx-auto min-h-dvh w-full max-w-[1024px] bg-ink-50 min-[1025px]:border-x min-[1025px]:border-ink-200 print:max-w-none print:border-0 print:bg-white",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}
