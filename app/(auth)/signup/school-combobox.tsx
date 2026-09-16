"use client";
/**
 * 학교 검색 — 대학알리미 스냅숏(lib/schools/schools.json)을 브라우저에서 검색한다.
 *
 * · 이 컴포넌트가 처음 나타날 때(「학교 축제」를 골랐을 때) 목록을 동적으로 불러온다 — 가입 화면 첫 번들에 넣지 않는다.
 * · 목록을 못 불러오면 한 번 다시 시도하고, 그래도 안 되면 직접 입력으로 바꾼다 — 가입은 막지 않는다.
 * · 목록에 없으면 "직접 입력" — 친 그대로 저장되고 관리자가 /admin/schools 에서 확인한다 (결정 D2).
 * · 폼에는 schoolCode(목록 선택) 또는 schoolName(직접 입력) 중 하나만 실린다. 이름·구분은 서버가 코드로 채운다.
 * → claude/done/2026-09/2026-W38_(09.14-09.20)/2026-09-16_가입_학교_선택!/02_설계.md §4
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui";
import { cn } from "@/lib/cn";
import { searchSchools } from "@/lib/schools/search";
import { AFFILIATION_LIMITS, SCHOOL_KIND_LABEL, type School } from "@/lib/schools/types";

type Load = "loading" | "ready" | "failed";

async function loadSchools(): Promise<readonly School[]> {
  try {
    return (await import("@/lib/schools/catalog")).SCHOOLS;
  } catch {
    return (await import("@/lib/schools/catalog")).SCHOOLS;
  }
}

function describe(school: School): string {
  return [school.region, school.campus, SCHOOL_KIND_LABEL[school.kind]].filter(Boolean).join(" · ");
}

export function SchoolCombobox({ initialCode, initialName, error }: {
  initialCode?: string; initialName?: string; error?: string;
}) {
  const uid = useId();
  const inputId = `f-school`;
  const listId = `${uid}-list`;
  const hintId = `${uid}-hint`;
  const errId = `${uid}-err`;
  const inputRef = useRef<HTMLInputElement>(null);

  const [schools, setSchools] = useState<readonly School[]>([]);
  const [load, setLoad] = useState<Load>("loading");
  const [manual, setManual] = useState(Boolean(initialName && !initialCode));
  const [manualName, setManualName] = useState(initialName ?? "");
  const [selected, setSelected] = useState<School | null>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    loadSchools().then(
      (list) => {
        if (!alive) return;
        setSchools(list);
        setLoad("ready");
        if (initialCode) {
          const found = list.find((s) => s.code === initialCode && !s.closed);
          if (found) setSelected(found);
        }
      },
      () => {
        if (!alive) return;
        setLoad("failed");
        setManual(true);
      },
    );
    return () => { alive = false; };
  }, [initialCode]);

  const results = useMemo(() => searchSchools(schools, query), [schools, query]);
  const describedBy = error ? errId : hintId;

  function choose(school: School) {
    setSelected(school);
    setQuery("");
    setOpen(false);
  }

  function goManual() {
    setManual(true);
    setManualName((prev) => prev || query.trim());
    setOpen(false);
    requestAnimationFrame(() => document.getElementById(`${inputId}-manual`)?.focus());
  }

  function backToSearch() {
    setManual(false);
    setSelected(null);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    // 한글 조합 중 Enter 는 글자 확정이다 — 고르기로 처리하지 않는다
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown") {
      e.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, results.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault(); setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      // 목록이 열려 있으면 Enter 는 고르기다 — 폼을 제출하지 않는다
      if (open && query.trim()) {
        e.preventDefault();
        const pick = results[active];
        if (pick) choose(pick); else goManual();
      }
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const label = <label htmlFor={manual ? `${inputId}-manual` : inputId} className="block text-sm font-semibold text-ink-800">학교</label>;
  const errorLine = error ? <p id={errId} className="text-[13px] text-danger">{error}</p> : null;

  // ── 직접 입력 ──────────────────────────────────────────────
  if (manual) {
    return (
      <div className="space-y-1.5">
        {label}
        <input type="hidden" name="schoolCode" value="" />
        <Input
          id={`${inputId}-manual`} name="schoolName" value={manualName} onChange={(e) => setManualName(e.target.value)}
          maxLength={AFFILIATION_LIMITS.schoolName} placeholder="학교 이름을 정확히 입력해 주세요" autoComplete="off"
          aria-invalid={error ? true : undefined} aria-describedby={describedBy} className="h-12 text-[15px]"
        />
        {errorLine ?? (
          <p id={hintId} className="text-[13px] text-ink-500">
            {load === "failed" ? "학교 목록을 불러오지 못했어요. 학교 이름을 직접 입력해 주세요." : "입력한 학교는 확인 후 목록에 추가할게요."}
          </p>
        )}
        {load === "ready" && (
          <button type="button" onClick={backToSearch} className="text-[13px] font-semibold text-brand-700 underline-offset-2 hover:underline">
            목록에서 다시 찾기
          </button>
        )}
      </div>
    );
  }

  // ── 고른 학교 ──────────────────────────────────────────────
  if (selected) {
    return (
      <div className="space-y-1.5">
        <p id={`${inputId}-label`} className="block text-sm font-semibold text-ink-800">학교</p>
        <input type="hidden" name="schoolCode" value={selected.code} />
        <div role="group" aria-labelledby={`${inputId}-label`} aria-describedby={error ? errId : undefined}
          className="flex min-h-12 items-center gap-3 rounded-md border border-brand-200 bg-brand-50 px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold text-ink-900">{selected.name}</p>
            <p className="truncate text-[13px] text-ink-600">{describe(selected)}</p>
          </div>
          <button
            type="button" onClick={backToSearch}
            className="inline-flex h-10 shrink-0 items-center gap-1 rounded-md px-2 text-[13px] font-semibold text-brand-700 hover:bg-brand-100"
          >
            <X size={14} aria-hidden /> 바꾸기<span className="sr-only"> ({selected.name})</span>
          </button>
        </div>
        {errorLine}
      </div>
    );
  }

  // ── 검색 ────────────────────────────────────────────────────
  const showList = open && query.trim().length > 0 && load === "ready";
  const optionId = (i: number) => `${uid}-opt-${i}`;
  return (
    <div className="space-y-1.5">
      {label}
      <input type="hidden" name="schoolCode" value="" />
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" aria-hidden />
        <Input
          ref={inputRef} id={inputId} value={query} autoComplete="off" spellCheck={false}
          placeholder={load === "loading" ? "학교 목록을 불러오는 중…" : "학교 이름 검색 (예: 서울대, 카이스트)"}
          role="combobox" aria-autocomplete="list" aria-expanded={showList} aria-controls={listId}
          aria-activedescendant={showList ? optionId(active) : undefined}
          aria-invalid={error ? true : undefined} aria-describedby={describedBy}
          onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          className="h-12 pl-9 text-[15px]"
        />
      </div>
      {showList && (
        <ul id={listId} role="listbox" aria-label="학교 검색 결과"
          className="max-h-72 overflow-y-auto rounded-md border border-ink-200 bg-white py-1 shadow-sm">
          {results.map((school, i) => (
            <li
              key={school.code} id={optionId(i)} role="option" aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()} onClick={() => choose(school)} onMouseEnter={() => setActive(i)}
              className={cn("flex min-h-12 cursor-pointer flex-col justify-center px-3 py-1.5", i === active && "bg-brand-50")}
            >
              <span className="text-[15px] font-semibold text-ink-900">{school.name}</span>
              <span className="text-[12px] text-ink-500">{describe(school)}</span>
            </li>
          ))}
          <li
            id={optionId(results.length)} role="option" aria-selected={active === results.length}
            onMouseDown={(e) => e.preventDefault()} onClick={goManual} onMouseEnter={() => setActive(results.length)}
            className={cn(
              "flex min-h-12 cursor-pointer items-center px-3 text-[14px] font-semibold text-brand-700",
              results.length > 0 && "border-t border-ink-100",
              active === results.length && "bg-brand-50",
            )}
          >
            {results.length === 0 ? `"${query.trim()}" 와 맞는 학교가 없어요 · 직접 입력하기` : "찾는 학교가 없나요? 직접 입력"}
          </li>
        </ul>
      )}
      {errorLine ?? <p id={hintId} className="text-[13px] text-ink-500">학교 이름 일부만 입력해도 찾을 수 있어요.</p>}
    </div>
  );
}
