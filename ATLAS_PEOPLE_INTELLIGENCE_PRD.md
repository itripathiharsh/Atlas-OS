# Atlas OS — People Intelligence PRD (`ATLAS_PEOPLE_INTELLIGENCE_PRD.md`)

**Add-on ID:** `people_intelligence` · **Route:** `/people-intel` · **Migrations:** `042`, `043`, `052`  
**Role Scope:** `hr`, `ceo`, `admin`, `super_admin` (non-surveillance aggregate analytics only)

## 1. Product Purpose
Workforce analytics and decision-support layer over Atlas Core HR, Attendance, Leave, and optional aggregated signals from `performance_okrs`, `atlas_learn`, `document_intelligence`, `payroll_expense_intel`, and `pulse`.

## 2. Implemented Capabilities (v2)
- **Workforce Overview:** Total workforce, active employees, new joiners, exits (voluntary/involuntary), attrition rate, absenteeism rate, manager-to-employee ratio, department/branch distribution, tenure distribution, leave utilisation, filters by department, branch, and date range.
- **Workforce Planning (`people_workforce_plans`):** Planned headcount, open vacancies, quarter targets, and written assumptions per org/department.
- **OKR, LMS & Compliance Signals (`get_people_intelligence_ecosystem_v2`):**
  - Performance & OKRs: total goals, avg progress %, review completion %, competency gap count, department OKR progress bar chart (**zero individual confidential reviews exposed**).
  - LMS: completion rate %, mandatory pending count, learning hours completed, expiring certs (30d), department completion breakdown.
  - Document Intelligence: pending verification, expiring (30d), and expired counts (zero raw IDs/document text).
  - Payroll & Expense Intel: latest payroll gross, headcount, and aggregate cost/employee.
- **Structured Insights:** Every insight separates `observation`, `period`, `metric`, `baseline`, `affected`, and non-causal `interpretation`.
- **Snapshots:** Persist daily aggregate snapshots in `people_intel_snapshots`.

## 3. Privacy & Ethical Guardrails
- No individual resignation/flight-risk prediction.
- No employee surveillance or automated hiring/firing/promotion scoring.
- Graceful degradation when peer add-ons (`pulse`, `performance_okrs`, `atlas_learn`, `document_intelligence`, `payroll_expense_intel`) are disabled.
