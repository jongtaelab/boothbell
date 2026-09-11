# Design QA — BoothBell public home

## Source and implementation

- Source: `/Users/jongtae/Desktop/boothbell/claude/in-progress/2026-09-11_공개화면_디자인_리뉴얼/preview/home.html`
- Implementation: `/Users/jongtae/Desktop/boothbell/app/page.tsx`, `/Users/jongtae/Desktop/boothbell/components/marketing/home-page.tsx`, `/Users/jongtae/Desktop/boothbell/app/home.css`
- Implementation screenshot: Codex in-app browser capture of `http://127.0.0.1:3000/` (desktop and responsive captures kept as turn evidence; no binary screenshot committed)
- Compared viewports: default desktop CSS viewport 1280×720, responsive 375×812, tablet 768×1024

## Comparison

| Area | Source intent | Implementation result | Result |
|------|---------------|-----------------------|--------|
| Overall silhouette | Spacious editorial SaaS page with two dark chapters | Same long-form light rhythm, dark M1 and M9 | Pass |
| Hero | Centered product statement, two CTAs, product proof overlapped by festival foreground | Same hierarchy; home-specific real-structure order panel and temporary festival silhouette | Pass |
| Type hierarchy | Large Korean display type, compact supporting copy | Display size, line length and muted text remain distinct across desktop/mobile | Pass |
| Product journey | Desktop sticky 01–04 scene, mobile linear fallback | Scroll-driven desktop scenes; 833px and below uses sequential scenes | Pass |
| Money boundary | Customer funds bypass BoothBell | Direct-to-booth diagram, fee/confirmation/settlement facts and FAQ repeat the boundary | Pass |
| Feature proof | Five changing product views | Five accessible tabs, 7-second auto progression, hover/focus pause | Pass |
| Setup | Three stacking preparation cards | Three sticky desktop cards; static mobile stack | Pass |
| Expertise/reviews | Four production grounds, one large and three supporting testimonials | All four grounds and four role-based testimonials present | Pass |
| Pricing | Four tentative paid plans plus common inclusions | Same four prices and tentative notice, common features and money boundary | Pass |
| FAQ/final CTA | 14 objections, then a dark closing scene | 14 native disclosure items and display-board closing panel | Pass |

## Responsive and behavior checks

- Document width equals viewport at 375px and 768px; no page-level horizontal overflow.
- The feature tab strip intentionally scrolls inside its own container on narrow screens.
- Desktop navigation becomes a menu button below 834px; the mobile menu opens and exposes all links.
- One `h1`, no duplicate IDs, no unnamed buttons.
- Feature tab selection and panel content stay synchronized.
- First FAQ starts open and remains user-toggleable.
- `prefers-reduced-motion` removes reveal transitions, parallax and scene fades.

## Remaining visual gap

The festival silhouette is intentionally temporary. Replace it with a rights-cleared, real-looking campus festival booth/tent/lighting image and re-run the same desktop/mobile comparison plus LCP checks. This is documented in the work completion report and is not treated as a blocker for the approved structural implementation.

## Final result

**Passed for the approved first implementation.** No blocking layout, interaction or console issue remains. The temporary festival background and later real product/media synchronization are explicit follow-up work.
