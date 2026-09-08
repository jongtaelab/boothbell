#!/bin/bash
# 부스벨 디자인 문서 → AI 프롬프트용 단일 파일로 합치기
#
#   ./build-context.sh              디자인 시스템만 (74KB)
#   ./build-context.sh admin        + 어드민 와이어프레임
#   ./build-context.sh kiosk        + 키오스크 와이어프레임
#   ./build-context.sh public       + 공개 화면
#   ./build-context.sh auth         + 인증
#   ./build-context.sh superadmin   + 슈퍼어드민
#   ./build-context.sh all          전부 (179KB)
#
# 결과는 _context.md 로 저장된다. 이 파일은 커밋하지 않는다.
#
# 파일을 직접 읽을 수 있는 도구(Claude Code, Cursor 등)를 쓴다면
# 이 스크립트 없이 폴더 경로만 알려주면 된다.

cd "$(dirname "$0")"
OUT="_context.md"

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

  case "$1" in
    public)     W="08-wireframes/01-public.md" ;;
    auth)       W="08-wireframes/02-auth.md" ;;
    admin)      W="08-wireframes/03-admin.md" ;;
    kiosk)      W="08-wireframes/04-kiosk.md" ;;
    superadmin) W="08-wireframes/05-superadmin.md" ;;
    all)        W="08-wireframes/0*.md" ;;
    *)          W="" ;;
  esac

  if [ -n "$W" ]; then
    for f in $W; do cat "$f"; echo; echo "---"; echo; done
  fi

  cat 10-checklist.md
} > "$OUT"

echo "생성: $(pwd)/$OUT  ($(( $(wc -c < "$OUT") / 1024 )) KB)"
