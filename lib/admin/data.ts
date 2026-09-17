import "server-only";
import { decrypt, maskAccount } from "@/lib/crypto";
import { and, desc, eq, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import {
  account,
  auditLog,
  booth,
  businessDay,
  kiosk,
  notificationOutbox,
  order,
  orderItem,
  subscription,
} from "@/lib/db/schema";
import type { Tx } from "@/lib/db/tx";
import { AUDIT_PAGE_SIZE, auditDateRange, auditQuery, type AuditQuery } from "@/lib/audit/query";
import { SCHOOLS } from "@/lib/schools/catalog";
import { normalizeSchoolName, searchSchools } from "@/lib/schools/search";

export async function dashboard(tx: Tx) {
  const booths = await tx
    .select({ id: booth.id, name: booth.name, status: booth.status, createdAt: booth.createdAt })
    .from(booth)
    .orderBy(desc(booth.createdAt));
  const todayOrders = (await tx.execute(sql`
    SELECT booth_id, count(*)::int AS n, max(created_at) AS last_order_at,
           count(*) FILTER (WHERE status IN ('PENDING','PAID','PREPARING') AND created_at < now() - interval '20 minutes')::int AS delayed
    FROM "order" WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul'
    GROUP BY booth_id
  `)) as unknown as { booth_id: string; n: number; last_order_at: Date | null; delayed: number }[];
  const devices = (await tx.execute(sql`
    SELECT booth_id, count(*)::int AS n, max(last_seen) AS last_seen_at,
           count(*) FILTER (WHERE last_seen IS NULL OR last_seen < now() - interval '10 minutes')::int AS stale
    FROM kiosk WHERE revoked_at IS NULL GROUP BY booth_id
  `)) as unknown as { booth_id: string; n: number; last_seen_at: Date | null; stale: number }[];
  const openDays = await tx
    .select({ boothId: businessDay.boothId, serviceDate: businessDay.serviceDate, openedAt: businessDay.openedAt })
    .from(businessDay)
    .where(isNull(businessDay.closedAt));
  const issues = (await tx.execute(sql`
    SELECT b.id AS booth_id,
      ((SELECT count(*) FROM billing_checkout c WHERE c.booth_id=b.id AND (c.status='conflict' OR (c.status IN ('created','opened') AND c.created_at < now()-interval '30 minutes')))
      +(SELECT count(*) FROM email_outbox e WHERE e.booth_id=b.id AND e.status='failed')
      +(SELECT count(*) FROM notification_outbox n WHERE n.booth_id=b.id AND n.status='failed'))::int AS n
    FROM booth b
  `)) as unknown as { booth_id: string; n: number }[];
  const subscriptions = await tx
    .select({ boothId: subscription.boothId, status: subscription.status, periodEnd: subscription.periodEnd })
    .from(subscription)
    .orderBy(desc(subscription.createdAt));
  return booths.map((row) => {
    const orderInfo = todayOrders.find((item) => item.booth_id === row.id);
    const deviceInfo = devices.find((item) => item.booth_id === row.id);
    return {
      ...row,
      todayOrders: Number(orderInfo?.n ?? 0),
      delayedOrders: Number(orderInfo?.delayed ?? 0),
      lastOrderAt: orderInfo?.last_order_at ?? null,
      devices: Number(deviceInfo?.n ?? 0),
      staleDevices: Number(deviceInfo?.stale ?? 0),
      lastSeenAt: deviceInfo?.last_seen_at ?? null,
      openDay: openDays.find((item) => item.boothId === row.id) ?? null,
      issues: Number(issues.find((item) => item.booth_id === row.id)?.n ?? 0),
      subscription: subscriptions.find((item) => item.boothId === row.id) ?? null,
    };
  });
}

/**
 * 결제 감시 요약 — 대시보드 상단. 사람이 손을 대야 하는 것만 센다.
 *   conflict     : 돈은 들어왔는데 금액·상품이 달라 이용권을 열지 않은 결제
 *   pending      : 30분 넘게 확인 중인 결제
 *   unprocessed  : 처리되지 않은 채 쌓인 웹훅
 *   unmatched    : 최근 30일, 하루 동안 우리 결제와 잇지 못해 닫은 웹훅 (그로블 거래와 대조)
 *   failedMails  : 재시도를 다 쓰고 실패한 메일
 *   lastWebhookAt: 마지막으로 웹훅을 받은 시각 (24시간 넘게 없으면 의심한다 — 03 §5.5)
 */
export async function billingHealth(tx: Tx) {
  const rows = (await tx.execute(sql`
    SELECT
      (SELECT count(*)::int FROM billing_checkout WHERE status = 'conflict') AS conflicts,
      (SELECT count(*)::int FROM billing_checkout
        WHERE status IN ('created','opened') AND created_at < now() - interval '30 minutes') AS pending,
      (SELECT count(*)::int FROM webhook_event WHERE processed_at IS NULL AND signature_ok = true) AS unprocessed,
      (SELECT count(*)::int FROM webhook_event
        WHERE error_code LIKE 'UNMATCHED_%' AND processed_at > now() - interval '30 days') AS unmatched,
      (SELECT count(*)::int FROM email_outbox WHERE status = 'failed') AS failed_mails,
      (SELECT max(received_at) FROM webhook_event) AS last_webhook_at,
      (SELECT max(received_at) < now() - interval '24 hours' FROM webhook_event) AS webhook_stale
  `)) as unknown as {
    conflicts: number;
    pending: number;
    unprocessed: number;
    unmatched: number;
    failed_mails: number;
    last_webhook_at: Date | null;
    webhook_stale: boolean | null;
  }[];
  const row = rows[0];
  return {
    conflicts: Number(row?.conflicts ?? 0),
    pending: Number(row?.pending ?? 0),
    unprocessed: Number(row?.unprocessed ?? 0),
    unmatched: Number(row?.unmatched ?? 0),
    failedMails: Number(row?.failed_mails ?? 0),
    lastWebhookAt: row?.last_webhook_at ?? null,
    /** 판정은 DB 시각으로 한다 — 화면이 렌더 중에 현재 시각을 읽지 않게 (10 §12) */
    webhookStale: Boolean(row?.webhook_stale),
  };
}

export async function boothDetail(tx: Tx, id: string) {
  const [info] = await tx
    .select({
      id: booth.id,
      name: booth.name,
      status: booth.status,
      createdAt: booth.createdAt,
      bankName: booth.bankName,
      accountNumberEnc: booth.accountNumberEnc,
      eventKind: booth.eventKind,
      schoolCode: booth.schoolCode,
      schoolName: booth.schoolName,
      schoolKind: booth.schoolKind,
      department: booth.department,
      eventName: booth.eventName,
    })
    .from(booth)
    .where(eq(booth.id, id))
    .limit(1);
  if (!info) return null;
  const accounts = await tx
    .select({
      id: account.id,
      email: account.email,
      name: account.name,
      role: account.role,
      lastLoginAt: account.lastLoginAt,
    })
    .from(account)
    .where(eq(account.boothId, id));
  const kiosks = await tx
    .select({
      id: kiosk.id,
      name: kiosk.name,
      mode: kiosk.mode,
      lastSeen: kiosk.lastSeen,
      revokedAt: kiosk.revokedAt,
      stale: sql<boolean>`${kiosk.lastSeen} is null or ${kiosk.lastSeen} < now() - interval '10 minutes'`,
    })
    .from(kiosk)
    .where(eq(kiosk.boothId, id));
  const subscriptions = await tx
    .select({
      id: subscription.id,
      plan: subscription.plan,
      status: subscription.status,
      periodStart: subscription.periodStart,
      periodEnd: subscription.periodEnd,
      provider: subscription.provider,
    })
    .from(subscription)
    .where(eq(subscription.boothId, id))
    .orderBy(desc(subscription.createdAt), desc(subscription.id));
  const orders = await tx
    .select({
      id: order.id,
      queueNumber: order.queueNumber,
      status: order.status,
      paymentMethod: order.paymentMethod,
      totalAmount: order.totalAmount,
      createdAt: order.createdAt,
      phoneEnc: sql<
        string | null
      >`case when ${businessDay.closedAt} is null or ${businessDay.phonePurgeAt} > now() then ${order.phoneEnc} else null end`,
    })
    .from(order)
    .innerJoin(businessDay, and(eq(businessDay.boothId, order.boothId), eq(businessDay.serviceDate, order.serviceDate)))
    .where(eq(order.boothId, id))
    .orderBy(desc(order.createdAt))
    .limit(100);
  const items = orders.length
    ? await tx
        .select({ orderId: orderItem.orderId, name: orderItem.nameSnapshot, quantity: orderItem.quantity })
        .from(orderItem)
        .where(
          and(
            eq(orderItem.boothId, id),
            inArray(
              orderItem.orderId,
              orders.map((row) => row.id),
            ),
          ),
        )
    : [];
  // 결제 상태 (0016 · 2026-09-16). 금액과 상태만 — 구매자 정보는 애초에 저장하지 않는다.
  const checkouts = (await tx.execute(sql`
    SELECT id, plan_key, expected_amount, status, refund_requested_at IS NOT NULL AS refund_requested,
           merchant_uid IS NOT NULL AS has_merchant, created_at
    FROM billing_checkout WHERE booth_id = ${id} ORDER BY created_at DESC LIMIT 20
  `)) as unknown as {
    id: string;
    plan_key: string;
    expected_amount: number;
    status: string;
    refund_requested: boolean;
    has_merchant: boolean;
    created_at: Date;
  }[];
  const transactions = (await tx.execute(sql`
    SELECT id, kind, amount, original_amount, coupon_discount_amount, option_discount_amount,
           currency, occurred_at, provider FROM billing_transaction
    WHERE booth_id = ${id} ORDER BY occurred_at DESC LIMIT 20
  `)) as unknown as {
    id: string;
    kind: string;
    amount: number;
    original_amount: number | null;
    coupon_discount_amount: number | null;
    option_discount_amount: number | null;
    currency: string;
    occurred_at: Date;
    provider: string;
  }[];
  const mails = (await tx.execute(sql`
    SELECT id, template, status, attempts, last_error_code, created_at, updated_at FROM email_outbox
    WHERE booth_id = ${id} ORDER BY created_at DESC LIMIT 20
  `)) as unknown as {
    id: string;
    template: string;
    status: string;
    attempts: number;
    last_error_code: string | null;
    created_at: Date;
    updated_at: Date;
  }[];
  const notifications = await tx
    .select({
      id: notificationOutbox.id,
      orderId: notificationOutbox.orderId,
      status: notificationOutbox.status,
      attempts: notificationOutbox.attempts,
      lastErrorCode: notificationOutbox.lastErrorCode,
      createdAt: notificationOutbox.createdAt,
      sentAt: notificationOutbox.sentAt,
    })
    .from(notificationOutbox)
    .where(eq(notificationOutbox.boothId, id))
    .orderBy(desc(notificationOutbox.createdAt))
    .limit(20);
  const days = await tx
    .select({
      id: businessDay.id,
      serviceDate: businessDay.serviceDate,
      openedAt: businessDay.openedAt,
      closedAt: businessDay.closedAt,
      phonePurgeAt: businessDay.phonePurgeAt,
    })
    .from(businessDay)
    .where(eq(businessDay.boothId, id))
    .orderBy(desc(businessDay.openedAt))
    .limit(10);
  const changes = await tx
    .select({
      id: auditLog.id,
      action: auditLog.action,
      actorType: auditLog.actorType,
      targetType: auditLog.targetType,
      targetId: auditLog.targetId,
      reason: auditLog.reason,
      before: auditLog.before,
      after: auditLog.after,
      createdAt: auditLog.createdAt,
    })
    .from(auditLog)
    .where(and(eq(auditLog.boothId, id), sql`${auditLog.action} <> 'superadmin.read'`))
    .orderBy(desc(auditLog.createdAt))
    .limit(50);
  const { accountNumberEnc, ...safeInfo } = info;
  return {
    info: { ...safeInfo, maskedAccount: accountNumberEnc ? maskAccount(decrypt(accountNumberEnc)) : "미등록" },
    accounts: accounts.map(({ email, ...row }) => ({ ...row, maskedEmail: email.replace(/^(.).*(@.*)$/, "$1***$2") })),
    kiosks,
    subscriptions,
    checkouts,
    transactions,
    mails,
    notifications,
    days,
    changes,
    orders: orders.map(({ phoneEnc, ...row }) => {
      const digits = phoneEnc ? decrypt(phoneEnc).replace(/\D/g, "") : "";
      return {
        ...row,
        maskedPhone: digits.length >= 7 ? `${digits.slice(0, 3)}-****-${digits.slice(-4)}` : "—",
        hasContact: Boolean(phoneEnc),
      };
    }),
    items,
  };
}

/**
 * 목록에 없는 학교 — 가입할 때 학교를 직접 입력한 부스를 이름별로 묶는다 (02_설계.md §5.3 · 결정 D2).
 * 별도 로그 테이블 없이 booth 행이 기록이다. 공백·괄호만 다른 입력은 한 묶음으로 본다.
 * 목록 후보는 지금 스냅숏에서 같은 이름으로 검색한 결과다 — 약칭·범위 문제인지 판단을 돕는다.
 */
export async function unlistedSchools(tx: Tx) {
  const rows = await tx
    .select({
      id: booth.id,
      name: booth.name,
      status: booth.status,
      schoolName: booth.schoolName,
      department: booth.department,
      createdAt: booth.createdAt,
    })
    .from(booth)
    .where(and(eq(booth.eventKind, "school"), isNull(booth.schoolCode)))
    .orderBy(desc(booth.createdAt))
    .limit(1000);
  const groups = new Map<string, { key: string; variants: Map<string, number>; booths: typeof rows }>();
  for (const row of rows) {
    const typed = row.schoolName ?? "";
    const key = normalizeSchoolName(typed);
    const group = groups.get(key) ?? { key, variants: new Map<string, number>(), booths: [] };
    group.variants.set(typed, (group.variants.get(typed) ?? 0) + 1);
    group.booths.push(row);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((g) => {
      const names = [...g.variants.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
      return {
        key: g.key,
        names,
        boothCount: g.booths.length,
        firstAt: g.booths[g.booths.length - 1]!.createdAt,
        lastAt: g.booths[0]!.createdAt,
        booths: g.booths.slice(0, 5).map(({ id, name, status, department }) => ({ id, name, status, department })),
        candidates: searchSchools(SCHOOLS, names[0] ?? "", 3).map((c) => ({
          code: c.code,
          name: c.name,
          campus: c.campus,
          region: c.region,
        })),
      };
    })
    .sort((a, b) => b.boothCount - a.boothCount || b.lastAt.getTime() - a.lastAt.getTime());
}

export async function audit(tx: Tx, raw: AuditQuery) {
  const query = auditQuery.parse(raw);
  const range = auditDateRange(query);
  const rows = await tx
    .select({
      id: auditLog.id,
      createdAt: auditLog.createdAt,
      actorType: auditLog.actorType,
      actorId: auditLog.actorId,
      boothId: auditLog.boothId,
      boothName: booth.name,
      action: auditLog.action,
      targetType: auditLog.targetType,
      targetId: auditLog.targetId,
      reason: auditLog.reason,
      ip: auditLog.ip,
      before: auditLog.before,
      after: auditLog.after,
    })
    .from(auditLog)
    .leftJoin(booth, eq(booth.id, auditLog.boothId))
    .where(
      and(
        query.action ? eq(auditLog.action, query.action) : undefined,
        query.boothId ? eq(auditLog.boothId, query.boothId) : undefined,
        query.at ? lte(auditLog.createdAt, new Date(query.at)) : undefined,
        range.from ? gte(auditLog.createdAt, range.from) : undefined,
        range.until ? lt(auditLog.createdAt, range.until) : undefined,
      ),
    )
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(AUDIT_PAGE_SIZE + 1)
    .offset((query.page - 1) * AUDIT_PAGE_SIZE);
  return { rows: rows.slice(0, AUDIT_PAGE_SIZE), hasNext: rows.length > AUDIT_PAGE_SIZE };
}
