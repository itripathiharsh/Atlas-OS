# Atlas OS Add-ons — Security & Privacy Verification Report

**Migrations covered:** `042` through `049` (`001`–`049` clean-DB verified via real PostgreSQL / PGlite).

## Enforcement Controls
1. **Strict Multi-Tenant Isolation:** Every new table applies `AS RESTRICTIVE` policy `tenant_isolation` checking `organisation_id = public.current_org_id()`. Verified Org B sees `false` / `403` / `400` across every new add-on.
2. **Server-Side Entitlement Gating:** Every RLS policy, RPC, `/functions/v1/addons/<id>`, and Echo tool checks `public.is_addon_enabled()`. Disabled add-ons return HTTP `403` / SQL exception while preserving all existing records.
3. **Sensitive Document Protection (`043`, `045`):**
   - Employees cannot self-verify `onboarding_documents` or `doc_intel_jobs`.
   - PAN/Aadhaar/Passport/DL values are masked (`XXXXXX234F`) in dashboard responses and never logged to `audit_logs`.
   - Executable/unsupported MIME types (`application/x-msdownload`) are rejected server-side.
   - `it_assets` updates inside `allocate_onboarding_asset()` are scoped strictly to `organisation_id = v_org`.
4. **True 360° Anonymity & PIP Confidentiality (`046`):**
   - Anonymous 360 responses store `respondent_id = NULL` and coarse `submitted_day` date; participation tracking lives in a separate table with zero FK to response rows.
   - Direct `SELECT` on `perf_feedback_360_responses` is revoked from `anon`/`authenticated`.
   - `perf_pips` is strictly restricted to subject employee, assigned manager, HR, and Admin.
5. **Assessment Integrity (`047`):**
   - `lms_questions` (answer keys) is restricted strictly to HR/Admin; learners call `get_lms_quiz_questions()` which strips `correct_option`.
   - Grading runs server-side inside `submit_lms_assessment()` with enforced `max_attempts`.
6. **Integration Secret Vault (`048`):**
   - `integration_secrets` has `REVOKE ALL FROM anon, authenticated`.
   - Unconfigured external providers report `pending_credentials` truthfully rather than faking `connected`.
   - Tally XML export escapes `&`, `<`, `>` to prevent XML injection.
7. **Privacy-Safe Analytics (`042`, `043`):**
   - `get_people_intelligence_dashboard()` aggregates attendance and leave utilisation only — zero individual sensitive leave reasons or employee names leak.
8. **Immutable Financial Layer (`042`, `044`):**
   - Direct writes to `intel_anomalies` and `intel_anomaly_reviews` are revoked; Core `payroll_runs` remain completely untouched by scans.
9. **Secret Hygiene:** `npm run check-secrets` passed with `0` leaked server secrets.
