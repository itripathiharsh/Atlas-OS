# Atlas OS Add-ons — Master Implementation Tracker

**Branch:** `feat/atlas-core-implementation` · **Migrations:** `001`–`049`

| Capability | Add-on ID | Route | Implementation | Tests | Live API / Browser | External Creds / Staging Notes |
|---|---|---|---|---|---|---|
| Employee Self-Service AI | `atlas_echo` | Echo Popup | Implemented (inside Echo — no duplicate assistant) | Unit + DB (`atlas_echo_addon`) pass | Verified | Uses server-side `GROQ_API_KEY` |
| Employee Onboarding | `employee_onboarding` | `/onboarding` | Implemented (`042`, `043`) | Unit + DB (`three_new_addons`) pass | Verified | Atlas Flow intentionally removed (`041`); uses Core stages |
| Payroll & Expense Intel | `payroll_expense_intel` | `/payroll-intel` | Implemented (`042`, `044`) | Unit + DB (`three_new_addons`) pass | Verified | Read-only; never alters Core payroll |
| People Intelligence | `people_intelligence` | `/people-intel` | Implemented (`042`, `043`) | Unit + DB (`three_new_addons`) pass | Verified | Degrades cleanly when `pulse` is disabled |
| Document Intelligence | `document_intelligence` | `/doc-intel` | Implemented (`045`) | Unit + DB (`five_new_addons`) pass | Verified | Pattern OCR live; external vision OCR optional |
| Performance & OKRs | `performance_okrs` | `/performance-okrs` | Implemented (`046`, `049`) | Unit + DB (`five_new_addons`) pass | Verified | True anonymous 360 & restricted PIPs |
| Learning Management (LMS) | `atlas_learn` | `/lms` | Implemented (`047`) | Unit + DB (`five_new_addons`) pass | Verified | Upgraded existing `atlas_learn` entry |
| Integration Hub | `integration_hub` | `/integrations` | Implemented (`048`) | Unit + DB (`five_new_addons`) pass | Verified | Tally XML live; WhatsApp/Google/M365/Slack pending live provider creds |
