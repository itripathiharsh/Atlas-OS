# Atlas Document Intelligence — Implementation Summary

**Add-on ID:** `document_intelligence` · **Route:** `/doc-intel` · **Migration:** `045_document_intelligence.sql`

## Shared Architecture (Zero Duplicate Storage)
- Reuses `public.document_categories` (extended with `doc_type_key`, `required_fields`, `has_expiry`, `default_reminder_days`).
- Reuses Core `storage` paths, `public.hr_documents`, and `public.onboarding_documents` (syncing HR verify/reject decisions back to Onboarding when `source_module = 'onboarding'`).
- Tables: `doc_intel_jobs` (idempotent by `(organisation_id, idempotency_key)`), `doc_intel_extracted_fields` (raw + masked display values), `doc_intel_validations`, `doc_intel_reviews`.

## Pipeline & Honesty Guarantees
- Stages: `uploaded` → `processing` → `extracted` / `requires_review` / `expired` / `failed` → `verified` / `rejected`.
- Accepts PDF, JPG/JPEG, PNG, WEBP, TXT up to 25 MB; rejects executable/unsupported MIME types server-side.
- Pattern extraction engine (`atlas_pattern_v1`) extracts PAN, Aadhaar, Passport, Driving Licence, IFSC, and name-match hints from supplied OCR/document text.
- **Truthful disclosure:** Explicitly labeled as pattern extraction (not government/UIDAI/MEA verification). External vision OCR providers can plug in later without schema changes.
- Sensitive identity numbers are masked in API responses (`XXXXXX234F`) and never written to `audit_logs`.

## Files
- Migration: `supabase/migrations/045_document_intelligence.sql`
- Service: `src/services/docIntelService.ts`
- Screen: `src/screens/DocumentIntelligenceScreen.tsx`
