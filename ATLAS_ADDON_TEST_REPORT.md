# Atlas Add-on Test Report

**Scope:** All 8 active Atlas OS optional capabilities — `atlas_echo` (incl. Employee Self-Service AI), `employee_onboarding`, `payroll_expense_intel`, `people_intelligence`, `document_intelligence`, `performance_okrs`, `atlas_learn` (LMS), and `integration_hub` — plus Central Add-on Management and Atlas Core regression suite.  
**Migrations covered:** `001` through `049_fix_perf_dashboard_updated_at.sql`.

---

## 1. Exact Automated Test & Quality Gate Counts
- **Secret scan (`npm run check-secrets`):** PASSED (`0 leaked server secrets found in repository code`)
- **Lint (`npm run lint` / `oxlint`):** PASSED (`0 errors`, `183 warnings`, `201 files`)
- **Type-check & Build (`npm run build` / `tsc -b && vite build`):** PASSED (`661ms`)
- **Full Unit Suite (`npx vitest run tests/unit --no-file-parallelism --maxWorkers=1`):** **`25 passed (25)` files, `173 passed (173)` tests**
  - Includes `five_new_addons.test.ts` (`4 passed`), `three_new_addons.test.ts` (`5 passed`), `atlas_echo.test.ts` (`7 passed`), `addons_and_atlas_flow.test.ts` (`2 passed`)
- **Full Real-PostgreSQL DB Suite (`vitest.db.config.ts`, PGlite):** **`9 passed (9)` files, `50 passed (50)` tests**
  - `five_new_addons.test.ts` (`001`–`049`): **`4 passed (4)`**
  - `three_new_addons.test.ts` (`001`–`044`): **`4 passed (4)`**
  - `atlas_echo_addon.test.ts`: **`5 passed (5)`**
  - `addon_registry_and_atlas_flow.test.ts`: **`1 passed (1)`**
  - `phase0_migrations_rls.test.ts`: **`12 passed (12)`**
  - `phase1_multitenancy_rbac_workflow.test.ts`: **`11 passed (11)`**
  - `phase2_employee_attendance_leave.test.ts`: **`5 passed (5)`**
  - `phase3_payroll_docs_expenses.test.ts`: **`3 passed (3)`**
  - `phase4_helpdesk_api_compliance.test.ts`: **`5 passed (5)`**

## 2. Defects Caught & Fixed During Verification
1. `043_addon_security_and_filter_hardening.sql`: Prevented employee self-verification of onboarding docs & forging asset allocations; scoped `it_assets` update to `organisation_id`; fixed People Intel dept/branch filters.
2. `044_fix_payroll_scan_prev_record.sql`: Fixed PL/pgSQL unassigned `RECORD` (`v_prev.id`) in `run_payroll_expense_anomaly_scan()`.
3. `048_integration_hub.sql`: Added XML escaping (`&amp;`, `&lt;`, `&gt;`) in `generate_tally_payroll_export()`.
4. `049_fix_perf_dashboard_updated_at.sql`: Caught live by HTTP `400` (`column g.updated_at does not exist`) — added `pg.updated_at` and `pip.created_at` projections in `get_perf_okrs_dashboard()`; re-verified HTTP `200` + DB test.
5. `src/screens/ExtensionsScreen.tsx`: Caught live by browser verification — `category !== 'integration'` hid `integration_hub` from `/add-ons`. Updated filter to `a.category !== 'integration' || a.id === 'integration_hub'` with unit regression assertion.

## 3. Live API Verification (`http://127.0.0.1:54321`)
- All 4 new add-ons (`document_intelligence`, `performance_okrs`, `atlas_learn`, `integration_hub`) returned HTTP **`403`** on `/functions/v1/addons/<id>` before enabling.
- Org B remained isolated (`false` on all 4, `403` on `/functions/v1/addons/integration_hub`, `400` on `get_doc_intel_dashboard`).
- `register_and_process_doc_intel` → HTTP `200`, `confidence: 90`, `status: 'extracted'`; masked `XXXXXX234F` present, raw `ABCDE1234F` absent.
- `get_perf_okrs_dashboard` → HTTP `200` (after migration `049`).
- `get_lms_dashboard` → HTTP `200`, `performance_okrs_enabled: true`.
- `configure_integration('whatsapp_business')` → HTTP `200`, truthful `status: 'pending_credentials'`, `has_credentials: false`.
- `generate_tally_payroll_export` → HTTP `200`, `Nov 2026`, valid XML `Salaries &amp; Wages`.
- Regular employee blocked (`400`) on `get_integration_hub_dashboard` and `generate_tally_payroll_export`.

## 4. Browser Visual Verification (`http://127.0.0.1:5173`)
- **`0` console errors** across `/add-ons`, `/doc-intel`, `/performance-okrs`, `/lms`, and `/integrations`.
- Confirmed masked PAN `XXXXXX234F` (zero raw `ABCDE1234F`), all 5 Performance tabs, LMS `Skill-gap sync active` badge, and Tally XML preview (`Nov 2026`, `Gross ₹778666.67`, `Net ₹700395`, `Salaries &amp; Wages`).
- Follow-up fix verified in unit/build for `Integration Hub` card visibility on `/add-ons`.
