/**
 * 공개 홈(/)의 서버 컴포넌트·CSS·모션으로 검토용 정적 HTML 을 만든다.
 *
 * 출력: tests/fixtures/home-v3.html — tests/home-contract.test.ts 가 실제 React 본문과 같은지 대조한다.
 * 자산은 복사하지 않고 public/ 을 상대 경로로 가리킨다. 파일을 브라우저로 직접 열어도 보인다.
 * ★ 진행 중 작업 폴더에 의존하지 않는다 — 작업 폴더를 done 으로 옮겨도 CI 가 깨지지 않게.
 *
 * 실행: npm run preview:home
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { transpileModule, ScriptTarget, ModuleKind } from 'typescript';
import { HomeContent } from '../components/marketing/home/home-content';
import { PREVIEW_PUBLIC, toPreviewMarkup } from '../tests/fixtures/home-preview-paths';

const out = resolve('tests/fixtures');
const css = readFileSync('components/marketing/home/home.css', 'utf8').replaceAll('/fonts/', `${PREVIEW_PUBLIC}fonts/`);
const scrollRuntime = transpileModule(readFileSync('components/marketing/home/setup-scroll.ts', 'utf8'), {
  compilerOptions: { target: ScriptTarget.ES2022, module: ModuleKind.ES2022 },
}).outputText.replace(/^export /gm, '');
const runtime = scrollRuntime + '\n' + transpileModule(readFileSync('components/marketing/home/motion.ts', 'utf8'), {
  compilerOptions: { target: ScriptTarget.ES2022, module: ModuleKind.ES2022 },
}).outputText.replace(/^import .*;\n/gm, '').replace(/^export /gm, '');
const markup = toPreviewMarkup(renderToStaticMarkup(<div className="boothbell-home no-js"><HomeContent /></div>));
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/home-v3.html`, `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>부스벨 — 메인 V3</title><link rel="icon" href="${PREVIEW_PUBLIC}brand/boothbell.png"><link rel="preload" href="${PREVIEW_PUBLIC}fonts/PretendardVariable.woff2" as="font" type="font/woff2" crossorigin="anonymous"><style>body{margin:0}${css}</style></head><body>${markup}<script>${runtime}\nmountHome(document.querySelector('.boothbell-home'));</script></body></html>`);
console.log('tests/fixtures/home-v3.html 을 실제 홈 컴포넌트로 다시 만들었습니다.');
