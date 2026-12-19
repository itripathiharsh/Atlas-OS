# Atlas People Intelligence — Product Requirements Document

**Add-on ID:** `people_intelligence`  
**Route:** `/people-intel`  
**Category:** `workforce_intel` (optional Atlas OS add-on, disabled by default)  
**Registry Table:** `public.plugin_registry` / `public.org_plugins`  
**Migrations:** `042_onboarding_payroll_people_addons.sql`, `043_addon_security_and_filter_hardening.sql`

---

## 1. Product Purpose
People Intelligence delivers **privacy-safe, aggregate workforce analytics** to HR teams and executive leadership — covering headcount distribution, turnover/attrition, absenteeism, leave utilisation, tenure, manager ratios, historical snapshots, clearly labeled 6-month forecasts, and strictly data-grounded insights. It is an analytics add-on, **not an employee surveillance tool**, and never claims to predict individual resignations or exposes individual sensitive leave reasons.

## 2. Core Data Reuse (Zero Duplicates)
- Workforce & lifecycle records: `public.employees`, `public.profiles`
- Attendance aggregates: `public.attendance_logs`
- Approved leave aggregates: `public.leave_requests` (grouped by `leave_type` only — zero names, zero reason text)
- Org structure: `public.departments`, `public.branches`
- Optional Pulse integration check: `public.is_addon_enabled('pulse', v_org)`

New add-on-specific table:
- `public.people_intel_snapshots` (dated organisation-level aggregate KPI snapshots)

## 3. Feature Requirements & Tracker
| ID | Requirement | Status | Implementation Notes |
|---|---|---|---|
| PI-01 | Workforce overview (total, active, new joiners, exits, vol/involuntary exits, manager-to-employee ratio) | VERIFIED | `get_people_intelligence_dashboard()` |
| PI-02 | Attrition analysis (turnover %, voluntary vs involuntary counts, department exits) | VERIFIED | Aggregated server-side |
| PI-03 | Aggregate absenteeism rate & approved leave utilisation without individual sensitive leave reasons | VERIFIED | Only `leave_type`, `days`, `requests` returned |
| PI-04 | Workforce distribution by department, branch, employment type, and tenure bucket (`<6m`, `6–12m`, `1–3y`, `3+y`) | VERIFIED | Filters applied consistently in `043` |
| PI-05 | Filters by department, branch, and date range | VERIFIED | Hardened across all sections in `043_addon_security_and_filter_hardening.sql` |
| PI-06 | Historical KPI snapshots (`people_intel_snapshots`) | VERIFIED | Upsert per `(organisation_id, snapshot_date)` |
| PI-07 | Aggregate 6-month workforce forecast with explicit `is_estimate: true`, assumptions, and sample-size confidence | VERIFIED | Never predicts individuals |
| PI-08 | Strictly data-grounded insights (zero fabricated explanations) | VERIFIED | Derived directly from live row counts & rates |
| PI-09 | Graceful Pulse integration degradation when `pulse` add-on is disabled | VERIFIED | Surfaces `pulse_enabled: false` + notice insight |
| PI-10 | Echo tool integration (`get_people_intelligence`) gated by entitlement & HR/CEO/Admin role | VERIFIED | `local-supabase-server.mjs` + `supabase/functions/atlas-echo/index.ts` |

## 4. Security & Privacy Guarantees
- Strict `AS RESTRICTIVE tenant_isolation` + `is_addon_enabled('people_intelligence')` RLS on `people_intel_snapshots`.
- Strictly restricted to HR, CEO, and Admin roles (`is_hr() OR is_ceo_or_admin()`); regular employees are denied.
- Zero individual employee names, emails, or leave reason text appear inside `get_people_intelligence_dashboard()`.
