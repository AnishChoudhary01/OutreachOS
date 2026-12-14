# Dashboard alignment to supplied Figma properties

The manually extracted properties supplied on 15 December 2026 supersede the earlier screenshot estimates for the dashboard. These values were supplied by the user; direct MCP access to the original file remains unavailable.

The sidebar is 260px wide, with 20px/16px/8px/8px padding. Its right stroke is painted inside using a pseudo-element so the 236px content area is preserved. The profile uses a 16px radius, 10px/12px padding and a 56px height. Compose is 236×34px with a 1px #00A63E border. Scheduled and Sent share the FolderNavigation component, with 236×36px dimensions, 16px horizontal padding and a #E5F6EC selected background with 12px corners.

The toolbar fills the remaining 1180px at the 1440px reference viewport. Its 58px height includes 20px top padding, 16px horizontal padding and an inset bottom stroke. Search/filter/refresh are grouped in a 756×38px container with 10px gaps; search is 672×38px with 8px/16px padding. The email list has 16px side insets, leaving 1148px. Each row is 56px high, with 24px side padding, 48px gaps and an inset #F3F4F6 bottom stroke. Recipient widths, typography and badge styles retain the existing implementation because exact values were not supplied.

Dashboard CSS is scoped under .workspace to avoid changing Login, Compose and settings dialogs. Narrow screens retain a stacked sidebar and a shrinking search group; the message list scrolls horizontally when necessary. Existing search, refresh, counts, profile photo/initials, folder selection, settings, administrator Queue monitor and logout remain available. The extra mailbox heading is retained for screen readers; the timezone/refresh label is secondary footer information.

Files changed for this task: apps/frontend/src/components/Layout.tsx, apps/frontend/src/pages/Dashboard.tsx, apps/frontend/src/index.css, and apps/frontend/browser/workspace.spec.ts. No sender-selection, Compose, backend, API, schema or credential changes were made in this task.

The guarded full browser suite measures the Scheduled and Sent desktop DOM and asserts the supplied widths and heights. Measurement JSON and screenshots are generated under ignored artifacts/browser-verification/current/. Screenshots use isolated fixture accounts, not the user's Google session; no delivery worker runs against the test queue.

## Verification results

Frontend TypeScript passed. The supported complete guarded production-browser suite passed all 14 tests, including both sets of exact desktop dimension assertions and laptop/mobile layout checks. An initial run had three failures after a test-file encoding mistake corrupted Unicode labels; the original labels were restored without removing assertions, and the complete rerun passed. Production frontend build and Git whitespace checks passed.

| Element at 1440 × 900 | Measured dimensions |
|---|---|
| Sidebar | 260 × 900 |
| Profile | 236 × 56 |
| Compose | 236 × 34 |
| Folder row | 236 × 36 |
| Main content width | 1180 |
| Outer toolbar | 1180 × 58 |
| Inner toolbar | 756 × 38 |
| Search | 672 × 38 |
| Email list / row | 1148 wide / 56 high |

The measured row padding is 0px 24px with 48px gaps. Search padding is 8px 16px with a 6px gap. Sidebar padding is 20px 16px 8px 8px. The content height grows with real record counts; it is not clipped to the frame height.

![Scheduled dashboard at reference dimensions](assets/dashboard-figma-specifications/scheduled-desktop.png)

![Sent dashboard at reference dimensions](assets/dashboard-figma-specifications/sent-desktop.png)

The companion JSON files in the same asset directory record the computed dimensions. Both screenshots were visually reviewed. Counts and names are isolated fixtures. The original status badges, time formatting and typography are retained pending exact internal specifications. The existing profile chevron is presentation only; no account dropdown workflow was added or removed by this task. Manual visual approval is pending; other pages are outside this task.

## Follow-up row correction

The user rejected the first dashboard capture against the supplied Sent reference. Matching the outer boxes did not match the row composition: subjects were too far right, Sent showed a second timestamp line, and text was undersized. The message cell now groups status and subject inline, with a 162px recipient track and a 48px gap at desktop. Normal scheduled rows use a clock/time pill, Sent uses a neutral gray pill, and actual failed/deferred/uncertain states stay explicit. Sender context and complete timestamps remain in email details. Dashboard text sizes were increased, extra sender preview text was removed, and prominent sidebar/toolbar separators were suppressed to reflect the supplied reference.

These are visually supported corrections; internal measurements and font properties were not retrieved from MCP. The supplied outer dimensions and 56px row height are retained. Product branding, real profile data, actual counts, settings/logout, pagination and delivery outcomes remain necessary differences from the static reference.

![Corrected Sent row composition](assets/dashboard-reference-correction/sent-desktop.png)

![Corrected Scheduled row composition](assets/dashboard-reference-correction/scheduled-desktop.png)


Follow-up verification: frontend TypeScript and Git whitespace checks passed. The first browser run passed 11 tests and failed three request-feedback/search tests; an unchanged-source complete rerun passed all 14, including the dimension and responsive assertions. Final screenshots above were copied from that successful rerun. Production build passed. No source changes were needed in Compose, settings, sender selection or backend for this row correction.
