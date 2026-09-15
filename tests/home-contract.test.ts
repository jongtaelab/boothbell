import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import postcss from 'postcss';
import { HomeContent } from '@/components/marketing/home/home-content';
import { toPreviewMarkup } from './fixtures/home-preview-paths';

const markup = renderToStaticMarkup(createElement(HomeContent));

describe('공개 홈의 이관 계약', () => {
  it('탭과 내부 이동은 중복 없는 실제 대상에 연결된다', () => {
    const ids = [...markup.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]!);
    expect(new Set(ids).size).toBe(ids.length);
    for (const match of markup.matchAll(/\b(?:href="#|aria-controls=")([^"#]+)"/g)) {
      expect(ids, `존재하지 않는 대상: ${match[1]}`).toContain(match[1]);
    }
    for (const match of markup.matchAll(/\baria-labelledby="([^"]+)"/g)) expect(ids).toContain(match[1]);
  });
  it('예시 음식과 브랜드는 배포되는 로컬 파일을 쓴다', () => {
    const imagePaths = [...markup.matchAll(/<img[^>]+src="([^"]+)"/g)].map(m => m[1]!);
    expect(new Set(imagePaths.filter(path => path.startsWith('/illustrations/food/'))).size).toBe(6);
    for (const path of imagePaths) {
      expect(path.startsWith('/')).toBe(true);
      expect(existsSync(resolve('public', path.slice(1))), path).toBe(true);
    }
  });
  it('다른 경로에 남는 CSS가 홈페이지 밖으로 새지 않는다', () => {
    const css = postcss.parse(readFileSync('components/marketing/home/home.css', 'utf8'));
    css.walkRules(rule => {
      if (rule.parent?.type === 'atrule' && /keyframes$/.test(rule.parent.name)) return;
      for (const selector of rule.selectors) expect(selector.startsWith('.boothbell-home'), selector).toBe(true);
    });
  });
  it('검토 HTML은 실제 React 본문과 같고 외부 에셋에 의존하지 않는다', () => {
    // 생성: npm run preview:home — 작업 폴더가 아니라 tests/fixtures 에 둔다 (작업 폴더를 done 으로 옮겨도 안 깨지게)
    const html = readFileSync('tests/fixtures/home-v3.html', 'utf8');
    const expected = toPreviewMarkup(markup);
    expect(html).toContain(expected.replace(/<link[^>]+rel="preload"[^>]*>/g, ''));
    for (const match of html.matchAll(/(?:src|href)="(\.\.\/\.\.\/public\/[^"]+)"/g)) {
      expect(existsSync(resolve('tests/fixtures', match[1]!)), match[1]).toBe(true);
    }
    expect(html).not.toMatch(/<img[^>]+src="https?:\/\//);
    expect(html).not.toContain("cdn.jsdelivr.net");
    expect(readFileSync('app/page.tsx', 'utf8')).not.toMatch(/readFileSync|in-progress/);
  });
});
