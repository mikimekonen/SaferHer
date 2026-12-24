## Summary
Describe the change, which phase/module it addresses, and why this approach was chosen.

## SafeHer Security & Privacy Checklist
- [ ] All inputs validated server-side with strict DTO/schema rules.
- [ ] User-owned queries enforce `userId` ownership filtering (no IDOR).
- [ ] Admin endpoints enforce fine-grained `@RequirePermissions(...)` and write `AuditLog` entries.
- [ ] No secrets, tokens, coordinates, phone numbers, or emails logged or returned in error payloads.
- [ ] No new `NEXT_PUBLIC_*` secret variables introduced.

## Multilingual & UX Checklist
- [ ] User-facing text added to `packages/i18n/locales/{en,am,om}.json`.
- [ ] Safety/SOS copy flagged in `packages/i18n/locales/manifest.json` for native speaker review.
- [ ] UI verified on mobile and desktop viewports; no non-functional placeholder buttons.

## Testing Verification
- [ ] Unit tests added/updated and passing (`npm test`).
- [ ] Integration / E2E tests added for both success and failure cases.
