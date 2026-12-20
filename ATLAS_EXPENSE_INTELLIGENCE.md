# Atlas OS — Expense Intelligence (`ATLAS_EXPENSE_INTELLIGENCE.md`)

**Add-on ID:** `payroll_expense_intel`  
**Route:** `/payroll-intel` → `Expense Intelligence` tab  
**Migration:** `051_payroll_expense_intel_v2.sql` (builds on `042_onboarding_payroll_people_addons.sql`)  
**Role Scope:** Full org view for `hr`/`ceo`/`admin`/`super_admin`; own-department aggregates (employee names hidden) for `manager`.

---

## 1. Purpose & Financial Safety Boundary

Expense Intelligence monitors Atlas Core `expense_claims` and `expense_categories` without altering approvals or initiating payouts:

- **NEVER** auto-rejects or auto-approves expense claims.
- **NEVER** initiates reimbursement payments or claims a payout completed without Core confirmation (`paid_at IS NOT NULL OR utr_reference <> ''`).
- Flags potential duplicates, missing receipts, cap breaches, and late submissions strictly for **human review**.

---

## 2. Detection Rules (Configurable + Core Policy-Linked)

| Rule Key | Source | Category | Severity | Description |
| :--- | :--- | :--- | :---: | :--- |
| `duplicate_title_amount` | Exact match | `duplicate_claim` | High | Same employee + lowercase title + amount appearing >1 time |
| `duplicate_lookback_days` | `intel_rules_config` (default `30d`) | `possible_duplicate` | Medium | Same employee + identical amount with different title within lookback window |
| `receipt_required_above` | `expense_categories.requires_receipt` OR org threshold (default `₹500`) | `missing_receipt` | Medium | Claim lacks both `receipt_ref` and `receipt_file_id` |
| `single_claim_threshold` | `intel_rules_config` (default `₹10,000`) | `policy_threshold` | Medium | Single claim amount exceeds review threshold |
| `category_monthly_cap` | Core `expense_categories.monthly_cap` | `policy_cap_exceeded` | High | Combined non-rejected spend in a month exceeds configured Core category cap (cites exact rule) |
| `category_annual_cap` | Core `expense_categories.annual_cap` | `policy_annual_cap_exceeded` | High | Combined non-rejected annual spend exceeds configured Core category cap |
| `submission_deadline_days` | `intel_rules_config` (default `45d`) | `late_submission` | Low | `submitted_at - expense_date` exceeds configured policy deadline |

---

## 3. Reimbursement Ageing & Payment Truth

- Buckets approved-but-unpaid claims into **`0–7 days`**, **`8–15 days`**, **`16–30 days`**, and **`30+ days`**.
- Counts `overdue_reimbursements` using configurable `reimbursement_overdue_days` (default `15`).
- Computes `paid_amount` **only** where `reimbursement_status = 'paid' AND (paid_at IS NOT NULL OR COALESCE(utr_reference, '') <> '')`.
- Displays department spend, active Core policy rules table, receipt attachment status, and payment truth badges.

---

## 4. Anti-Double-Counting Protection

When Core payroll runs already include reimbursed expenses (`payroll_run_items.reimbursements`), Cost Analysis explicitly surfaces `reimbursements_in_payroll` and computes:

`net_combined_spend = payroll_gross + employer_contrib + max(0, approved_expenses - reimbursements_in_payroll)`

---

## 5. Limitations
- Receipt OCR/pixel similarity comparison between uploaded files is **not** performed automatically inside the expense scanner (handled manually by reviewers; optional document OCR lives separately in the `document_intelligence` add-on).
