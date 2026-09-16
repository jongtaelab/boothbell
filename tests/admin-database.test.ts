import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { allowDdl, hasOwnerDatabase, loadEnvLocal } from "./helpers/env";
const browser=vi.hoisted(()=>({token:""}));
vi.mock("next/headers",()=>({cookies:async()=>({get:()=>browser.token ? {value:browser.token} : undefined}),headers:async()=>({get:()=>null})}));
loadEnvLocal();

describe.skipIf(!hasOwnerDatabase())("관리자 DB 인증·고권한 경계",{timeout:30000},()=>{
  const adminId=randomUUID(), boothId=randomUUID(), otherBooth=randomUUID(), accountId=randomUUID();
  let owner:ReturnType<typeof postgres>;
  let passwordHash:string;
  const password="local-admin-test-password";
  let auth:typeof import("@/lib/admin/auth");
  let session:typeof import("@/lib/admin/session");
  let token:typeof import("@/lib/admin/token");
  let tx:typeof import("@/lib/db/tx");
  let liveId:string;
  // sessionTokenHash 는 복구 로그인 테스트가 만든 살아 있는 세션으로 채운다 (W9-1 · 정책이 세션을 확인)
  const ctx:{type:"superadmin";superadminId:string;sessionTokenHash:string;reason:string}={type:"superadmin",superadminId:adminId,sessionTokenHash:"0".repeat(64),reason:"고권한 격리 검증"};
  beforeAll(async()=>{
    process.env.ADMIN_SESSION_SECRET ??= "isolated-admin-test-key-".repeat(3);
    owner=postgres(process.env.DIRECT_URL!,{max:1,prepare:false,onnotice:()=>{}});
    auth=await import("@/lib/admin/auth");session=await import("@/lib/admin/session");token=await import("@/lib/admin/token");tx=await import("@/lib/db/tx");
    const {hashPassword}=await import("@/lib/auth/password");
    passwordHash=await hashPassword(password);
    await owner`INSERT INTO super_admin(id,email,password_hash) VALUES(${adminId},${`${adminId}@example.invalid`},${passwordHash})`;
    for (const id of [boothId,otherBooth]) await owner`INSERT INTO booth(id,name,slug,status) VALUES(${id},'관리자 검증',${id},'active')`;
    await owner`INSERT INTO account(id,booth_id,email,password_hash,role,name,email_verified) VALUES(${accountId},${boothId},${`${accountId}@example.invalid`},'test','owner','검증',true)`;
  });
  afterAll(async()=>{
    if (!owner) return;
    if (allowDdl()) await owner.unsafe('DROP TRIGGER IF EXISTS admin_test_failure ON audit_log; DROP FUNCTION IF EXISTS admin_test_failure()');
    await owner`DELETE FROM booth WHERE id IN (${boothId},${otherBooth})`;
    // The immutable audit ledger intentionally survives fixture cleanup.
    // This entire isolated database is removed after verification.
    await owner`DELETE FROM super_admin WHERE id=${adminId}`;
    await owner.end();
    const {getSqlClient}=await import("@/lib/db/client");await getSqlClient().end({timeout:5});
  });
  /** 1단계. 비밀번호가 맞으면 challenge + 보낼 코드가, 복구 코드면 곧바로 세션이 돌아온다. */
  async function start(input:{recoveryCode?:string;password?:string;ip?:string}) {
    return auth.startAdminLogin({email:`${adminId}@example.invalid`,password:input.password??password,recoveryCode:input.recoveryCode},{ip:input.ip??`test-${randomUUID()}`,userAgent:"test"});
  }
  it("비밀번호가 맞아야 코드를 보내고, 코드 원문은 DB 에 남지 않는다",async()=>{
    // 틀린 비밀번호로는 메일도 대기 상태도 만들지 않는다 — 아무나 메일을 쏘아 과금시킬 수 없다.
    expect(await start({password:"wrong"})).toBe(false);
    const [none]=await owner`SELECT count(*)::int AS n FROM admin_email_challenge WHERE admin_id=${adminId}`;
    expect(none?.n).toBe(0);

    const started=await start({});
    if (started===false || started.kind!=="challenge") throw new Error("challenge expected");
    expect(started.mail.code).toMatch(/^\d{6}$/);
    expect(started.mail.to).toBe(`${adminId}@example.invalid`);
    // 1단계만으로는 세션이 없다
    const [pending]=await owner`SELECT * FROM admin_email_challenge WHERE admin_id=${adminId} AND used_at IS NULL AND revoked_at IS NULL`;
    expect(pending).toBeDefined();
    expect(pending!.purpose).toBe("login");
    expect(JSON.stringify(pending)).not.toContain(started.mail.code);
    expect(JSON.stringify(pending)).not.toContain(started.token);

    const accepted=await auth.finishAdminLogin({challengeToken:started.token,code:started.mail.code},{ip:"test-code",userAgent:"test"});
    if (accepted===false) throw new Error("login failed");
    const resolved=await session.resolveAdminSession(accepted.token);expect(resolved?.id).toBe(adminId);
    expect(accepted.notice.to).toBe(`${adminId}@example.invalid`);
    // 같은 코드는 두 번 쓰이지 않는다
    expect(await auth.finishAdminLogin({challengeToken:started.token,code:started.mail.code},{ip:"test-code",userAgent:"test"})).toBe(false);
    expect(await session.resolveAdminSession("old.payload.signature")).toBeNull();
    const [stored]=await owner`SELECT token_hash FROM admin_session WHERE id=${resolved!.sessionId}`;
    expect(stored?.token_hash).not.toBe(accepted.token);
  });

  it("코드를 5회 틀리면 그 대기 상태를 폐기한다 · 만료된 코드는 거부한다",async()=>{
    const started=await start({});
    if (started===false || started.kind!=="challenge") throw new Error("challenge expected");
    const wrong=started.mail.code==="000000" ? "111111" : "000000";
    for (let i=0;i<5;i++) expect(await auth.finishAdminLogin({challengeToken:started.token,code:wrong},{ip:`test-wrong-${randomUUID()}`,userAgent:"test"})).toBe(false);
    // 다섯 번째에서 폐기됐으므로 맞는 코드도 더는 통하지 않는다
    expect(await auth.finishAdminLogin({challengeToken:started.token,code:started.mail.code},{ip:`test-wrong-${randomUUID()}`,userAgent:"test"})).toBe(false);
    const [row]=await owner`SELECT attempts,revoked_at FROM admin_email_challenge WHERE challenge_hash=${token.hashAdminSecret(started.token,"challenge")}`;
    expect(row?.attempts).toBe(5);expect(row?.revoked_at).not.toBeNull();

    const fresh=await start({});
    if (fresh===false || fresh.kind!=="challenge") throw new Error("challenge expected");
    await owner`UPDATE admin_email_challenge SET expires_at=now()-interval '1 second' WHERE challenge_hash=${token.hashAdminSecret(fresh.token,"challenge")}`;
    expect(await auth.finishAdminLogin({challengeToken:fresh.token,code:fresh.mail.code},{ip:`test-expired-${randomUUID()}`,userAgent:"test"})).toBe(false);
  });

  it("새 코드를 받으면 이전 코드는 죽고, 재발송은 60초·5회로 막는다",async()=>{
    const first=await start({});
    if (first===false || first.kind!=="challenge") throw new Error("challenge expected");
    const second=await start({});
    if (second===false || second.kind!=="challenge") throw new Error("challenge expected");
    // 1단계를 다시 하면 앞의 대기 상태는 폐기된다 — 살아 있는 코드는 언제나 하나뿐이다
    expect(await auth.finishAdminLogin({challengeToken:first.token,code:first.mail.code},{ip:`test-old-${randomUUID()}`,userAgent:"test"})).toBe(false);

    // 방금 보냈으므로 재발송은 거절된다
    expect(await auth.resendAdminLoginCode(second.token)).toBeNull();
    await owner`UPDATE admin_email_challenge SET last_sent_at=now()-interval '61 seconds' WHERE challenge_hash=${token.hashAdminSecret(second.token,"challenge")}`;
    const resent=await auth.resendAdminLoginCode(second.token);
    expect(resent?.code).toMatch(/^\d{6}$/);
    // 재발송하면 이전 코드는 즉시 무효, 새 코드로만 들어간다
    expect(await auth.finishAdminLogin({challengeToken:second.token,code:second.mail.code},{ip:`test-resend-${randomUUID()}`,userAgent:"test"})).toBe(false);

    await owner`UPDATE admin_email_challenge SET sent_count=5,last_sent_at=now()-interval '61 seconds',attempts=0,revoked_at=NULL WHERE challenge_hash=${token.hashAdminSecret(second.token,"challenge")}`;
    expect(await auth.resendAdminLoginCode(second.token)).toBeNull();
  });

  it("복구 코드 동시 사용은 한 번만 성공하고 기존 세션을 모두 폐기한다",async()=>{
    const code=token.newRecoveryCodes()[0]!;
    await owner`INSERT INTO admin_recovery_code(admin_id,code_hash) VALUES(${adminId},${token.hashAdminSecret(token.normalizeRecovery(code),"recovery")})`;
    // 복구 코드는 1단계에서 곧바로 세션이 된다 — 코드 메일을 기다리지 않는다
    const results=await Promise.all([start({recoveryCode:code}),start({recoveryCode:code})]);
    const successes=results.filter(row=>row!==false && row.kind==="session");expect(successes).toHaveLength(1);
    const resolved=await session.resolveAdminSession(successes[0]!.token);expect(resolved?.recovered).toBe(true);liveId=resolved!.sessionId;browser.token=successes[0]!.token;ctx.sessionTokenHash=resolved!.tokenHash;
    expect(resolved!.tokenHash).toBe(token.hashAdminSecret(successes[0]!.token,"session"));
    const [remaining]=await owner`SELECT count(*)::int AS n FROM admin_session WHERE admin_id=${adminId} AND revoked_at IS NULL`;
    expect(remaining?.n).toBe(1);
    const logs=await owner`SELECT * FROM audit_log WHERE target_id=${adminId}`;
    expect(JSON.stringify(logs)).not.toContain(code);
  });
  it("만료·폐기·비활성 관리자 세션을 거부한다",async()=>{
    const raw=token.newAdminToken();const id=randomUUID();
    await owner`INSERT INTO admin_session(id,admin_id,token_hash,expires_at) VALUES(${id},${adminId},${token.hashAdminSecret(raw,"session")},now()-interval '1 second')`;
    expect(await session.resolveAdminSession(raw)).toBeNull();
    await expect(tx.withSuperadmin(ctx,t=>t.execute(sql`SELECT require_live_admin(${id}::uuid)`))).rejects.toThrow();
    await owner`UPDATE admin_session SET expires_at=now()+interval '1 hour',revoked_at=now() WHERE id=${id}`;
    expect(await session.resolveAdminSession(raw)).toBeNull();
    // 폐기한 세션은 소유자 연결로도 되살리지 못한다 (0013 · W9-7)
    await expect(owner`UPDATE admin_session SET revoked_at=NULL WHERE id=${id}`).rejects.toThrow(/revoked sessions cannot be restored/);
    const raw2=token.newAdminToken();
    await owner`INSERT INTO admin_session(admin_id,token_hash,expires_at) VALUES(${adminId},${token.hashAdminSecret(raw2,"session")},now()+interval '1 hour')`;
    expect(await session.resolveAdminSession(raw2)).not.toBeNull();
    await owner`UPDATE super_admin SET disabled_at=now() WHERE id=${adminId}`;
    expect(await session.resolveAdminSession(raw2)).toBeNull();
    // 비활성 관리자는 살아 있는 세션 해시를 넣어도 RLS 에서 0행이다
    const disabledRows=await tx.withSuperadmin(ctx,t=>t.execute(sql`SELECT id FROM booth WHERE id=${boothId}`));
    expect(disabledRows).toHaveLength(0);
    await owner`UPDATE super_admin SET disabled_at=NULL WHERE id=${adminId}`;
    await owner`UPDATE admin_session SET revoked_at=now() WHERE token_hash=${token.hashAdminSecret(raw2,"session")}`;
  });
  it("부스 정지·해제는 원래 상태로 복원하고 일반 계정과 잘못된 세션은 거부한다",async()=>{
    const change=(suspend:boolean)=>tx.withSuperadmin(ctx,t=>t.execute(sql`SELECT admin_set_booth_state(${liveId}::uuid,${boothId}::uuid,${suspend},'지원 요청 검증',NULL)`));
    await change(true);let [row]=await owner`SELECT status,suspended_from FROM booth WHERE id=${boothId}`;
    expect(row).toMatchObject({status:"suspended",suspended_from:"active"});
    await change(false);[row]=await owner`SELECT status,suspended_from FROM booth WHERE id=${boothId}`;
    expect(row).toMatchObject({status:"active",suspended_from:null});
    await expect(tx.withBooth({type:"account",boothId,accountId,role:"owner"},t=>t.execute(sql`SELECT admin_set_booth_state(${liveId}::uuid,${boothId}::uuid,true,'권한 거부 검증',NULL)`))).rejects.toThrow();
    await expect(tx.withSuperadmin(ctx,t=>t.execute(sql`SELECT admin_set_booth_state(${randomUUID()}::uuid,${boothId}::uuid,true,'세션 거부 검증',NULL)`))).rejects.toThrow();
    await expect(tx.withSuperadmin(ctx,t=>t.execute(sql`SELECT admin_set_booth_state(${liveId}::uuid,${boothId}::uuid,true,'',NULL)`))).rejects.toThrow();
  });
  // 트리거를 만드는 검증 — 일회용 DB 에서만 (TEST_ALLOW_DDL=true)
  it.skipIf(!allowDdl())("감사 기록 실패 시 부스 변경도 롤백한다",async()=>{
    await owner.unsafe(`CREATE FUNCTION admin_test_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.booth_id='${boothId}'::uuid AND NEW.action='admin.booth_suspended' THEN RAISE EXCEPTION 'forced failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER admin_test_failure BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION admin_test_failure()`);
    await expect(tx.withSuperadmin(ctx,t=>t.execute(sql`SELECT admin_set_booth_state(${liveId}::uuid,${boothId}::uuid,true,'원자성 테스트',NULL)`))).rejects.toThrow();
    const [row]=await owner`SELECT status FROM booth WHERE id=${boothId}`;expect(row?.status).toBe("active");
    await owner.unsafe('DROP TRIGGER admin_test_failure ON audit_log; DROP FUNCTION admin_test_failure()');
  });
  it("수동 이용권 생성과 조정은 지정한 최신 이용권에만 적용한다",async()=>{
    const end=new Date(Date.now()+86400000).toISOString();
    await tx.withSuperadmin(ctx,t=>t.execute(sql`SELECT admin_adjust_subscription(${liveId}::uuid,${boothId}::uuid,NULL,${end}::timestamptz,'active','지원 기간 부여',NULL)`));
    const [sub]=await owner`SELECT * FROM subscription WHERE booth_id=${boothId}`;
    expect(sub).toMatchObject({provider:"manual",plan:"support",status:"active"});
    await expect(tx.withSuperadmin(ctx,t=>t.execute(sql`SELECT admin_adjust_subscription(${liveId}::uuid,${otherBooth}::uuid,${sub!.id}::uuid,${end}::timestamptz,'active','다른 부스 거부',NULL)`))).rejects.toThrow();
    await tx.withSuperadmin(ctx,t=>t.execute(sql`SELECT admin_adjust_subscription(${liveId}::uuid,${boothId}::uuid,${sub!.id}::uuid,${end}::timestamptz,'cancelled','갱신 취소 조정',NULL)`));
    const [changed]=await owner`SELECT status,provider FROM subscription WHERE id=${sub!.id}`;expect(changed).toMatchObject({status:"cancelled",provider:"manual"});
  });
  it("연락처는 사유·대상·보존기한을 확인하며 평문을 로그에 남기지 않는다",async()=>{
    const {encrypt,decrypt}=await import("@/lib/crypto");
    const id=randomUUID(), plain="01012345678", encrypted=encrypt(plain);
    await owner`INSERT INTO business_day(booth_id,service_date,opened_by) VALUES(${boothId},'2026-09-12',${accountId})`;
    await owner`INSERT INTO "order"(id,booth_id,service_date,queue_number,total_amount,idempotency_key,phone_enc) VALUES(${id},${boothId},'2026-09-12',1,1000,${id},${encrypted})`;
    const read=(target:string)=>tx.withSuperadmin(ctx,t=>t.execute(sql`SELECT admin_reveal_contact(${liveId}::uuid,${target}::uuid,${id}::uuid,'고객 요청 처리',NULL) AS value`));
    await expect(read(otherBooth)).rejects.toThrow();
    const result=await read(boothId) as unknown as {value:string}[];
    expect(decrypt(result[0]!.value)).toBe(plain);
    const logs=await owner`SELECT * FROM audit_log WHERE target_id=${id}`;
    expect(logs).toHaveLength(1);expect(JSON.stringify(logs)).not.toContain(plain);expect(JSON.stringify(logs)).not.toContain(encrypted);
    await owner`UPDATE business_day SET closed_at=now()-interval '8 days',phone_purge_at=now()-interval '1 day' WHERE booth_id=${boothId}`;
    await expect(read(boothId)).rejects.toThrow();
    const {boothDetail}=await import("@/lib/admin/data");
    const detail=await tx.withSuperadmin(ctx,t=>boothDetail(t,boothId));
    expect(detail?.orders[0]?.hasContact).toBe(false);
    expect(JSON.stringify(detail)).not.toContain(encrypted);
    expect(JSON.stringify(detail)).not.toContain("accountNumberEnc");
  });
  // F-7a — 마감 안 한 영업일이어도 주문 +7일이 지나면 관리자도 번호를 볼 수 없다 (0014 · purge-phones 와 같은 기준)
  it("마감하지 않은 영업일의 7일 지난 연락처는 관리자도 공개할 수 없다",async()=>{
    const {encrypt}=await import("@/lib/crypto");
    const stale=randomUUID(), fresh=randomUUID();
    await owner`INSERT INTO business_day(booth_id,service_date,opened_by) VALUES(${boothId},'2026-09-01',${accountId})`;
    await owner`INSERT INTO "order"(id,booth_id,service_date,queue_number,total_amount,idempotency_key,phone_enc,created_at) VALUES
      (${stale},${boothId},'2026-09-01',1,1000,${stale},${encrypt("01011112222")},now()-interval '8 days'),
      (${fresh},${boothId},'2026-09-01',2,1000,${fresh},${encrypt("01033334444")},now()-interval '6 days')`;
    const read=(order:string)=>tx.withSuperadmin(ctx,t=>t.execute(sql`SELECT admin_reveal_contact(${liveId}::uuid,${boothId}::uuid,${order}::uuid,'고객 요청 처리',NULL) AS value`));
    await expect(read(stale)).rejects.toThrow();
    await expect(read(fresh)).resolves.toHaveLength(1);
  });
  it("복구 코드 재발급은 재인증 후 기존 코드를 전부 폐기한다",async()=>{
    const {rotateRecoveryCodes}=await import("@/lib/admin/recovery");
    const {requestAdminCode}=await import("@/lib/admin/reauth");
    const old=token.newRecoveryCodes()[0]!;
    await owner`INSERT INTO admin_recovery_code(admin_id,code_hash) VALUES(${adminId},${token.hashAdminSecret(token.normalizeRecovery(old),"recovery")})`;
    // 재확인 코드는 로그인한 관리자가 이 화면에서 직접 받는다 (메일은 보내지 않는다 — 코드가 반환값에 실려 온다)
    const pending=await requestAdminCode("rotate_recovery");
    expect(pending?.code).toMatch(/^\d{6}$/);
    const code=pending!.code;
    expect(await rotateRecoveryCodes({password:"wrong",code})).toBeNull();
    const codes=await rotateRecoveryCodes({password,code});expect(codes).toHaveLength(10);
    // 쓴 코드는 두 번 통하지 않는다
    expect(await rotateRecoveryCodes({password,code})).toBeNull();
    const [remaining]=await owner`SELECT count(*)::int AS n FROM admin_recovery_code WHERE admin_id=${adminId} AND used_at IS NULL`;
    expect(remaining?.n).toBe(10);
    expect(await start({recoveryCode:old})).toBe(false);
    const logs=await owner`SELECT * FROM audit_log WHERE target_id=${adminId}`;
    expect(JSON.stringify(logs)).not.toContain(codes![0]);
  });

  it("일반 계정·키오스크는 관리자 자료와 명령에 접근하지 못한다",async()=>{
    const accountCtx={type:"account",boothId,accountId,role:"owner"} as const;
    const hidden=await tx.withBooth(accountCtx,async t=>{
      const [row]=await t.execute(sql`SELECT (SELECT count(*) FROM super_admin)::int AS admins,(SELECT count(*) FROM admin_session)::int AS sessions,(SELECT count(*) FROM admin_recovery_code)::int AS codes`) as unknown as {admins:number;sessions:number;codes:number}[];
      return row;
    });
    expect(hidden).toEqual({admins:0,sessions:0,codes:0});
    await expect(tx.withBooth({type:"kiosk",boothId,kioskId:randomUUID(),mode:"order"},t=>t.execute(sql`SELECT admin_set_booth_state(${liveId}::uuid,${boothId}::uuid,true,'키오스크 권한 거부',NULL)`))).rejects.toThrow();
    await expect(tx.withSuperadmin({...ctx,superadminId:randomUUID()},t=>t.execute(sql`SELECT require_live_admin(${liveId}::uuid)`))).rejects.toThrow();
    const changed=await tx.withSuperadmin(ctx,t=>t.execute(sql`UPDATE booth SET status='closed' WHERE id=${boothId} RETURNING id`));
    expect(changed).toHaveLength(0);
    // 비밀번호 해시 교체는 system 문맥(lib/admin/reauth)만 할 수 있다.
    // 앱 역할에 컬럼 권한은 있어도 RLS(admin_identity_auth_update)가 관리자 문맥을 0행으로 만든다.
    const forbidden=await tx.withSuperadmin(ctx,t=>t.execute(sql`UPDATE super_admin SET password_hash='forbidden' WHERE id=${adminId} RETURNING id`));
    expect(forbidden).toHaveLength(0);
    const [intact]=await owner`SELECT password_hash FROM super_admin WHERE id=${adminId}`;
    expect(intact?.password_hash).toBe(passwordHash);
  });

  // ADM-07 — 개별 폐기는 지정한 세션만, 전체 폐기는 현재 세션을 남긴다. 다른 관리자의 세션은 건드리지 못한다.
  // (화면은 현재 기기에 개별 로그아웃 버튼을 두지 않는다. 서버가 현재 세션 id 를 받으면 그것은 로그아웃과 같다.)
  it("ADM-07 개별·전체 세션 폐기는 현재 세션을 보호하고 감사에 건수만 남긴다",async()=>{
    const {revokeAdminSessions,listAdminSessions}=await import("@/lib/admin/commands");
    const [live]=await owner`SELECT token_hash FROM admin_session WHERE id=${liveId}`;expect(live).toBeDefined();
    const extra=[randomUUID(),randomUUID()];
    for (const id of extra) await owner`INSERT INTO admin_session(id,admin_id,token_hash,expires_at) VALUES(${id},${adminId},${token.hashAdminSecret(token.newAdminToken(),"session")},now()+interval '1 hour')`;
    const otherAdmin=randomUUID(), otherSession=randomUUID();
    await owner`INSERT INTO super_admin(id,email,password_hash) VALUES(${otherAdmin},${`${otherAdmin}@example.invalid`},'x')`;
    await owner`INSERT INTO admin_session(id,admin_id,token_hash,expires_at) VALUES(${otherSession},${otherAdmin},${token.hashAdminSecret(token.newAdminToken(),"session")},now()+interval '1 hour')`;
    try {
      const listed=(await listAdminSessions()).map(s=>s.id);
      expect(listed).toEqual(expect.arrayContaining([liveId,...extra]));
      expect(listed).not.toContain(otherSession);
      expect(await revokeAdminSessions({id:extra[0],reason:"개별 폐기 검증"})).toBe(1);
      expect(await revokeAdminSessions({id:otherSession,reason:"다른 관리자 세션 거부 검증"})).toBe(0);
      // 앞 테스트가 살려 둔 세션이 있을 수 있다 — 현재 세션을 뺀 나머지 전부
      expect(await revokeAdminSessions({reason:"전체 폐기 검증"})).toBe(listed.length-2);
      const rows=await owner`SELECT id, revoked_at IS NOT NULL AS revoked FROM admin_session WHERE id IN (${liveId},${extra[0]!},${extra[1]!},${otherSession})`;
      const state=Object.fromEntries(rows.map(r=>[r.id,r.revoked]));
      expect(state).toEqual({[liveId]:false,[extra[0]!]:true,[extra[1]!]:true,[otherSession]:false});
      const [alive]=await owner`SELECT count(*)::int AS n FROM admin_session WHERE admin_id=${adminId} AND revoked_at IS NULL AND expires_at>now()`;
      expect(alive?.n).toBe(1);
      expect(await session.resolveAdminSession(browser.token)).not.toBeNull();
      const logs=await owner`SELECT after,reason FROM audit_log WHERE action='admin.sessions_revoked' AND target_id=${adminId} ORDER BY created_at`;
      expect(logs.map(l=>l.after.count)).toEqual([1,0,listed.length-2]);
    } finally {
      await owner`DELETE FROM super_admin WHERE id=${otherAdmin}`;
    }
  });

  // ADM-03 — 같은 IP 에서 15분에 5회 실패하면 맞는 자격 증명도 거부한다. 없는 이메일도 같은 결과(false)다.
  // 복구 코드를 "맞는 자격 증명" 으로 쓴다: 차단이 자격 증명 확인보다 먼저라는 증거로 코드가 소모되지 않아야 한다.
  // ★ 성공하면 모든 세션을 폐기하므로 이 파일의 마지막에 둔다.
  it("ADM-03 5회 실패 뒤 15분 제한 · 계정 존재 여부를 드러내지 않는다",async()=>{
    const ip=`test-rate-${randomUUID()}`;
    const attempt=(input:{email?:string;password?:string;recoveryCode?:string})=>auth.startAdminLogin({email:input.email??`${adminId}@example.invalid`,password:input.password??password,recoveryCode:input.recoveryCode},{ip,userAgent:"test"});
    expect(await attempt({email:`nobody-${randomUUID()}@example.invalid`,password:"wrong"})).toBe(false);
    for (let i=0;i<4;i++) expect(await attempt({password:"wrong"})).toBe(false);
    const code=token.newRecoveryCodes()[0]!;
    await owner`INSERT INTO admin_recovery_code(admin_id,code_hash) VALUES(${adminId},${token.hashAdminSecret(token.normalizeRecovery(code),"recovery")})`;
    expect(await attempt({recoveryCode:code})).toBe(false);
    const [unused]=await owner`SELECT used_at FROM admin_recovery_code WHERE code_hash=${token.hashAdminSecret(token.normalizeRecovery(code),"recovery")}`;
    expect(unused?.used_at).toBeNull();
    const [failed]=await owner`SELECT count(*)::int AS n FROM audit_log WHERE action='admin.login_failed' AND ip=${ip}`;
    expect(failed?.n).toBe(5);
    // 다른 IP 는 영향받지 않는다 — 같은 코드로 로그인된다
    expect(await auth.startAdminLogin({email:`${adminId}@example.invalid`,password,recoveryCode:code},{ip:`test-rate-other-${randomUUID()}`,userAgent:"test"})).not.toBe(false);
  });

});
