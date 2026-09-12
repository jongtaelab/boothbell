import { and, count, eq, isNotNull, isNull } from "drizzle-orm";
import { booth, kiosk, menuItem } from "../schema";
import type { Tx } from "../tx";
import { ConflictError } from "../context";

/** 로그인한 부스의 이름·상태 — withBooth 안에서. RLS 가 자기 부스 한 행만 돌려준다 */
export async function current(tx: Tx) {
  const [row] = await tx.select({
    name: booth.name,
    status: booth.status,
    orderSteps: booth.orderSteps,
  }).from(booth).limit(1);
  return row ?? null;
}

export async function settings(tx: Tx, lock = false) {
  const query = tx.select({
    id: booth.id,
    name: booth.name,
    status: booth.status,
    accountHolder: booth.accountHolder,
    bankName: booth.bankName,
    accountNumberEnc: booth.accountNumberEnc,
    qrImageUrl: booth.qrImageUrl,
    orderSteps: booth.orderSteps,
    listMode: booth.listMode,
    pageSize: booth.pageSize,
    notifyEnabled: booth.notifyEnabled,
    notifyDailyLimit: booth.notifyDailyLimit,
  }).from(booth).limit(1);
  const [row] = await (lock ? query.for("update") : query);
  return row ?? null;
}

export async function updateSettings(tx: Tx, id: string, values: {
  name: string;
  accountHolder: string | null;
  bankName: string | null;
  accountNumberEnc: string | null;
  orderSteps: number;
  listMode: "scroll" | "pages";
  pageSize: number;
  notifyEnabled: boolean;
}) {
  const [row] = await tx.update(booth).set(values).where(eq(booth.id, id)).returning({ id: booth.id });
  return row ?? null;
}

export type SetupReadiness = {
  payment: boolean;
  menu: boolean;
  orderDevice: boolean;
};

/** D-056 — 경고가 아니라 DB 상태로 세팅 완료 조건을 판정한다. */
export async function setupReadiness(tx: Tx): Promise<SetupReadiness> {
  const [info] = await tx.select({
    accountHolder: booth.accountHolder,
    bankName: booth.bankName,
    accountNumberEnc: booth.accountNumberEnc,
    qrImageUrl: booth.qrImageUrl,
  }).from(booth).limit(1);
  const [menus] = await tx.select({ n: count() }).from(menuItem)
    .where(and(eq(menuItem.isActive, true), eq(menuItem.isSoldOut, false)));
  const [devices] = await tx.select({ n: count() }).from(kiosk)
    .where(and(eq(kiosk.mode, "order"), isNotNull(kiosk.pairedAt), isNull(kiosk.revokedAt)));
  return {
    payment: Boolean(info?.accountHolder && info.bankName && info.accountNumberEnc),
    menu: Number(menus?.n ?? 0) > 0,
    orderDevice: Number(devices?.n ?? 0) > 0,
  };
}

/** 세 조건을 같은 트랜잭션에서 다시 확인한 뒤 setup → active 로만 바꾼다. */
export async function activateWhenReady(tx: Tx) {
  const readiness = await setupReadiness(tx);
  if (!readiness.payment || !readiness.menu || !readiness.orderDevice) {
    throw new ConflictError("입금 정보, 판매 메뉴, 주문 기기 연결을 모두 끝내 주세요.");
  }
  const [row] = await tx.update(booth).set({ status: "active" })
    .where(eq(booth.status, "setup"))
    .returning({ id: booth.id });
  if (!row) throw new ConflictError("이미 세팅을 마쳤거나 지금은 활성화할 수 없습니다.");
  return row;
}

/** 키오스크 결제 안내에 필요한 최소 부스 정보. */
export async function kioskPaymentInfo(tx: Tx) {
  const [row] = await tx.select({
    name: booth.name,
    status: booth.status,
    accountHolder: booth.accountHolder,
    bankName: booth.bankName,
    accountNumberEnc: booth.accountNumberEnc,
    qrImageUrl: booth.qrImageUrl,
    notifyEnabled: booth.notifyEnabled,
  }).from(booth).limit(1);
  return row ?? null;
}
