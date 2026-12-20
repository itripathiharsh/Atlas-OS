# Atlas OS — Document Intelligence PRD (`ATLAS_DOCUMENT_INTELLIGENCE_PRD.md`)

**Add-on ID:** `document_intelligence` · **Route:** `/doc-intel` · **Migrations:** `045`, `052`  
**Core Reuse:** Shared processing layer over Core document storage paths and `hr_documents` (zero duplicate file vault).

## 1. Product Purpose
Classifies uploaded employee/onboarding/LMS documents, extracts masked fields, validates completeness/format/expiry, routes documents for human HR review, and automates expiry reminders.

## 2. Implemented Capabilities
- **Pipeline:** `doc_intel_jobs` (idempotent via `idempotency_key` & SHA-256 `file_hash`, supports `source_module IN ('documents','onboarding','lms','performance','direct_upload')`), `doc_intel_extracted_fields`, `doc_intel_validations`, `doc_intel_reviews`.
- **Configurable Categories (`doc_intel_categories`, `052`):** Seeded defaults for PAN, Aadhaar, Passport, Driving Licence, Certification, Education, Employment, Bank, and Contract; HR can add/customize required fields and reminder windows.
- **Masking & Disclaimer:** `_mask_doc_value` masks sensitive identity numbers in dashboards; pattern matching is explicitly labelled as **not government-verified authenticity**.
- **Reprocessing (`reprocess_doc_intel_job`, `052`):** Increments `retry_count`, clears prior error, routes back to `requires_review`, audit-logged.
- **Expiry Tracking & Scanner (`scan_doc_intel_expiries`, `052`):** Marks past-due documents `expired`, emits anti-duplicate Atlas `notifications` (7-day dedupe via `last_reminded_at`) to employee & HR, emits `document.expiring` to Integration Hub when enabled, and starts a Core `workflow_instances` row if an active `document_approval` workflow exists.
