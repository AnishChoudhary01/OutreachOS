# Figma design alignment: visual audit and correction plan

Audit date: 14 December 2026 (IST). Status: audit only; no frontend implementation changes approved or made.

The current interface follows the reference's white-and-green direction, but its composition differs materially. The largest gaps are the login card proportions, mailbox branding and column alignment, Compose form placement and scheduling UI, and the email detail surface. This report separates visible differences from unavailable design specifications and from features that cannot be added within the current API contracts.

## Design access and evidence

The [original Figma file](https://www.figma.com/design/kOTwGlESjijCYnMgtHfvfU/Outbox-Labs-Assignment?node-id=59-4050) was retried in **normal Design view**, without the supplied `m=dev` parameter. Browser navigation initially exceeded its approximately 30-second timeout, but a subsequent inspection successfully loaded the actual assignment canvas, layer list, and all seven reference frames. The earlier timeout is therefore not evidence that the file is inaccessible or permission-denied. The precise underlying cause of that initial loading delay was not exposed.

The generic web retrieval tool could not access the page. The interactive browser could. These are different outcomes.

The public canvas permits viewing, selecting and panning frames. It displayed a **1440 × 900** selection label for Login Screen, node `59:6322`. The other six visible frames have matching displayed bounds at the same zoom; their exact layer dimensions were not independently exposed as properties. Their appearance matches the seven screenshots previously supplied by the user. The canvas includes a note asking viewers not to request edit access; no edit request was made.

The anonymous UI says “Sign up to comment, edit, inspect and more.” Opening Present brought up a Figma sign-up dialog, which was closed. An inspect/properties panel with authoritative component dimensions, text styles, color values and exportable assets was not available in this session. Font names, exact design colors, spacing tokens, shadows, radii and asset originals remain unverified. Visual estimates below are **not extracted Figma properties**.

A Figma integration was discovered, but it was not installed/connected at the time of inspection. A connection option was offered. No Figma connector tools or node-property responses were available, and no connection is claimed. To resolve the remaining specification gap, connect that integration with access to this file, or provide read-only authenticated inspection/frame exports and selected-layer measurements. Do not share passwords, access tokens or session cookies, and do not request edit permission merely for this audit.

### Capture provenance

| Evidence | Origin and dimensions | What it establishes |
|---|---|---|
| `figma-*.jpg` | Newly captured from the live original canvas at 50% zoom, using a 1440 × 900 browser viewport. Each 718 × 448 crop excludes the outer frame outline by roughly one display pixel per edge. | Actual original composition; not native-resolution asset exports or exact token measurements. |
| `current-login.jpg` | Newly captured from the running application at `http://localhost:5173/login`, 1440 × 900. DOM viewport dimensions were checked. | Current live login rendering and measured CSS dimensions. |
| `existing-*.png` | Copies of existing isolated production-browser screenshots from `artifacts/browser-verification/current/`, captured earlier on the same date, around 20:05 IST. Desktop images are 1440 × 900; Compose laptop is 1280 × 800. | Earlier rendered authenticated UI with fictional test fixtures, cross-checked against current components and CSS. **Not fresh screenshots of the user's live Google session.** |
| `comparison-*.jpg` | Documentation contact sheets made from the above images, scaled to equal display widths and clearly labeled. | Side-by-side structural comparison, not a pixel-difference score. |

The browser used for this audit had no OutreachOS session and correctly displayed Login. No cookie was copied, session fabricated, authentication bypass introduced, or real scheduling request made to obtain screenshots. Fresh authenticated captures remain an explicit limitation. The existing Compose desktop image includes a deliberately exercised invalid-file error; the detail image includes a loading spinner. Those transient test states are not claimed to be normal resting states or visual regressions. Fixture recipient counts, timestamps and names are not compared as defects.

All documentation images below contain public reference content, login UI, or fictional isolated fixtures; stored SMTP credentials, OAuth secrets and private session artifacts are not included. Private raw audit material remains under ignored `artifacts/figma-design-alignment/`. The frontend source fingerprint and image dimensions are recorded there for local verification.

## Side-by-side comparisons

The left side is the newly inspected original Figma canvas. The right side is the live login or the explicitly labeled existing isolated browser capture. Compare positioning and hierarchy, allowing for the different fixture content and the Figma crops' lower resolution.

### Login

![Original login versus current live login](assets/figma-design-alignment/comparison-login.jpg)

The original has a broad, approximately square card containing Login, Google sign-in, a divider, two fields and a green Login button. The current card is much narrower and adds a brand line, a tagline and a two-line preview explanation. Its Google button and fields are narrower, while the title is smaller. The email/password inputs are already present as disabled previews, as requested previously; this audit does not propose enabling password authentication.

### Scheduled mailbox

![Original scheduled mailbox versus existing isolated application capture](assets/figma-design-alignment/comparison-scheduled.jpg)

The original sidebar occupies more horizontal space, while the first mailbox rows begin closer to the search control vertically. Each original scheduled row places its orange clock/time pill next to the subject preview. The application instead has a separate heading/timezone line, sender sublines, a standalone status badge and a second-line timestamp. Its recipient column pushes subject previews farther right. The design uses a compact monochrome logo, a profile chevron and a text-only Compose button; the implementation uses the OutreachOS wordmark, no profile chevron and a plus icon. Real sender information and deferral status are useful application additions and must remain accessible.

### Sent mailbox

![Original sent mailbox versus existing isolated application capture](assets/figma-design-alignment/comparison-sent.jpg)

The original uses a neutral gray Sent pill, inline with the subject, and an outlined star at the far right. The implementation uses a pale green Sent badge, a timestamp beneath it and a chevron detail action. Failed and uncertain fixture rows are intentional representations of real delivery outcomes, not design defects. Their distinct text and styling must survive any compaction.

### Compose and scheduling

![Original compose with send-later popover versus existing isolated validation-state capture](assets/figma-design-alignment/comparison-compose.jpg)

Both surfaces are full viewport, but the original aligns the form farther left and nearer the header, uses a compact From selector, tighter To/Subject rows, small numeric inputs and a much taller pale editor. Its clock opens a top-right floating Send Later panel. The application uses a wider Sender selector and account-management row, a multiline recipient textarea plus separate chips/summary, larger numeric fields, a plain textarea, and a bordered date/time section below the editor. Its header action says Schedule emails and includes a formatted date summary rather than the reference's compact icon/Send Later group.

The original also shows a formatting toolbar, paperclip and attachment preview. The application has no supported rich-text or attachment API contract. These are capability gaps, not CSS fixes; do not introduce nonfunctional toolbar actions or change backend contracts during visual alignment.

### Email detail

![Original full-page email detail versus existing isolated dialog capture](assets/figma-design-alignment/comparison-email-detail.jpg)

The original opens a white full-page message surface with subject/back header, sender avatar/name/email, a right-aligned date, a formatted message and attachment cards. The application opens a centered 620px dialog over a dimmed mailbox and begins with a metadata definition list. Its existing plain-text body, original/effective/sent times, status and error information are meaningful and must remain available. A full-page visual presentation can reuse the existing owned-email retrieval; rendering arbitrary HTML, introducing attachment delivery, or adding archive/delete behavior would exceed this task's constraints.

### Additional original and application states

| Original reference | Application evidence / limitation |
|---|---|
| ![Original compose attachment state](assets/figma-design-alignment/figma-compose-attachment.jpg) | [Existing Compose at 1280 × 800](assets/figma-design-alignment/existing-compose-laptop.png). Different viewport; not a same-size overlay. No attachment feature exists. |
| ![Original compact recipient chips](assets/figma-design-alignment/figma-compose-recipients.jpg) | [Existing recipient upload/validation state](assets/figma-design-alignment/existing-compose-desktop.png). Current chips appear below the raw text and count summary, rather than replacing inline recipient display. |
| No sender-management frame is present in the seven references. | ![Existing sender settings with blank credential inputs](assets/figma-design-alignment/existing-sender-settings.png) |
| No Slack-settings frame is present in the seven references. | ![Existing Slack settings using fictional workspace data](assets/figma-design-alignment/existing-slack-settings.png) |

## Measurements and specification confidence

Current values below come from source CSS, or the live login DOM where stated. Original values are visual estimates from the canvas at known zoom. They are planning guides until authenticated properties or native exports are available.

| Element | Original visual evidence | Current implementation | Confidence / consequence |
|---|---|---|---|
| Login frame | Selection explicitly labeled 1440 × 900. | Live viewport verified 1440 × 900. | Confirmed common viewport. |
| Login card | Approximately 490–500px wide and tall at native scale, centered. | DOM: 355px wide × 501.4px high; x542.5, y199.3 at 1440 × 900; 7px radius; 32px/40px/35px padding. | Original estimate; current measured. Card width/composition is the main difference, not a claim that its height is dramatically different. |
| Login Google/field/button width | Approximately 380px at native scale. | Google and inputs about 273.4px wide. Google 40px high; inputs 42px; Login button 38px. | Original estimate; current DOM measured. |
| Login heading | Visibly larger than current, approximately 38–40px at native scale. | 27px, weight 600, 40.5px line height. | Design font/weight not verified. |
| Sidebar and main start | Sidebar appears about 250–260px wide; search begins around x276 at native scale. | Sidebar 208px at 1440; main content begins x231 (208 + 23px padding). | Original estimate; current CSS. Use authenticated bounds before choosing final widths. |
| Search | Pale pill, followed by filter and refresh glyphs; approximately 670px wide in the reference. | 700px maximum width, about 34px height from CSS; refresh only. | Original width estimate. Filtering behavior is not specified by the screenshot. |
| Table columns | Compact recipient area; time/status and subject remain inline. | Recipient 24%; time 170px; final action 38px; fixed table layout. Recipient includes sender and time wraps under status. | Current CSS/source confirmed. Shortening height alone will not fix the column model. |
| Compose form | From label and editor begin around x200; editor extends substantially lower than the current 310px minimum. | 970px maximum outer form, with 35px side padding, centered; numeric inputs 92px; editor minimum 310px. | Original estimates only. Preserve responsive overflow and long-address handling. |
| Detail surface | Full-page white message presentation. | 620px dialog, 12px radius, `0 16px 80px #1720331a` shadow and `#17203338` backdrop. | Structural difference confirmed visually and in source. |

### Typography, colors, borders and icons

The implementation declares `Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`; the live login computed style confirms that **family stack**, not the actual selected font file. No local font asset or `@font-face` declaration was found in the reviewed frontend. The Figma font family cannot be inferred safely from its raster appearance. Confirm the original font, available weights, licensing and loading strategy before adjusting typography globally.

Current tokens include body `#172033`, muted `#64748b`, pale green `#e4f5eb`, field/search background `#f4f7f5`, and common border `#e5e9e7`. Buttons vary between `#008b34`, `#008531` and `#00a43e`; the original visually uses bright green actions, pale green selection, pale gray fields, orange scheduled pills and gray Sent pills. These original color descriptions are verified visually; **their exact hex values are not**. Some current darker text and focus colors support readability and must not be weakened simply to match faint raster text.

`Icon.tsx` uses 24-unit outlined SVGs at 1.4 stroke width, commonly rendered at 14–18px. The original has smaller, lighter-looking search/filter/refresh, clock, paperclip and star glyphs. Exact icon assets and stroke weights remain unavailable. Rounded fields, pills and fine separators broadly match the direction, but the original scheduler has a localized floating-panel shadow; the current inline scheduler does not. The current generic dialog shadow/backdrop creates a hierarchy absent from the original full-page detail view.

## Prioritized correction plan

P1 = largest visible mismatch; P2 = detailed refinement; P3 = missing capability or blocked specification requiring a separate decision. Every item below is a proposal, not an implemented change.

| ID / priority | Original appearance → current difference | Required correction after approval | Affected components | Potential functional impact / preservation requirement |
|---|---|---|---|---|
| V01 / P1 | Broad square login card → narrow card with extra brand/tagline. | Match verified card/content bounds and heading hierarchy; remove or relocate extra promotional copy from the main stack. Keep a compact, truthful note that email/password is a preview. | `pages/Login.tsx`, `index.css` | Google link, session/error/retry states and disabled preview semantics must remain intact. Exact copy parity is limited by honest authentication messaging. |
| V02 / P1 | Compact monochrome brand and broader sidebar → text OutreachOS mark and narrower sidebar. | Obtain the original logo asset and confirm whether assignment branding should replace product branding; align sidebar/main offset, profile, Compose and folder geometry. | `components/Layout.tsx`, `index.css` | Keep real profile data, logout, settings and admin-only Queue monitor. Do not hardcode reference names/counts or invent a logo. |
| V03 / P1 | Rows begin directly below toolbar → extra heading/timezone strip and greater vertical separation. | Reposition useful folder/timezone/refresh metadata into unobtrusive secondary UI; align toolbar and first-row baseline. | `pages/Dashboard.tsx`, `index.css` | Preserve polling, status grouping, search errors and timezone visibility. |
| V04 / P1 | Time pill adjacent to subject → separate badge and second-line timestamp; wide recipient column. | Rebalance recipient/time/preview widths and use a compact inline clock/time presentation for normal scheduled rows. Keep long-address ellipsis and detail access. | `components/EmailTable.tsx`, `components/ui.tsx`, `index.css` | Retain requested versus effective execution time, real deferral/retry/processing states, sender context, sent timestamps and accessible table headers. |
| V05 / P1 | Compact From/To/Subject and small numeric fields → extra account row, tall recipient area and larger fields. | Align form origin, label columns, row gaps and input sizes to confirmed bounds. Offer sender account utilities without expanding the default compose layout. | `components/ComposeModal.tsx`, `components/SenderPicker.tsx`, `index.css` | Preserve sender selection, milliseconds unit, limits, validations, disabled/in-flight states and the saved idempotent request. No default value changes for visual parity. |
| V06 / P1 | Floating top-right Send Later panel → large inline date section below editor. | Present the existing datetime input and presets in an anchored popover with explicit Apply/Cancel behavior and compact header summary. Match the verified panel size/shadow when available. | `components/ComposeModal.tsx`, `components/Dialog.tsx`, `index.css` | Keep local-to-UTC conversion, future-date validation, focus/keyboard support and clear scheduled-send semantics. Dismissing the picker must not schedule an email. |
| V07 / P1 | Full-page email detail → dimmed centered dialog and metadata-first content. | Add a full-page visual variant reusing current email retrieval; align header, sender identity and body, and retain delivery metadata in an accessible secondary section. | `pages/Dashboard.tsx`, `components/Dialog.tsx`, `index.css` | Preserve ownership checks, loading/errors, actual timestamps, uncertainty warning, Escape/back behavior and safe plain-text rendering. No schema/API changes. |
| V08 / P2 | Compact chips inline in To → raw recipient text, summary and chips on separate rows. | Introduce a compact inline display/edit arrangement with the same parser, Upload List location and +N overflow treatment. Keep validation summaries available without permanent empty vertical space. | `components/ComposeModal.tsx`, `utils/recipients.ts` (behavior unchanged), `index.css` | Preserve CSV/text handling, normalization, deduplication, invalid/malformed reporting, file-size limit and recipient count. This is a UI change; parser refactoring is unnecessary. |
| V09 / P2 | Gray Sent pill and uniform light glyphs → green Sent pill, mixed action sizing. | Match normal Sent styling and harmonize icon size, stroke, button height, separators and radii using inspected tokens. | `components/ui.tsx`, `components/Icon.tsx`, `index.css` | Failed/uncertain statuses remain distinct. Do not replace the working detail chevron with a clickable star that has no supported action. |
| V10 / P2 | Consistent reference text hierarchy → unverified font stack and multiple current color overrides. | Confirm font/assets/tokens, load approved font weights, then define shared typography, colors, spacing and radii; remove conflicting visual overrides only as needed. | `index.css`, font assets if supplied | Check contrast, focus rings, disabled controls and reduced-motion behavior. No broad architecture rewrite. |
| V11 / P2 | No reference settings screens → existing independently styled sender and Slack forms. | Reuse the approved field, button, section-heading, border and spacing styles while retaining current content and workflow. | `components/SenderPicker.tsx`, `components/SlackSettings.tsx`, `index.css` | Preserve masked/blank credential fields, independent SMTP mode, owner-scoped actions, Slack channel validation, disconnect/reconnect and error states. Do not exercise save/connect actions during visual review. |
| V12 / P3 | Filter glyph → no filter control. | Obtain intended filter interaction. If existing folder/search filters cover it, present those through the existing contract after explicit design approval. | `pages/Dashboard.tsx`, `components/Icon.tsx` | A screenshot does not specify filter semantics; do not invent a new backend filter or add an apparently working inert button. |
| V13 / P3 | Formatting toolbar, paperclip, attachment cards, stars, archive and trash → unsupported features omitted. | Record as capability limitations. Obtain assets and a separately approved scope if functional parity is required. | Compose/detail/icon presentation only after scope decision | Functional rich text, attachments, favorites, archive and deletion exceed this audit and may require API/storage/security changes prohibited here. Do not add misleading controls. |

## Implementation order and acceptance criteria

After explicit approval, first resolve the font/logo/token questions and obtain a fresh authenticated baseline. Then address login and mailbox geometry (V01–V04), followed by Compose and detail composition (V05–V08), and finally shared styles/settings (V09–V11). V12–V13 remain separate decisions. Do not start from a new dashboard or component architecture.

For the approved visual work, capture clean resting states at **1440 × 900** using consistent, fictional two-row content, plus separate populated-chip, picker-open, loading/error and long-address states. Native Figma exports at the exact frame size would allow meaningful overlays and region measurements; the half-scale crops here do not justify a pixel-perfect score. Compare card/form bounds, toolbar and row baselines, column starts, font rendering, badge dimensions, radii and panel shadows. Document every intentional deviation.

Also check the existing 1280 × 800 and 390 × 844 layouts for regression. No mobile design was verified, so mobile checks establish usability rather than claimed Figma fidelity. Exercise focus containment, Escape/back, keyboard selection, accessible labels, CSV errors, retry preservation, search and automatic refresh through the established isolated test workflow. Preserve all backend contracts and original data. Real provider OAuth, notifications and SMTP do not need to be repeated to approve a CSS/layout comparison.

## Validation and scope record

- Inspected the original live canvas, seven original frames, current live login, existing isolated screenshots and the current frontend components/CSS.
- Captured the live login at the confirmed 1440 × 900 viewport and measured its card, heading and controls. Reset the temporary browser viewport override afterward.
- Prepared five labeled side-by-side sheets and retained the seven separate original crops. Contact-sheet scaling does not alter the original source captures.
- Cross-checked the documented differences against `Login.tsx`, `Layout.tsx`, `Dashboard.tsx`, `EmailTable.tsx`, `ComposeModal.tsx`, `Dialog.tsx`, `Icon.tsx`, `SenderPicker.tsx`, `SlackSettings.tsx` and `index.css`.
- Documentation link/import-reference validation passed after adding the report and images. Frontend source fingerprints remained unchanged during documentation preparation.
- No application build or unit/integration/browser suite was run for this documentation-only audit. Earlier browser images are evidence inputs, not new test results. No new scheduling or provider-verification success is claimed.
- No backend, frontend, schema, API contract, environment credential or process configuration was edited. No data reset, email scheduling, Slack mutation, commit or push was performed. Existing application processes were left running; any normal background delivery was outside this read-only visual inspection.

Files added: this report and 20 documentation images in `docs/assets/figma-design-alignment/` (seven Figma crops, one live login capture, seven existing isolated captures, five comparison sheets; approximately 0.98 MB total). Private raw captures and an evidence/source-fingerprint manifest were written only to ignored `artifacts/figma-design-alignment/`. Existing documentation and screenshot history were preserved.

The visual audit and proposed correction plan are ready for review. Exact token/asset parity and fresh authenticated screenshots remain limited as described above. **Frontend implementation is awaiting the user's approval.**


## Confirmed primary green

The user supplied the exact Figma primary green: `#00A63E`. The frontend now defines `--color-primary: #00A63E` and uses it for primary buttons, outline controls, links, upload actions, focus borders and spinner accents. Both Tailwind configurations use this same token for the existing `aqua` utility name. Pale backgrounds, semantic status colors, Google brand colors and the darker hover state remain separate. This supersedes the earlier uncertainty about the primary green only; other Figma tokens remain approximations.
