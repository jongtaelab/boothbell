"use client";
import { useRouter } from "next/navigation";
import { Button, Card } from "@/components/ui";
import { useKioskCart } from "../cart-store";
export function MissingOrder() {
  const cart = useKioskCart();
  const router = useRouter();
  return (
    <main className="mx-auto max-w-[620px] p-6">
      <Card className="p-7 text-center">
        <h1 className="text-2xl font-bold text-ink-900">
          주문 안내를 찾을 수 없어요
        </h1>
        <p className="mt-3 text-ink-600">
          주소가 잘못되었거나 이 기기의 주문이 아니에요. 이미 주문했다면 부스에
          접수 여부를 확인해 주세요.
        </p>
        <Button
          className="mt-6 w-full"
          onClick={() => {
            cart.clear();
            router.replace(cart.attempt ? "/k/cart" : "/k/menu");
          }}
        >
          주문 화면으로
        </Button>
      </Card>
    </main>
  );
}
