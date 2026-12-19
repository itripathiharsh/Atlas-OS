# Atlas Performance & OKRs — Implementation Summary

**Add-on ID:** `performance_okrs` · **Route:** `/performance-okrs` · **Migrations:** `046_performance_okrs.sql`, `049_fix_perf_dashboard_updated_at.sql`

## Reused Core Tables
- `public.performance_goals` (extended with `organisation_id`, `cycle_id`, `parent_goal_id`, `department_id`, `team_id`, `description`, `start_date`, `target_date`, `priority`, `notes`, `goal_level`, `approval_status`)
- `public.performance_reviews` (extended with `cycle_id`, `template_id`, `self_assessment`, `manager_assessment`, `goal_achievement_pct`, `competency_scores`, `final_summary`, `approved_by`, `approved_at`)
- `public.kudos` (reused directly for recognition)

## Capabilities Implemented
- **OKR Cycles & Templates:** `perf_cycles` (`quarterly`, `half_yearly`, `annual`, `custom`), `perf_review_templates`.
- **4 Accurate Key Result Modes (`perf_key_results` trigger):**
  - `percentage` (`0–100` clamp)
  - `numeric` (`(current - start) / (target - start) * 100`)
  - `milestone` (`done / total * 100`)
  - `binary` (`0` or `100`)
  - Automatic rollup to parent `performance_goals.progress` and `status`.
- **True 360° Anonymity:** `perf_feedback_360_assignments` tracks participation separately with zero foreign key to `perf_feedback_360_responses`. When `is_anonymous = TRUE`, `respondent_id` is stored as `NULL` and coarse `submitted_day` prevents timestamp correlation. Direct `SELECT` on `perf_feedback_360_responses` is revoked from `anon`/`authenticated`; reads go strictly through `get_360_aggregated_feedback()`.
- **Competencies & LMS Gap Link:** `perf_competencies`, `perf_competency_assessments`, `get_competency_gaps()` consumed by LMS for explainable recommendations.
- **Restricted PIPs:** `perf_pips` visible strictly to subject employee, assigned manager, HR & Admin.

## Files
- Migration: `supabase/migrations/046_performance_okrs.sql`, `supabase/migrations/049_fix_perf_dashboard_updated_at.sql`
- Service: `src/services/perfOkrsService.ts`
- Screen: `src/screens/PerformanceOkrsScreen.tsx`
