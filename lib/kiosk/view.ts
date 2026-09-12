import type { CatalogItem } from "./cart";
import type { OrderStatus } from "@/lib/order-status";
export type UnavailableReason = "not-open" | "closed" | "inactive" | "expired" | "suspended" | "ended";
export function unavailableReason(session: {boothStatus:string;entitlement:string}): UnavailableReason {
  if(session.boothStatus==="suspended")return "suspended";
  if(session.boothStatus==="deleting"||session.boothStatus==="closed")return "ended";
  if(session.boothStatus==="active" && !["active","pilot","grace","cancelled-valid"].includes(session.entitlement))return "expired";
  return "inactive";
}
export const unavailableMessages: Record<UnavailableReason,{title:string;description:string}> = {
  "not-open":{title:"곧 시작해요",description:"운영자가 영업을 시작하면 이 화면이 자동으로 바뀝니다."},
  closed:{title:"오늘 영업이 끝났어요",description:"이용해 주셔서 감사합니다. 다음 영업을 시작하면 화면이 자동으로 바뀝니다."},
  inactive:{title:"지금은 주문을 받지 않아요",description:"부스가 주문을 준비하고 있어요. 운영자에게 문의해 주세요."},
  expired:{title:"이용 기간이 종료되었어요",description:"부스 운영자가 이용권을 확인하면 다시 주문할 수 있어요."},
  suspended:{title:"일시적으로 주문을 받지 않아요",description:"자세한 내용은 부스 운영자에게 문의해 주세요."},
  ended:{title:"이 부스는 운영이 종료됐어요",description:"이전 주문이나 환불은 부스 운영자에게 문의해 주세요."},
};
export type PublicCall = {
  id: string;
  queueNumber: number;
  status: OrderStatus;
};
export type KioskStatus = {
  mode: "order" | "display";
  available: boolean;
  scope: string;
  reason: UnavailableReason;
  boothName: string;
  calls: PublicCall[];
  items?: CatalogItem[];
  order?: {
    id: string;
    status: OrderStatus;
    paymentMethod: "transfer" | "cash";
    notifyConsent: boolean;
  } | null;
};
