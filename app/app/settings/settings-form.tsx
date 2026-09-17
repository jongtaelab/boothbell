"use client";

import { useActionState, useEffect, useState } from "react";
import { Bell, Building2, ClipboardList, Landmark, List, Save } from "lucide-react";
import { toast } from "sonner";
import { Banner, Button, Card, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch } from "@/components/ui";
import { saveSettingsAction } from "./actions";

type Values = {
  name: string;
  accountHolder: string;
  bankName: string;
  accountNumber: string;
  orderSteps: number;
  listMode: "scroll" | "pages";
  pageSize: number;
  notifyEnabled: boolean;
  qrImageUrl: string | null;
};

const STEPS = [
  { value: 3, title: "3단계", detail: "결제 확인 → 조리 시작 → 완료 · 주점처럼 조리가 있는 부스" },
  { value: 2, title: "2단계", detail: "결제 확인 → 완료 · 조리 시작 버튼이 필요 없을 때" },
  { value: 1, title: "1단계", detail: "결제 확인하면 바로 완료 · 음료나 즉석 전달" },
] as const;

export function SettingsForm({ values, readOnly }: { values: Values; readOnly: boolean }) {
  const [state, action, pending] = useActionState(saveSettingsAction, null);
  const [listMode, setListMode] = useState(values.listMode);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (state?.ok) {
      toast.success("저장되었습니다");
      queueMicrotask(() => setDirty(false));
      delete document.body.dataset.settingsDirty;
    }
  }, [state?.ok]);
  useEffect(() => {
    document.body.dataset.settingsDirty = dirty ? "true" : "false";
    const protect = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
    };
    window.addEventListener("beforeunload", protect);
    return () => {
      window.removeEventListener("beforeunload", protect);
      delete document.body.dataset.settingsDirty;
    };
  }, [dirty]);

  return (
    <form action={action} className="space-y-5" onChange={(event) => {
      setDirty(true);
      const target = event.target as unknown as HTMLInputElement;
      if (target.name === "listMode") setListMode(target.value as "scroll" | "pages");
    }}>
      {readOnly && <Banner tone="warn">현재 부스는 읽기 전용입니다. 기록은 볼 수 있지만 설정은 바꿀 수 없어요.</Banner>}
      {state?.ok === false && <Banner tone="danger">{state.error}</Banner>}

      <Card className="p-5 sm:p-6">
        <SectionTitle icon={Building2} title="부스 정보" />
        <div className="mt-5 space-y-2">
          <Label htmlFor="name">부스 이름</Label>
          <Input id="name" name="name" defaultValue={values.name} maxLength={40} required disabled={readOnly} />
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <SectionTitle icon={Landmark} title="입금 정보" description="손님이 이 계좌로 직접 송금합니다. 부스벨은 돈을 받지 않아요." />
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label="예금주" name="accountHolder" value={values.accountHolder} disabled={readOnly} />
          <Field label="은행" name="bankName" value={values.bankName} disabled={readOnly} />
          <div className="sm:col-span-2">
            <Field label="계좌번호" name="accountNumber" value={values.accountNumber} disabled={readOnly} inputMode="numeric" />
            <p className="mt-2 text-[13px] leading-relaxed text-ink-500">키오스크 결제 안내에는 전체 번호가 표시돼요.</p>
          </div>
        </div>
        <div className="mt-5 rounded-lg border border-dashed border-ink-300 bg-ink-25 p-4">
          <p className="text-sm font-semibold text-ink-800">송금 QR</p>
          {values.qrImageUrl ? (
            // 저장된 URL은 서버가 owner 부스 행에서 읽은 값만 전달한다.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={values.qrImageUrl} alt="현재 송금 QR" className="mt-3 size-32 rounded-lg border border-ink-200 bg-white object-contain p-2" />
          ) : <p className="mt-2 text-sm text-ink-500">아직 등록된 QR이 없습니다.</p>}
          <p className="mt-3 text-[13px] text-ink-500">송금 QR 등록 기능은 준비 중입니다.</p>
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <SectionTitle icon={ClipboardList} title="주문 처리 단계" />
        <fieldset className="mt-5 space-y-3" disabled={readOnly}>
          <legend className="sr-only">처리 단계 선택</legend>
          {STEPS.map((step) => (
            <label key={step.value} className="flex min-h-16 cursor-pointer items-start gap-3 rounded-lg border border-ink-200 bg-white p-4 has-[:checked]:border-brand-700 has-[:checked]:ring-1 has-[:checked]:ring-brand-700">
              <input type="radio" name="orderSteps" value={step.value} defaultChecked={values.orderSteps === step.value} className="mt-1 size-4 accent-brand-700" />
              <span>
                <span className="block font-semibold text-ink-900">{step.title}</span>
                <span className="mt-1 block text-sm leading-relaxed text-ink-600">{step.detail}</span>
              </span>
            </label>
          ))}
        </fieldset>
      </Card>

      <Card className="p-5 sm:p-6">
        <SectionTitle icon={List} title="주문 목록" />
        <fieldset className="mt-5 grid gap-3 sm:grid-cols-2" disabled={readOnly}>
          <legend className="sr-only">목록 방식</legend>
          <Choice name="listMode" value="scroll" checked={values.listMode === "scroll"} title="스크롤로 보기" detail="한 화면에서 계속 내려 봐요" />
          <Choice name="listMode" value="pages" checked={values.listMode === "pages"} title="페이지로 나누기" detail="주문이 많을 때 위치를 유지해요" />
        </fieldset>
        <div className={listMode === "pages" ? "mt-4 max-w-[220px] space-y-2" : "hidden"}>
          <Label htmlFor="pageSize">한 페이지 주문 수</Label>
          <Select name="pageSize" defaultValue={String(values.pageSize)} disabled={readOnly} onValueChange={() => setDirty(true)}>
            <SelectTrigger id="pageSize" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent position="popper" align="start" sideOffset={6}>
              <SelectItem value="10">10건</SelectItem>
              <SelectItem value="20">20건</SelectItem>
              <SelectItem value="50">50건</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4">
          <SectionTitle icon={Bell} title="문자 알림" description="꺼도 주문과 호출 화면은 정상 동작해요." />
          <Switch defaultChecked={false} disabled aria-label="문자 알림 사용 준비 중" />
          <input type="hidden" name="notifyEnabled" value={values.notifyEnabled ? "on" : ""} />
        </div>
        <p className="mt-3 text-sm text-ink-500">문자 알림은 준비 중입니다. 주문과 호출 화면은 문자 없이 정상 동작합니다.</p>
      </Card>

      <Button type="submit" size="lg" className="w-full" loading={pending} loadingText="저장하는 중" disabled={readOnly}>
        <Save size={19} aria-hidden /> 저장하기
      </Button>
    </form>
  );
}
function SectionTitle({ icon: Icon, title, description }: { icon: typeof Building2; title: string; description?: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-ink-200 bg-white text-brand-700"><Icon size={21} aria-hidden /></div>
      <div>
        <h2 className="text-lg font-bold text-ink-900">{title}</h2>
        {description && <p className="mt-1 text-sm leading-relaxed text-ink-600">{description}</p>}
      </div>
    </div>
  );
}

function Field({ label, name, value, disabled, inputMode }: { label: string; name: string; value: string; disabled: boolean; inputMode?: "numeric" }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} defaultValue={value} disabled={disabled} inputMode={inputMode} />
    </div>
  );
}

function Choice({ name, value, checked, title, detail }: { name: string; value: string; checked: boolean; title: string; detail: string }) {
  return (
    <label className="flex min-h-20 cursor-pointer items-start gap-3 rounded-lg border border-ink-200 bg-white p-4 has-[:checked]:border-brand-700 has-[:checked]:ring-1 has-[:checked]:ring-brand-700">
      <input type="radio" name={name} value={value} defaultChecked={checked} className="mt-1 size-4 accent-brand-700" />
      <span><span className="block font-semibold text-ink-900">{title}</span><span className="mt-1 block text-sm text-ink-600">{detail}</span></span>
    </label>
  );
}
