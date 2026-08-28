-- ==============================================================================
-- PARTNERSHIP FORM FIELDS: 012_partnership_form_fields.sql — P2-7.1
-- ==============================================================================

-- Domain column (required, defaults so existing rows don't break)
ALTER TABLE public.partners ADD COLUMN IF NOT EXISTS domain VARCHAR(120) NOT NULL DEFAULT 'Technology';

-- Website (optional)
ALTER TABLE public.partners ADD COLUMN IF NOT EXISTS website TEXT;

-- Priority (optional: High / Medium / Low)
ALTER TABLE public.partners ADD COLUMN IF NOT EXISTS partnership_priority VARCHAR(20)
  CHECK (partnership_priority IS NULL OR partnership_priority IN ('High', 'Medium', 'Low'));

-- Number of Professionals (optional, non-negative integer or null)
ALTER TABLE public.partners ADD COLUMN IF NOT EXISTS professionals_count INTEGER
  CHECK (professionals_count IS NULL OR professionals_count >= 0);

-- Make scope nullable (minimal form doesn't include scope; old rows unaffected)
ALTER TABLE public.partners ALTER COLUMN scope DROP NOT NULL;
