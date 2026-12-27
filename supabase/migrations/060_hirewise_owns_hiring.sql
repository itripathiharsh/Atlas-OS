-- ==============================================================================
-- 060_hirewise_owns_hiring.sql
-- Hiring (job_openings, candidates) belongs to the Hirewise add-on.
--   1. Both tables are readable and writable only while Hirewise is enabled.
--      Nothing is deleted: rows reappear when the add-on is switched back on.
--   2. Candidates can leave the pipeline: 'rejected' and 'withdrawn'.
--   3. Stage changes follow the order in src/lib/hiringPipeline.ts.
-- ==============================================================================

BEGIN;

-- 1. Entitlement. RESTRICTIVE: ANDed with the existing role and tenant policies.
DROP POLICY IF EXISTS hirewise_entitlement ON public.job_openings;
CREATE POLICY hirewise_entitlement ON public.job_openings
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.is_addon_enabled('hirewise')))
  WITH CHECK ((SELECT public.is_addon_enabled('hirewise')));

DROP POLICY IF EXISTS hirewise_entitlement ON public.candidates;
CREATE POLICY hirewise_entitlement ON public.candidates
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.is_addon_enabled('hirewise')))
  WITH CHECK ((SELECT public.is_addon_enabled('hirewise')));

-- 2. Closed stages
ALTER TABLE public.candidates DROP CONSTRAINT IF EXISTS candidates_stage_check;
ALTER TABLE public.candidates ADD CONSTRAINT candidates_stage_check
  CHECK (stage IN ('applied', 'screening', 'technical', 'offer', 'hired', 'rejected', 'withdrawn'));

-- 3. Stage order
CREATE OR REPLACE FUNCTION public.enforce_candidate_stage_flow()
RETURNS TRIGGER AS $$
DECLARE
  v_order TEXT[] := ARRAY['applied', 'screening', 'technical', 'offer', 'hired'];
  v_from INT := array_position(v_order, OLD.stage::text);
  v_to INT := array_position(v_order, NEW.stage::text);
  v_ok BOOLEAN;
BEGIN
  -- Server-side syncs (service role, no signed-in user) may set any stage.
  IF NEW.stage = OLD.stage OR auth.uid() IS NULL THEN RETURN NEW; END IF;

  v_ok := CASE
    WHEN v_from IS NULL THEN NEW.stage = 'screening'
    WHEN NEW.stage = 'withdrawn' THEN TRUE
    WHEN NEW.stage = 'rejected' THEN OLD.stage <> 'hired'
    ELSE abs(v_to - v_from) = 1
  END;

  IF v_ok IS NOT TRUE THEN
    RAISE EXCEPTION 'A candidate cannot move from % to %.', OLD.stage, NEW.stage;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS trg_candidate_stage_flow ON public.candidates;
CREATE TRIGGER trg_candidate_stage_flow
  BEFORE UPDATE OF stage ON public.candidates
  FOR EACH ROW EXECUTE FUNCTION public.enforce_candidate_stage_flow();

NOTIFY pgrst, 'reload schema';

COMMIT;
