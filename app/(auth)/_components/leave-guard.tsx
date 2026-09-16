"use client";
/**
 * 입력 중 나가기 경고 — 회원가입 화면에만 쓴다 (2026-09-16 · D-092 결정 3).
 *
 *  · 화면 안 링크(상단바 · "로그인" 등)를 누르면 우리 확인 창을 띄운다
 *  · 새로고침 · 탭 닫기 · 주소 직접 이동은 브라우저 기본 창만 가능하다 (beforeunload — 문구를 바꿀 수 없다)
 *  · ★ 앱 안의 브라우저 뒤로가기(클라이언트 이동)는 막지 않는다. history 에 가짜 항목을 넣어 가로채면
 *    뒤로가기를 두 번 눌러야 하는 등 더 어색해져서 쓰지 않기로 했다 (02_설계 §4 ②)
 *  · dirty 가 false 면 아무것도 하지 않는다 — 빈 폼은 조용히 이동
 */
import { useEffect, useRef, useState } from "react";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, Button,
} from "@/components/ui";

export function LeaveGuard({ dirty }: { dirty: boolean }) {
  const [target, setTarget] = useState<string | null>(null);
  /** 우리 창에서 "나가기" 를 눌렀다 — 브라우저 기본 창을 한 번 더 띄우지 않는다 */
  const leaving = useRef(false);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (leaving.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    // 캡처 단계에서 잡는다 — next/link 의 클릭 처리보다 먼저
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return; // 같은 화면(앵커·자기 자신)
      event.preventDefault();
      event.stopPropagation();
      setTarget(url.pathname + url.search + url.hash);
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  return (
    <AlertDialog open={target !== null} onOpenChange={(open) => { if (!open) setTarget(null); }}>
      <AlertDialogContent className="bg-white">
        <AlertDialogHeader>
          <AlertDialogTitle>가입을 그만둘까요?</AlertDialogTitle>
          <AlertDialogDescription className="text-ink-600">
            입력한 내용이 사라져요. 나중에 가입하려면 처음부터 다시 입력해야 합니다.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel variant="ghost">계속 입력하기</AlertDialogCancel>
          <Button
            type="button"
            variant="danger"
            onClick={() => {
              const to = target;
              setTarget(null);
              // 전체 이동 — 확인했으니 브라우저 기본 창으로 다시 묻지 않는다
              if (to) {
                leaving.current = true;
                window.location.assign(to);
              }
            }}
          >
            나가기
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
