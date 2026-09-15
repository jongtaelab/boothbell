# 메인 화면 검토본

- 최신: [home-v3.html](home-v3.html) — 실제 React 홈과 동일한 구성·모션·음식 일러스트.
- 비교: [home-v2.html](home-v2.html), [home.html](home.html).
- 생성: 저장소 루트에서 `node --import tsx scripts/generate-home-preview.tsx`.
- 정본은 `components/marketing/home/`이다. V3 HTML을 단독 수정하면 다음 생성 시 덮어쓴다.
- HTML 이미지·폰트는 assets/v3에 포함된다. 로그인·가입·요금 상세 링크는 실제 로컬 앱 `http://127.0.0.1:3004`로 연결한다.
- 실제 앱: `npm run build -- --webpack` 후 `npm run start -- --hostname 127.0.0.1 --port 3004`.
- HTML: 이 preview 폴더에서 `python3 -m http.server 4175 --bind 127.0.0.1`.
- 검증: [design-qa.md](design-qa.md).
