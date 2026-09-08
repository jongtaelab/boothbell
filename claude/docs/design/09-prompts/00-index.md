# 09. AI 프롬프트

> **부스벨 (BoothBell)**

## 파일

| 파일 | 용도 |
|---|---|
| [01-base.md](01-base.md) | **공통 헤더.** 붙여넣기 방식일 때 맨 앞에 |
| [02-screen.md](02-screen.md) | 화면 하나를 만들 때 |
| [03-landing.md](03-landing.md) | 랜딩 전용 |
| [04-review.md](04-review.md) | 결과 검토 (**새 세션에서**) |

## 붙여넣기 방식이면 한 번에 합치기

```bash
./build-context.sh kiosk    # 디자인 시스템 + 키오스크 5화면
```

`_context.md` 가 생성된다. 통째로 붙여넣는다.

| 명령 | 크기 |
|---|---|
| `./build-context.sh` | 75KB |
| `./build-context.sh kiosk` / `admin` / `public` / `auth` / `superadmin` | 95~105KB |
| `./build-context.sh all` | 163KB |

## 폴더를 옮길 때

`design/` 문서는 `../product/`를 참조한다. **`design/`만 옮기면 링크가 깨진다**
(동작에는 문제없음). 설계 배경까지 필요하면 `docs/`도 함께 옮긴다.

## 주의

| 항목 | 이유 |
|---|---|
| 한 번에 한 화면만 | 여러 개를 동시에 시키면 뒤로 갈수록 품질이 떨어진다 |
| 문서를 요약해서 읽게 하지 말 것 | 세부 규칙이 날아간다 |
| 색을 "알아서" 하게 두지 말 것 | 보라·그라데이션이 들어온다 |
| **검토는 새 세션에서** | 만든 세션은 자기가 만든 걸 통과시킨다 |
