/**
 * 학교 목록 스냅숏 생성 — `npm run schools:build` (로컬 전용 · 매년 3월 1회)
 *
 * 대학알리미「대학 및 전문대학정보」 API 에서 대학·전문대를 받아 lib/schools/schools.json 을 다시 쓴다.
 * 앱은 이 API 를 부르지 않는다. 가입 중 외부 장애가 가입 장애가 되지 않게 저장소의 스냅숏만 본다.
 * → claude/done/2026-09/2026-W38_(09.14-09.20)/2026-09-16_가입_학교_선택!/02_설계.md §3 · §5.1
 *
 * ★ 안전장치
 *   · 한 번 나간 코드는 지우지 않는다. 새 목록에 없으면 closed=1 로 남긴다 (옛 부스의 코드가 계속 풀린다).
 *   · 검색되는 학교가 이전보다 5% 넘게 줄면 쓰지 않고 멈춘다 (API 이상·범위 실수).
 *   · 인증키는 .env.local 의 DATA_GO_KR_KEY. Vercel 에 넣지 않는다.
 *     포털의 일반 인증키는 이미 URL 인코딩된 값이라 다시 인코딩하지 않는다.
 *
 * 옵션: --dry-run  (파일을 쓰지 않고 요약만)
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { INCLUDE_CODES, MANUAL_SCHOOLS } from "./overrides";
import type { SchoolKind, SchoolRow, SchoolSnapshot } from "../../lib/schools/types";

const ENDPOINT = "https://apis.data.go.kr/B340014/SchoolInfoService/getSchoolInfo";
const OUT = join(process.cwd(), "lib/schools/schools.json");
const PAGE = 1000;
const MAX_DROP = 0.05;

/** 넣는 학교 종류 → 부스벨 구분 (결정 8). 사이버대학·방송통신대학·대학원은 넣지 않는다 */
const KIND_BY_SCHOOL_TYPE: Record<string, SchoolKind> = {
  대학교: "univ",
  교육대학: "univ",
  산업대학: "univ",
  기술대학: "univ",
  "각종학교(대학)": "univ",
  전문대학: "college",
  기능대학: "college",
  "각종학교(전문)": "college",
};

/** 주소 첫 단어 → 짧은 시도 이름. 모르는 이름은 그대로 쓴다 */
const SIDO: Record<string, string> = {
  서울특별시: "서울", 부산광역시: "부산", 대구광역시: "대구", 인천광역시: "인천", 광주광역시: "광주",
  대전광역시: "대전", 울산광역시: "울산", 세종특별자치시: "세종", 경기도: "경기",
  강원도: "강원", 강원특별자치도: "강원", 충청북도: "충북", 충청남도: "충남",
  전라북도: "전북", 전북특별자치도: "전북", 전라남도: "전남", 전남광주통합특별시: "전남광주",
  경상북도: "경북", 경상남도: "경남", 경남: "경남", 제주특별자치도: "제주",
};

type ApiItem = Record<string, string>;

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

/** 응답은 <item> 아래 한 단계짜리 필드뿐이다. 파서 의존성을 들이지 않는다 */
function parseItems(xml: string): { items: ApiItem[]; total: number; error: string | null } {
  const error = xml.match(/<errMsg>([^<]*)<\/errMsg>/)?.[1] ?? null;
  const code = xml.match(/<resultCode>([^<]*)<\/resultCode>/)?.[1];
  if (error || (code && code !== "00")) return { items: [], total: 0, error: error ?? `resultCode ${code}` };
  const total = Number(xml.match(/<totalCount>(\d+)<\/totalCount>/)?.[1] ?? 0);
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
    const item: ApiItem = {};
    for (const f of (m[1] ?? "").matchAll(/<(\w+)>([\s\S]*?)<\/\1>/g)) item[f[1]!] = decodeXml(f[2]!).trim();
    return item;
  });
  return { items, total, error: null };
}

