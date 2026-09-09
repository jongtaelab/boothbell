"use client"

/**
 * 토스트 (sonner).
 * 원본 shadcn 파일에서 두 가지를 고쳤다.
 *  1. next-themes 제거 — 부스벨은 다크 모드가 없다 (design/02-color.md).
 *     원본은 시스템 테마를 따라가서 손님 기기 설정에 따라 어두운 토스트가 떴다.
 *  2. var(--popover) 등 정의되지 않은 이름 → 우리 토큰으로 교체.
 * 지속 시간은 design/05-components.md §6 — 성공 3초 / 오류 5초 / 실행취소 5초.
 */
import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { Toaster as Sonner, type ToasterProps } from "sonner"

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--color-ink-0)",
          "--normal-text": "var(--color-ink-800)",
          "--normal-border": "var(--color-ink-200)",
          "--border-radius": "var(--radius-md)",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
