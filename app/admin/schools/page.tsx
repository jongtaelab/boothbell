/**
 * 목록에 없는 학교 — 가입할 때 학교를 직접 입력한 부스를 이름별로 모아 본다 (결정 D2).
 * 여기서는 보기만 한다. 목록 추가는 파일을 고쳐 PR 로 한다 (아래 안내 · 02_설계.md §5.4).
 * 이미 가입한 부스에 목록 코드를 잇는 기능은 랭킹 작업 때 만든다.
 */
import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, Card } from "@/components/ui";
import { adminData, adminRead } from "@/lib/admin";
import { formatDate } from "@/lib/format";
import { SCHOOL_SNAPSHOT_INFO } from "@/lib/schools/catalog";
import { boothStatusLabel, healthTone } from "@/lib/admin/labels";
import { AdminPageShell } from "../_components/admin-page-shell";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "목록에 없는 학교" };

export default async function Page() {
  const groups = await adminRead("목록에 없는 학교 확인", adminData.unlistedSchools, { type: "school_list" });
  if (!groups) redirect("/admin/login");
  const booths = groups.reduce((sum, g) => sum + g.boothCount, 0);
  return (
    <AdminPageShell
      eyebrow="가입 데이터"
      title="목록에 없는 학교"
      description={
        <>
          가입할 때 검색으로 못 찾아 직접 입력한 학교입니다. 공백·괄호만 다른 입력은 한 줄로 묶었습니다. 지금 목록:{" "}
          {SCHOOL_SNAPSHOT_INFO.surveyYear}년 조사 · {SCHOOL_SNAPSHOT_INFO.generatedAt} 생성.
        </>
      }
    >
      <Card className="mt-6 space-y-2 p-4 text-sm text-ink-700">
        <p className="font-bold text-ink-900">목록에 추가하는 방법</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <b>약칭·오타로 못 찾음</b> (후보에 맞는 학교가 보임) → <code>lib/schools/aliases.ts</code> 에 약칭 추가
          </li>
          <li>
            <b>대학알리미에는 있지만 범위 밖</b> (사이버대학 등) → <code>scripts/schools/overrides.ts</code> 의{" "}
            <code>INCLUDE_CODES</code> → <code>npm run schools:build</code>
          </li>
          <li>
            <b>대학알리미에 없음</b> → 같은 파일 <code>MANUAL_SCHOOLS</code> 에 <code>M</code> 코드로 추가 →{" "}
            <code>npm run schools:build</code>
          </li>
        </ul>
        <p className="text-ink-500">
          파일을 고친 뒤 PR → 배포하면 다음 가입부터 검색됩니다. 이미 가입한 부스의 학교 이름은 그대로 남습니다.
        </p>
      </Card>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:max-w-md">
        <Card className="p-4">
          <p className="text-sm text-ink-500">입력된 학교 이름</p>
          <p className="tnum mt-1 text-2xl font-black text-ink-900">{groups.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-ink-500">해당 부스</p>
          <p className="tnum mt-1 text-2xl font-black text-ink-900">{booths}</p>
        </Card>
      </div>

      <Card className="mt-5 overflow-hidden p-0">
        {groups.length === 0 ? (
          <p className="p-6 text-sm text-ink-600">아직 직접 입력된 학교가 없습니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-ink-50 text-left text-ink-600">
                <tr>
                  <th className="p-3">입력된 이름</th>
                  <th className="p-3">부스</th>
                  <th className="p-3">처음 · 최근</th>
                  <th className="p-3">지금 목록의 후보</th>
                  <th className="p-3">부스 (최근 5)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100 align-top">
                {groups.map((g) => (
                  <tr key={g.key}>
                    <td className="p-3">
                      <p className="font-bold text-ink-900">{g.names[0]}</p>
                      {g.names.length > 1 && (
                        <p className="text-xs text-ink-500">다르게 쓴 것: {g.names.slice(1).join(" · ")}</p>
                      )}
                    </td>
                    <td className="tnum p-3">{g.boothCount}</td>
                    <td className="p-3 text-ink-600">
                      {formatDate(g.firstAt)}
                      <br />
                      {formatDate(g.lastAt)}
                    </td>
                    <td className="p-3">
                      {g.candidates.length === 0 ? (
                        <span className="text-ink-500">없음</span>
                      ) : (
                        <ul className="space-y-0.5">
                          {g.candidates.map((c) => (
                            <li key={c.code}>
                              {c.name}{" "}
                              <span className="text-xs text-ink-500">
                                {[c.region, c.campus].filter(Boolean).join(" · ")} · {c.code}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="p-3">
                      <ul className="space-y-0.5">
                        {g.booths.map((b) => (
                          <li key={b.id}>
                            <Link href={`/admin/booth/${b.id}`} className="font-semibold text-brand-700">
                              {b.name}
                            </Link>{" "}
                            <Badge tone={healthTone(b.status)}>{boothStatusLabel(b.status)}</Badge>
                            {b.department && <span className="text-xs text-ink-500"> · {b.department}</span>}
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </AdminPageShell>
  );
}
