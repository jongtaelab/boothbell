"use client";

import { useOperationDialog } from "@/components/app";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ImageIcon, Pencil, Plus, Trash2, Utensils } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, EmptyState, Input, Label, Switch } from "@/components/ui";
import { formatWon } from "@/lib/format";
import { archiveMenuAction, moveMenuAction, saveMenuAction, toggleSoldOutAction } from "./actions";

type Item = {
  id: string;
  name: string;
  price: number;
  description: string | null;
  imageUrl: string | null;
  isSoldOut: boolean;
};

export function MenuManager({ initialItems, canArchive, readOnly }: { initialItems: Item[]; canArchive: boolean; readOnly: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [editing, setEditing] = useState<Item | null | undefined>(undefined);
  const [pending, startTransition] = useTransition();
  const { confirmOperation, operationDialog } = useOperationDialog(readOnly || pending);
  useEffect(() => setItems(initialItems), [initialItems]);

  const toggle = (item: Item, soldOut: boolean) => {
    const before = items;
    setItems((current) => current.map((row) => row.id === item.id ? { ...row, isSoldOut: soldOut } : row));
    startTransition(async () => {
      const result = await toggleSoldOutAction(item.id, soldOut);
      if (!result.ok) { setItems(before); toast.error(result.error); }
      else toast.success(soldOut ? "품절로 바꿨습니다" : "판매를 다시 시작합니다");
      router.refresh();
    });
  };

  const move = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= items.length) return;
    const next = [...items];
    [next[index], next[nextIndex]] = [next[nextIndex]!, next[index]!];
    setItems(next);
    startTransition(async () => {
      const result = await moveMenuAction(next.map((item) => item.id));
      if (!result.ok) { setItems(items); toast.error(result.error); }
      else router.refresh();
    });
  };

  const remove = async (item: Item) => {
    if (!await confirmOperation(`「${item.name}」을 메뉴에서 지울까요? 과거 주문 기록은 남습니다.`)) return;
    startTransition(async () => {
      const result = await archiveMenuAction(item.id);
      if (!result.ok) toast.error(result.error);
      else { setItems((current) => current.filter((row) => row.id !== item.id)); toast.success("메뉴에서 지웠습니다"); }
      router.refresh();
    });
  };

  return (
    <>
      {operationDialog}
      {items.length > 0 && <div className="mb-4 flex justify-end">
        <Button type="button" onClick={() => setEditing(null)} disabled={readOnly}><Plus size={19} aria-hidden /> 메뉴 추가</Button>
      </div>}
      {items.length === 0 ? (
        <Card><EmptyState icon={Utensils} title="메뉴를 먼저 등록해 주세요" description="이름과 가격만 있으면 바로 시작할 수 있어요." action={<Button type="button" onClick={() => setEditing(null)} disabled={readOnly}>메뉴 추가</Button>} /></Card>
      ) : (
        <div className="space-y-3" aria-busy={pending || undefined}>
          {items.map((item, index) => (
            <Card key={item.id} className="p-3 sm:p-4">
              <div className="flex items-start gap-3">
              <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-ink-50 text-ink-400">
                {item.imageUrl ? <img src={item.imageUrl} alt="" className="size-full object-cover" /> : <ImageIcon size={22} aria-hidden />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="line-clamp-2 break-words font-semibold text-ink-900">{item.name}</p>
                  {item.isSoldOut && <span className="shrink-0 rounded bg-ink-50 px-2 py-1 text-xs font-semibold text-ink-600">품절</span>}
                </div>
                <p className="tnum mt-1 whitespace-nowrap text-sm text-ink-600">{formatWon(item.price)}</p>
              </div>
              </div>
              <div className="mt-3 flex items-center justify-end gap-1 border-t border-ink-100 pt-3">
                <Switch checked={item.isSoldOut} onCheckedChange={(checked) => toggle(item, checked)} disabled={readOnly || pending} aria-label={`${item.name} 품절`} />
                <button type="button" className="touch flex items-center justify-center text-ink-500 disabled:text-ink-300" onClick={() => move(index, -1)} disabled={readOnly || pending || index === 0} aria-label={`${item.name} 위로`}><ArrowUp size={18} /></button>
                <button type="button" className="touch flex items-center justify-center text-ink-500 disabled:text-ink-300" onClick={() => move(index, 1)} disabled={readOnly || pending || index === items.length - 1} aria-label={`${item.name} 아래로`}><ArrowDown size={18} /></button>
                <button type="button" className="touch flex items-center justify-center text-ink-600" onClick={() => setEditing(item)} disabled={readOnly} aria-label={`${item.name} 수정`}><Pencil size={18} /></button>
                {canArchive && <button type="button" className="touch flex items-center justify-center text-danger" onClick={() => remove(item)} disabled={readOnly || pending} aria-label={`${item.name} 삭제`}><Trash2 size={18} /></button>}
              </div>
            </Card>
          ))}
        </div>
      )}
      <MenuDialog item={editing} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); router.refresh(); }} />
    </>
  );
}

function MenuDialog({ item, onClose, onSaved }: { item: Item | null | undefined; onClose: () => void; onSaved: () => void }) {
  const [pending, startTransition] = useTransition();
  const open = item !== undefined;
  const submit = async (data: FormData) => {
    startTransition(async () => {
      const result = await saveMenuAction({
        id: item?.id,
        name: data.get("name"),
        price: data.get("price"),
        description: data.get("description"),
      });
      if (!result.ok) toast.error(result.error);
      else { toast.success(item ? "메뉴를 수정했습니다" : "메뉴를 추가했습니다"); onSaved(); }
    });
  };
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{item ? "메뉴 수정" : "메뉴 추가"}</DialogTitle><DialogDescription>이름과 가격만 적어도 저장할 수 있어요.</DialogDescription></DialogHeader>
        <form action={submit} className="space-y-4">
          <div className="space-y-2"><Label htmlFor="menu-name">메뉴 이름</Label><Input id="menu-name" name="name" defaultValue={item?.name ?? ""} maxLength={60} required autoFocus /></div>
          <div className="space-y-2"><Label htmlFor="menu-price">가격</Label><Input id="menu-price" name="price" type="number" min={0} max={10_000_000} step={100} defaultValue={item?.price ?? ""} inputMode="numeric" required /></div>
          <div className="space-y-2"><Label htmlFor="menu-description">설명 <span className="font-normal text-ink-500">선택</span></Label><textarea id="menu-description" name="description" defaultValue={item?.description ?? ""} maxLength={200} rows={3} className="w-full rounded-md border border-ink-200 bg-white px-3 py-2 leading-relaxed focus:border-brand-700 focus:outline-none" /></div>
          <div className="rounded-md bg-ink-50 p-3 text-[13px] leading-relaxed text-ink-600">메뉴 사진 기능은 준비 중입니다. 이름과 가격은 바로 저장할 수 있습니다.</div>
          <DialogFooter><Button type="button" variant="ghost" onClick={onClose}>취소</Button><Button type="submit" loading={pending} loadingText="저장하는 중">저장</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
