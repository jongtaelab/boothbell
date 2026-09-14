import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Banknote, Landmark } from "lucide-react";
import { requireOwner, boothContext } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { booth } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { PrintButton } from "./print-button";
import styles from "./payment-guide.module.css";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "결제 안내 인쇄" };

export default async function PaymentGuidePage() {
  const session = await requireOwner();
  const settings = await withBooth(boothContext(session), (tx) =>
    booth.settings(tx),
  );
  if (!settings) notFound();

  let accountNumber = "";
  if (settings.accountNumberEnc) {
    try {
      accountNumber = decrypt(settings.accountNumberEnc);
    } catch {
      accountNumber = "";
    }
  }
  const transferReady = Boolean(
    settings.accountHolder && settings.bankName && accountNumber,
  );

  return (
    <main className={styles.screen}>
      <div className={styles.toolbar}>
        <Link
          href="/app/settings"
          className="inline-flex min-h-12 items-center gap-2 font-semibold text-ink-700"
        >
          <ArrowLeft size={19} /> 부스 설정으로
        </Link>
        <PrintButton />
      </div>

      <article className={styles.sheet}>
        <header className="border-b-2 border-brand-700 pb-6 text-center">
          <p className="text-lg font-bold text-brand-700">{settings.name}</p>
          <h1 className="mt-2 text-4xl font-black text-ink-900">
            주문 후 결제 안내
          </h1>
          <p className="mt-3 text-lg leading-relaxed text-ink-700">
            주문을 마치면 태블릿에 표시되는 대기번호와 금액을 확인해 주세요.
          </p>
        </header>

        <div className={styles.methods}>
          <section className={styles.method}>
            <Landmark size={34} className="text-brand-700" aria-hidden />
            <h2 className="mt-3 text-2xl font-black text-ink-900">계좌이체</h2>
            <ol className="mt-5 list-decimal space-y-3 pl-6 text-base leading-relaxed text-ink-800">
              <li>손님 휴대폰에서 아래 부스 계좌로 직접 송금해요.</li>
              <li>금액은 주문 완료 화면에 나온 금액을 입력해요.</li>
              <li>
                입금자명은 주문 완료 화면의 <strong>대기번호</strong>로 바꿔요.
              </li>
            </ol>
            {transferReady ? (
              <div className={styles.account}>
                <p className="font-semibold text-ink-700">직접 송금할 계좌</p>
                <p className="mt-2 text-xl font-black text-ink-900" data-tnum>
                  {settings.bankName} {accountNumber}
                </p>
                <p className="mt-2 text-base text-ink-700">
                  예금주 {settings.accountHolder}
                </p>
              </div>
            ) : (
              <div className="mt-6 rounded-lg bg-warn-bg p-4 font-semibold text-warn">
                인쇄 전에 부스 설정에서 계좌 정보를 저장해 주세요.
              </div>
            )}
            {settings.qrImageUrl && (
              <img
                src={settings.qrImageUrl}
                alt="부스 송금 QR"
                className={styles.qr}
              />
            )}
          </section>

          <section className={styles.method}>
            <Banknote size={34} className="text-brand-700" aria-hidden />
            <h2 className="mt-3 text-2xl font-black text-ink-900">현금</h2>
            <ol className="mt-5 list-decimal space-y-3 pl-6 text-base leading-relaxed text-ink-800">
              <li>
                태블릿에서 결제 방법으로 <strong>현금</strong>을 선택해요.
              </li>
              <li>주문 완료 화면의 금액과 대기번호를 확인해요.</li>
              <li>현금은 부스 운영자에게 직접 내요.</li>
            </ol>
            <div className={styles.account}>
              <p className="text-lg font-black text-ink-900">
                부스벨은 현금을 받거나 보관하지 않아요.
              </p>
              <p className="mt-2 leading-relaxed text-ink-700">
                현금은 이 부스의 운영자에게 직접 전달해 주세요.
              </p>
            </div>
          </section>
        </div>

        <footer className="mt-10 border-t border-ink-200 pt-6 text-center">
          <p className="text-xl font-black text-ink-900">
            부스벨은 결제를 받거나 대신 송금하지 않습니다.
          </p>
          <p className="mt-2 text-base text-ink-700">
            환불·주문 문의는 {settings.name} 운영자에게 직접 말씀해 주세요.
          </p>
        </footer>
      </article>
    </main>
  );
}
