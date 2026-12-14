# Compose alignment to the supplied reference

The Compose surface uses the original captured Figma frame as its visual reference. The approved dashboard has not been changed in this task. Exact Compose properties remain unavailable through MCP, so dimensions here are visually supported approximations rather than extracted tokens.

The form is centered at a maximum width of 1040px, with compact From/To/Subject rows, smaller numeric fields and a 480px minimum-height pale editor at the 1440×900 reference viewport. The From selector displays the sender email; its accessible option labels retain the full sender name and email. Independent sender management remains available behind Sender options without expanding the default form. Workspace settings retains the noncompact sender interface.

Recipient chips replace duplicated raw addresses when the field is not being edited. Edit recipients or focusing To opens the underlying CSV/text input. Invalid input remains editable, and validation, duplicate/invalid counts, filename and recipient limits are retained. An empty recipient count does not reserve an extra visible row.

The clock opens an anchored Send Later panel with the existing local date/time input and tomorrow presets. Edits are staged: Done applies them, Cancel/outside dismissal discards them, and Escape closes the picker before the Compose dialog. The date entry supports Enter to apply. Closing the picker restores focus to its clock button. The schedule submission still uses the existing sender, idempotency key, validation, freeze/retry and API behavior.

The body remains plain text. Rich-text formatting and attachment delivery are unsupported by the existing contract; no fake formatting toolbar or attachment control was added. Schedule emails retains its explicit label to distinguish scheduling from immediate delivery. Sender options, recipient feedback, timezone guidance and Cancel remain useful application additions to the static reference.

Verification captures use isolated test accounts and no SMTP delivery worker. The new browser case captures clean, picker-open and populated-recipient states and checks Cancel/Done, Escape and chip editing without scheduling an email. Existing browser cases cover real isolated scheduling, validation, safe retry, sender creation, Slack settings, search and the approved dashboard dimensions.

Modified implementation files: ComposeModal.tsx, SenderPicker.tsx and index.css. Browser verification is in workspace.spec.ts. Backend logic, API contracts, credentials and original application data are unchanged.

## Final verification

- Frontend TypeScript passed.
- Full guarded production-browser suite: 15 passed (the existing 14 plus the new Compose interaction/capture case).
- Unit suite: 132 passed; 74 integration tests remain skipped by that suite's existing guards.
- Production frontend build passed; Git whitespace checks passed.
- The first browser run passed 14 of 15 cases. The sender case correctly caught the loss of the sender name from compact option labels. Full name/email accessible labels were restored without changing the existing assertion; the complete rerun passed.

Final 1440×900 captures use isolated fixtures and contain no SMTP credentials. They were captured after the final source changes and visually inspected. The initial CSV validation-state screenshot is not used as the default-state comparison anymore.

![Clean Compose](assets/compose-figma-alignment/compose-empty.png)

![Original reference and final Send Later state](assets/compose-figma-alignment/comparison-schedule.jpg)

![Original reference and final recipient chips](assets/compose-figma-alignment/comparison-recipients.jpg)

The original canvas crops were preserved. These comparisons establish closer visual alignment, not pixel-perfect fidelity or verified Figma tokens. Browser-native date/time controls, explicit Schedule emails text, sender options, recipient feedback, timezone guidance and a Cancel action remain intentional application differences. Rich text and attachment support remain outside the current plain-text contract.
