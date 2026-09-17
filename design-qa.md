# Design QA — desktop product frame

- Source visual truth: `/var/folders/gb/06b4sybj1jvdqd3d173rprz00000gn/T/TemporaryItems/NSIRD_screencaptureui_oZeKEb/스크린샷 2026-09-17 오전 10.20.27.png`
- Implementation screenshot: `claude/in-progress/2026-09-17_실결제_UI_사용흐름_점검/screenshots/30-settings-desktop-centered-frame.png`
- Preserved login screenshot: `claude/in-progress/2026-09-17_실결제_UI_사용흐름_점검/screenshots/29-login-public-layout-preserved.png`
- Account navigation screenshot: `claude/in-progress/2026-09-17_실결제_UI_사용흐름_점검/screenshots/36-account-billing-navigation.png`
- Combined comparison: `claude/in-progress/2026-09-17_실결제_UI_사용흐름_점검/screenshots/34-centered-frame-reference-comparison.png`
- Viewport and state: BoothBell `/app/settings`, authenticated owner, 1440×900 CSS px, DPR 1. Responsive measurements were also taken at 1920×1080, 1024×768, 768×1024, and 390×844.
- Pixel normalization: source 3024×1660 px and implementation capture 1440×900 px were independently downsampled to 1200 px width for the combined full-view comparison. The reference's left assistant panel and travel content are not design targets; only its centered, bounded app-surface composition is used.

**Full-view comparison evidence**

- The implementation now follows the requested composition: a single 1024px product surface centered on a muted outer canvas, with a 1px vertical boundary on both sides.
- At 1440px the measured frame is x=208–1232; at 1920px it is x=448–1472. Header, navigation, status, and body stay inside the same frame.
- At 1024px and below the frame becomes the full viewport width, removes its side borders, and does not create horizontal overflow.
- At 1440px the login page has no product frame: its header remains 1200px wide at x=120–1320, the login card remains 400px wide at x=520–920, and the page keeps the original open side whitespace.

**Focused region evidence**

- A separate crop was unnecessary because the requested change concerns the full-page frame boundary. The 1440px capture makes both boundaries, outer margins, header alignment, and 820px form body visible at once.

**Required fidelity surfaces**

- Fonts and typography: existing BoothBell type scale, weights, wrapping, and hierarchy are preserved.
- Spacing and layout rhythm: the outer frame changes to 1024px; the established 820px readable form width and internal spacing are preserved.
- Colors and visual tokens: existing `ink-100`, `ink-50`, and `ink-200` tokens provide the outer canvas, product surface, and boundary. No new palette or decorative effect was introduced.
- Image quality and assets: no new image asset was needed; the supplied brand asset and Lucide product icons remain unchanged.
- Copy and content: no user-facing copy changed.

**Findings**

- No actionable P0, P1, or P2 mismatch remains for the requested centered desktop frame.
- P3: the reference has a stronger gray canvas contrast. BoothBell intentionally uses its existing neutral tokens to keep the frame quiet and consistent with the product.

**Comparison history**

- Initial implementation introduced the centered 1024px frame and responsive border rule.
- Browser measurement and the combined comparison found no P0/P1/P2 issue, so no visual correction loop was required.

**Primary interactions and console**

- The public main and login layouts were checked unchanged. Plan selection, billing return, authenticated settings rendering, and responsive reflow were loaded from the production build.
- The authenticated owner flow was checked from `내 계정` to `내 이용권`, back to `계정 정보`, and into `내 이용권` again. Both links remain visible on both pages; `aria-current="page"` follows the active page.
- At 390px the account sub-navigation measured x=16–374 within the viewport, with document scroll width equal to the 390px viewport.
- Browser console warnings/errors: none.

## Withdrawal form follow-up

- Evidence: `claude/in-progress/2026-09-17_실결제_UI_사용흐름_점검/screenshots/37-withdrawal-form-rounded-fields.png`, `38-withdrawal-select-rounded-open.png`, `39-withdrawal-form-mobile.png`.
- The danger form now keeps an 8px label-to-control gap for the scope, password, and confirmation fields. The booth-name field keeps the same control rhythm after its explanatory sentence.
- Text controls and the scope trigger are 48px high with a 16px radius. The opened scope menu uses a 16px outer radius and a 12px, 44px-high option instead of the operating system's square blue native menu.
- The custom select retains the `scope=booth` form value, exposes the trigger as a combobox, opens with Enter, closes with Escape, and keeps the active option focus.
- At 1440px and 390px the document width equals the viewport width. The 390px menu stays within x=37–363 and does not create horizontal overflow.
- The destructive action was not submitted during visual QA.

## Shared select and switch follow-up

- Evidence: `claude/in-progress/2026-09-17_실결제_UI_사용흐름_점검/screenshots/40-settings-page-size-select.png`, `41-device-mode-select.png`, `42-menu-soldout-switch.png`, `43-settings-select-mobile.png`.
- Every remaining native `<select>` was removed. Page-size, admin booth status, and admin subscription status now use the same select primitive as withdrawal scope, device mode, and team role.
- Default select triggers are 48px high with a 16px radius. Menus use a 16px radius and show all options as 44px rows instead of limiting the popup to one trigger-height row.
- The shared on/off switch is now a visible 48×28px pill with a 24px thumb. The menu sold-out control and the disabled SMS-preparation control use the same geometry.
- Page-size selection was checked at desktop width and 390px. The mobile popup stayed inside x=37–267, document width equaled the 390px viewport, Enter/Escape worked, and the hidden form value changed from `20` to `50` and back to `20` without submitting the form.
- Device mode showed both options in the rounded menu. One local fixture menu was toggled sold out and immediately restored; the track changed from neutral to brand green and the 24px thumb moved across the pill. Admin-only menus passed type and production-build validation; no admin mutation was executed.

final result: passed
