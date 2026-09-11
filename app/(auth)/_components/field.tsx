/**
 * 라벨 + 입력 + 그 칸의 에러. 터치 영역 48px (design/04-layout.md §2).
 */
import { Input } from "@/components/ui";

export function Field({ label, name, error, hint, ...input }: {
  label: string; name: string; error?: string; hint?: string;
} & React.ComponentProps<"input">) {
  const id = `f-${name}`;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold text-ink-800">{label}</label>
      <Input
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
        className="h-12 text-[15px]"
        {...input}
      />
      {error ? (
        <p id={`${id}-err`} className="text-[13px] text-danger">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-[13px] text-ink-500">{hint}</p>
      ) : null}
    </div>
  );
}
