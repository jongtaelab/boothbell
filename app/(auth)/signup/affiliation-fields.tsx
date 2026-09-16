"use client";
/**
 * A1 가입 — 소속 입력. "어디서 여는 부스인가요?" 에 따라 칸이 열린다 (한 화면 · 단계를 나누지 않는다).
 *   학교 축제      → 학교 검색(필수) · 학과·동아리(선택)
 *   그 밖의 행사   → 행사 이름(선택)
 * 가입 뒤에는 바꾸지 않는다 (결정 D4). 값은 전부 상태로 쥔다 — hidden · 제어 입력만 폼에 실린다. → claude/done/2026-09/2026-W38_(09.14-09.20)/2026-09-16_가입_학교_선택!/02_설계.md §4
 */
import { useState } from "react";
import { GraduationCap, Tent } from "lucide-react";
import { cn } from "@/lib/cn";
import { AFFILIATION_LIMITS, type EventKind } from "@/lib/schools/types";
import { Field } from "../_components/field";
import { SchoolCombobox } from "./school-combobox";

const CHOICES: { value: EventKind; label: string; hint: string; Icon: typeof Tent }[] = [
  { value: "school", label: "학교 축제", hint: "대학·전문대", Icon: GraduationCap },
  { value: "other", label: "다른 축제·행사", hint: "지역 축제·플리마켓 등", Icon: Tent },
];

export type AffiliationDefaults = {
  eventKind?: string; schoolCode?: string; schoolName?: string; department?: string; eventName?: string;
};

export function AffiliationFields({ defaults, errors, onPick }: {
  defaults?: AffiliationDefaults;
  errors: { eventKind?: string; school?: string; department?: string; eventName?: string };
  /** 선택지를 고르면 알린다 — 가입 폼의 이탈 경고(입력한 게 있나) 판단용 */
  onPick?: (kind: EventKind) => void;
}) {
  const initial = defaults?.eventKind === "school" || defaults?.eventKind === "other" ? defaults.eventKind : null;
  const [kind, setKindState] = useState<EventKind | null>(initial);
  const setKind = (value: EventKind) => { setKindState(value); onPick?.(value); };
  // 제어 입력 — React 19 는 action 이 끝나면 비제어 입력을 비운다 (코드 받기 뒤 "이메일 다시 입력" 에서 사라진다)
  const [department, setDepartment] = useState(defaults?.department ?? "");
  const [eventName, setEventName] = useState(defaults?.eventName ?? "");

  return (
    <div className="space-y-4">
      {/* 폼에 실리는 값은 이 hidden 하나다. 선택지는 input 이 아니라 role="radio" 버튼 —
          React 가 Action 실패 뒤 폼을 reset 하면 라디오 input 의 checked 가 풀려 다시 제출할 때 값이 빠진다 (09-16 브라우저 확인) */}
      <input type="hidden" name="eventKind" value={kind ?? ""} />
      <div className="space-y-1.5">
        <p id="f-eventKind-label" className="block text-sm font-semibold text-ink-800">어디서 여는 부스인가요?</p>
        <div role="radiogroup" aria-labelledby="f-eventKind-label" aria-describedby={errors.eventKind ? "f-eventKind-err" : undefined}
          aria-invalid={errors.eventKind ? true : undefined} className="grid grid-cols-2 gap-2">
          {CHOICES.map(({ value, label, hint, Icon }, i) => (
            <button
              key={value} type="button" role="radio" aria-checked={kind === value}
              // 고른 것이 없으면 첫 선택지로 탭 이동 · 고른 뒤에는 고른 것만 탭에 걸린다 (라디오 그룹 관례)
              tabIndex={kind === value || (!kind && i === 0) ? 0 : -1}
              onClick={() => setKind(value)}
              onKeyDown={(e) => {
                if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
                e.preventDefault();
                const next = CHOICES[(i + 1) % CHOICES.length]!;
                setKind(next.value);
                (e.currentTarget.parentElement?.children[(i + 1) % CHOICES.length] as HTMLElement | undefined)?.focus();
              }}
              className={cn(
                "flex min-h-[72px] flex-col items-start justify-center gap-0.5 rounded-md border bg-white px-3 py-2 text-left transition-colors outline-none",
                "focus-visible:ring-[3px] focus-visible:ring-ring/50",
                kind === value ? "border-brand-700 bg-brand-50" : "border-ink-200 hover:border-ink-300",
                errors.eventKind && !kind && "border-danger",
              )}
            >
              <span className="flex items-center gap-1.5 text-[15px] font-semibold break-keep text-ink-900">
                <Icon size={16} className={kind === value ? "text-brand-700" : "text-ink-500"} aria-hidden />
                {label}
              </span>
              <span className="text-[12px] break-keep text-ink-500">{hint}</span>
            </button>
          ))}
        </div>
        {errors.eventKind && <p id="f-eventKind-err" className="text-[13px] text-danger">{errors.eventKind}</p>}
      </div>

      {kind === "school" && (
        <>
          <SchoolCombobox initialCode={defaults?.schoolCode} initialName={defaults?.schoolName} error={errors.school} />
          <Field
            label="학과·동아리 (선택)" name="department" value={department} onChange={(e) => setDepartment(e.target.value)} error={errors.department}
            placeholder="예) 컴퓨터학과, 밴드 동아리" maxLength={AFFILIATION_LIMITS.department} autoComplete="off"
          />
        </>
      )}
      {kind === "other" && (
        <Field
          label="행사 이름 (선택)" name="eventName" value={eventName} onChange={(e) => setEventName(e.target.value)} error={errors.eventName}
          placeholder="예) 망원 플리마켓" maxLength={AFFILIATION_LIMITS.eventName} autoComplete="off"
        />
      )}
    </div>
  );
}
