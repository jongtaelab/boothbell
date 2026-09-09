#!/bin/bash
# 부스벨 디자인 문서 → AI 프롬프트용 단일 파일로 합치기
#
#   ./build-context.sh                    디자인 시스템만 (01~07 + 10)
#   ./build-context.sh K1Menu             + 목업 화면 하나 (HTML section 그대로)
#   ./build-context.sh K1Menu K2Cart      + 여러 화면
#
# 화면 이름은 ../mockup/부스벨-전체화면.html 의 <section id="s-…"> 에서 s- 를 뺀 것.
#   목록:  grep -o 'id="s-[^"]*"' ../mockup/부스벨-전체화면.html
#
# 결과는 _context.md 로 저장된다. 이 파일은 커밋하지 않는다.
#
# 파일을 직접 읽을 수 있는 도구(Claude Code, Cursor 등)를 쓴다면
# 이 스크립트 없이 폴더 경로와 화면 이름만 알려주면 된다.

cd "$(dirname "$0")"
OUT="_context.md"
MOCKUP="../mockup/부스벨-전체화면.html"

{
  echo "# 부스벨 (BoothBell) — 디자인 컨텍스트"
  echo
  echo "> 아래 문서를 전부 읽고, 마지막에 오는 지시를 수행하세요."
  echo "> 색·폰트·간격 값은 임의로 바꾸지 말고 그대로 사용하세요."
  echo
  echo "---"
  echo

  for f in 01-principles.md 02-color.md 03-typography.md \
           04-layout.md 05-components.md 06-states.md 07-flows.md; do
    cat "$f"; echo; echo "---"; echo
  done

  for id in "$@"; do
    echo "## 목업 — $id"
    echo
    echo "> 아래는 목업 HTML 의 \`<section id=\"s-$id\">\` 이다. **인라인 스타일을 복사하지 말고**"
    echo "> 값은 위 디자인 문서의 토큰으로 옮긴다. 화면 구조·문구·요소 배치의 기준으로만 쓴다."
    echo
    echo '```html'
    awk -v id="s-$id" '
      index($0, "<section class=\"screen\" id=\"" id "\"") { p = 1 }
      p { print }
      p && /<\/section>/ { p = 0 }
    ' "$MOCKUP"
    echo '```'
    echo; echo "---"; echo
  done

  cat 10-checklist.md
} > "$OUT"

for id in "$@"; do
  grep -q "id=\"s-$id\"" "$MOCKUP" || echo "경고: 목업에 s-$id 화면이 없다" >&2
done

echo "생성: $(pwd)/$OUT  ($(( $(wc -c < "$OUT") / 1024 )) KB)"
