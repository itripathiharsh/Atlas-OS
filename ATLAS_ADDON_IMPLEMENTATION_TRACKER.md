# Atlas OS — Five Add-ons Implementation Tracker (`ATLAS_ADDON_IMPLEMENTATION_TRACKER.md`)

**Date:** 2026-12-20 · **Migrations:** `042`–`052`  
**Statuses:** `Implemented`, `Partially implemented`, `Missing`, `Tested`, `Verified`, `Pending external credentials`, `Pending live staging verification`

| Add-on / Capability | Status | Evidence / Notes |
| :--- | :---: | :--- |
| **Document Intelligence** (`document_intelligence`, `/doc-intel`) | | |
| Core pipeline, masking, duplicate hash check, HR review | **Verified** | `045`, `tests/db/five_new_addons.test.ts` |
| Configurable categories (`doc_intel_categories`) | **Verified** | `052`, 9 defaults visible in live browser |
| Reprocess failed/updated job (`reprocess_doc_intel_job`) | **Verified** | Tested in `cross_addon_ecosystem.test.ts` |
| Expiry reminder scanner + Core workflow + Hub fanout | **Verified** | Anti-duplicate 7d guard tested in DB test & live API |
| External cloud OCR / govt PAN/Aadhaar API verification | **Pending external credentials** | Uses internal pattern OCR (`atlas_pattern_v1`); explicitly never claims govt authenticity |
| **LMS** (`atlas_learn`, `/lms`) | | |
| Courses, lessons, paths, server-graded quizzes, internal certs | **Verified** | `047`, `tests/db/five_new_addons.test.ts` |
| Skill-gap course assignment (`assign_lms_course_for_gap`) | **Verified** | Tested in `cross_addon_ecosystem.test.ts` |
| Certificate → Core `hr_documents` + Doc Intel sync | **Verified** | Tested in `cross_addon_ecosystem.test.ts` |
| Training Analytics RPC & tab | **Verified** | Tested in DB test, live API (`200`), and live browser |
| **Performance & OKRs** (`performance_okrs`, `/performance-okrs`) | | |
| Cycles, goals, 4 KR types (`percentage`/`numeric`/`milestone`/`binary`) | **Verified** | `046`+`049`, `tests/db/five_new_addons.test.ts` |
| Anonymous 360° feedback (identity table revoked) | **Verified** | `perf_feedback_360_responses` zero client access |
| Continuous feedback (`perf_continuous_feedback`) with visibility RLS | **Verified** | Private note hidden from peer in DB test; UI verified |
| Competency gaps → LMS dev progress (`get_employee_dev_progress`) | **Verified** | Never alters ratings; graceful degradation if LMS off |
| Restricted PIPs (`perf_pips`) | **Verified** | Subject/manager/HR/admin only |
| **People Intelligence** (`people_intelligence`, `/people-intel`) | | |
| Headcount, attrition, absenteeism, tenure, branch, leave agg. | **Verified** | `042`–`043`, `tests/db/three_new_addons.test.ts` |
| Workforce Planning (`people_workforce_plans`) | **Verified** | Table + RLS + UI form verified |
| Ecosystem v2 (OKR + LMS + Doc Compliance + Cost + structured insights) | **Verified** | DB test, live API (`200`), and live browser |
| Optional Pulse engagement feed | **Verified** | Reads `is_addon_enabled('pulse')`; degrades cleanly |
| **Integration Hub** (`integration_hub`, `/integrations`) | | |
| 6-provider catalog, `org_integrations`, `integration_secrets` vault | **Verified** | `048`, zero client access to secrets |
| Real Tally Payroll XML & Tally Expense XML exports | **Verified** | Both tested (`xml_ok=true`, XML-escaped entities) |
| Cross-add-on event fanout (`_fanout_integration_event`) | **Verified** | `document.expiring`, `course.assigned`, `course.completed` |
| Field mappings UI + job retry + dead-letter queue | **Verified** | UI & DB verified |
| Live Meta WhatsApp Business Cloud API delivery | **Pending external credentials** | Truthfully remains `pending_credentials` |
| Live Google Workspace / Microsoft 365 / Slack OAuth delivery | **Pending external credentials** | Truthfully remains `pending_credentials` |
| **Cross-Cutting** | | |
| Atlas Echo tools (3 new cross-add-on tools, local + Edge parity) | **Implemented / Tested** | Parity verified in unit test; Edge deploy `Pending live staging verification` |
| Atlas Flow integration | **Partially implemented** | **Atlas Flow removed in `041` per instruction**; expiry/review automations reuse Core `workflow_instances` |
| Hosted Supabase `pg_cron` scheduling & Edge deploy | **Pending live staging verification** | Not deployed to production |