async function fetchYear(key: string, year: number): Promise<ApiItem[]> {
  const serviceKey = key.includes("%") ? key : encodeURIComponent(key);
  const all: ApiItem[] = [];
  for (let page = 1; ; page++) {
    const url = `${ENDPOINT}?serviceKey=${serviceKey}&pageNo=${page}&numOfRows=${PAGE}&svyYr=${year}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    const { items, total, error } = parseItems(await res.text());
    if (error) throw new Error(`대학알리미 API 오류 (${year}년 ${page}쪽): ${error}`);
    all.push(...items);
    if (items.length === 0 || all.length >= total) return all;
  }
}

function region(address: string): string {
  const [first, second] = address.split(/\s+/);
  const sido = first ? (SIDO[first] ?? first) : "";
  const sigungu = second && /(시|군|구)$/.test(second) ? second : "";
  return [sido, sigungu].filter(Boolean).join(" ");
}

function readPrevious(): SchoolSnapshot | null {
  return existsSync(OUT) ? (JSON.parse(readFileSync(OUT, "utf8")) as SchoolSnapshot) : null;
}

/** 한 학교 한 줄 — 갱신 PR 에서 바뀐 학교만 diff 로 보이게 */
function serialize(snapshot: SchoolSnapshot): string {
  const { schools, ...head } = snapshot;
  const lines = schools.map((row) => `    ${JSON.stringify(row)}`);
  const headJson = JSON.stringify(head, null, 2).replace(/\n}$/, "");
  return `${headJson},\n  "schools": [\n${lines.join(",\n")}\n  ]\n}\n`;
}

async function main() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const key = process.env.DATA_GO_KR_KEY?.trim();
  if (!key) throw new Error("DATA_GO_KR_KEY 가 없습니다 — .env.local 에 공공데이터포털 일반 인증키를 넣으세요.");
  const dryRun = process.argv.includes("--dry-run");

  // 올해 조사분이 아직 없으면 0건이 온다 → 데이터가 있는 가장 최근 해를 쓴다
  const thisYear = new Date().getFullYear();
  let year = 0;
  let items: ApiItem[] = [];
  for (let y = thisYear; y >= thisYear - 3; y--) {
    items = await fetchYear(key, y);
    if (items.length > 0) { year = y; break; }
  }
  if (!year) throw new Error("최근 4년 조사분이 모두 비어 있습니다 — API 상태를 확인하세요.");

  const fresh = new Map<string, SchoolRow>();
  for (const it of items) {
    const id = it.schlId ?? "";
    const kind = KIND_BY_SCHOOL_TYPE[it.schlKndNm ?? ""]
      ?? (INCLUDE_CODES[id] ? INCLUDE_CODES[id] : undefined);
    if (!kind || !/^\d{7}$/.test(id) || !it.schlNm) continue;
    const campus = it.psbsDivNm && it.psbsDivNm !== "본교" ? it.psbsDivNm : "";
    fresh.set(`U${id}`, [`U${id}`, it.schlNm, kind, campus, region(it.postNoAdrs ?? ""), 0]);
  }
  for (const row of MANUAL_SCHOOLS) fresh.set(row[0], row);

  const previous = readPrevious();
  const merged = new Map(fresh);
  const closedNow: string[] = [];
  for (const row of previous?.schools ?? []) {
    if (merged.has(row[0])) continue;
    merged.set(row[0], [row[0], row[1], row[2], row[3], row[4], 1]);
    if (row[5] === 0) closedNow.push(`${row[0]} ${row[1]}`);
  }

  const activeBefore = previous?.schools.filter((r) => r[5] === 0).length ?? 0;
  const activeAfter = [...merged.values()].filter((r) => r[5] === 0).length;
  const renamed = (previous?.schools ?? [])
    .filter((r) => fresh.has(r[0]) && fresh.get(r[0])![1] !== r[1])
    .map((r) => `${r[0]} ${r[1]} → ${fresh.get(r[0])![1]}`);

  console.log(`조사연도 ${year} · API ${items.length}건 · 넣음 ${fresh.size}건 (수동 ${MANUAL_SCHOOLS.length})`);
  console.log(`검색되는 학교 ${activeBefore} → ${activeAfter} · 새로 닫힘 ${closedNow.length} · 이름 바뀜 ${renamed.length}`);
  for (const line of [...closedNow.map((s) => `  닫힘 ${s}`), ...renamed.map((s) => `  이름 ${s}`)]) console.log(line);

  if (activeBefore > 0 && activeAfter < activeBefore * (1 - MAX_DROP)) {
    throw new Error(`검색되는 학교가 ${Math.round(MAX_DROP * 100)}% 넘게 줄었습니다 (${activeBefore} → ${activeAfter}). 파일을 쓰지 않습니다.`);
  }

  const schools = [...merged.values()].sort((a, b) => a[1].localeCompare(b[1], "ko") || a[0].localeCompare(b[0]));
  const snapshot: SchoolSnapshot = {
    source: "한국대학교육협의회 대학알리미 · 대학 및 전문대학정보 (공공데이터포털 15116816)",
    surveyYear: year,
    generatedAt: new Date().toISOString().slice(0, 10),
    schools,
  };
  if (dryRun) { console.log("--dry-run: 파일을 쓰지 않았습니다."); return; }
  writeFileSync(OUT, serialize(snapshot));
  console.log(`썼습니다 → lib/schools/schools.json (${schools.length}건)`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
