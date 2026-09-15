/** Rebuild the review HTML from the exact server components, CSS and motion used by /. */
import { readFileSync, writeFileSync, mkdirSync, cpSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { transpileModule, ScriptTarget, ModuleKind } from 'typescript';
import { HomeContent } from '../components/marketing/home/home-content';
const preview = resolve('claude/done/2026-09/2026-W37_(09.07-09.13)/2026-09-12_메인화면_디자인_재설계/preview');
const css = readFileSync('components/marketing/home/home.css', 'utf8').replaceAll('/fonts/', 'assets/v3/fonts/');
const scrollRuntime = transpileModule(readFileSync('components/marketing/home/setup-scroll.ts', 'utf8'), {
  compilerOptions: { target: ScriptTarget.ES2022, module: ModuleKind.ES2022 },
}).outputText.replace(/^export /gm, '');
const runtime = scrollRuntime + '\n' + transpileModule(readFileSync('components/marketing/home/motion.ts', 'utf8'), {
  compilerOptions: { target: ScriptTarget.ES2022, module: ModuleKind.ES2022 },
}).outputText.replace(/^import .*;\n/gm, '').replace(/^export /gm, '');
const markup = renderToStaticMarkup(<div className="boothbell-home no-js"><HomeContent /></div>)
  .replaceAll('/brand/', 'assets/v3/brand/').replaceAll('/illustrations/food/', 'assets/v3/food/')
  .replace(/href="\/(login|signup|pricing)([^"]*)"/g, 'href="http://127.0.0.1:3004/$1$2"');
mkdirSync(`${preview}/assets/v3`, { recursive: true });
cpSync('public/fonts', `${preview}/assets/v3/fonts`, { recursive: true });
cpSync('public/brand', `${preview}/assets/v3/brand`, { recursive: true });
cpSync('public/illustrations/food', `${preview}/assets/v3/food`, { recursive: true });
writeFileSync(`${preview}/home-v3.html`, `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>부스벨 — 메인 V3</title><link rel="icon" href="assets/v3/brand/boothbell.png"><link rel="preload" href="assets/v3/fonts/PretendardVariable.woff2" as="font" type="font/woff2" crossorigin="anonymous"><style>body{margin:0}${css}</style></head><body>${markup}<script>${runtime}\nmountHome(document.querySelector('.boothbell-home'));</script></body></html>`);
console.log('Generated home-v3.html from production components and copied its local assets.');
