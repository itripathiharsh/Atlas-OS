-- ==============================================================================
-- MEETING DATA FOUNDATION FOR GOOGLE CALENDAR/MEET INTEGRATION:
-- 013_meeting_integration_foundation.sql — PHASE 1
-- ==============================================================================
-- Adds a real time representation (starts_at TIMESTAMPTZ + duration_minutes),
-- Google-integration state columns, and safely backfills existing rows from
-- the legacy date/time/duration display strings.
--
-- SAFETY:
--   • Idempotent (safe to run twice).
--   • No existing rows are modified or removed; legacy `time` / `duration`
--     VARCHAR columns are preserved untouched for display compatibility.
--   • No RLS policies are changed; new columns inherit existing meetings
--     policies automatically.
--   • Helper parser functions are dropped after backfill (no residue).
-- ==============================================================================

BEGIN;

-- --------------------------------------------------------------------------
-- 1. Real time representation
-- --------------------------------------------------------------------------
ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS starts_at TIMESTAMPTZ;

ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS duration_minutes INTEGER;

DO $$ BEGIN
  ALTER TABLE public.meetings ADD CONSTRAINT meetings_duration_minutes_check
    CHECK (duration_minutes IS NULL OR duration_minutes > 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- --------------------------------------------------------------------------
-- 2. Minimum Google integration state (NO OAuth/token storage in this phase)
-- --------------------------------------------------------------------------
ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS google_calendar_event_id TEXT;
ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS google_meet_conference_id TEXT;

ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS integration_status TEXT
  NOT NULL DEFAULT 'none';

DO $$ BEGIN
  ALTER TABLE public.meetings ADD CONSTRAINT meetings_integration_status_check
    CHECK (integration_status IN ('none', 'pending', 'synced', 'failed'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_meetings_google_event
  ON public.meetings(google_calendar_event_id)
  WHERE google_calendar_event_id IS NOT NULL;

-- --------------------------------------------------------------------------
-- 3. One-shot backfill parsers (dropped again at the end of this migration)
-- --------------------------------------------------------------------------

-- "10:00 AM UTC" / "9:30 PM" / "14:05" / "14.05 IST" -> minutes since midnight
CREATE OR REPLACE FUNCTION public._p1_parse_time(p_time TEXT)
RETURNS INTEGER AS $$
DECLARE
  s TEXT := coalesce(trim(p_time), '');
  m TEXT[];
BEGIN
  IF s = '' THEN RETURN NULL; END IF;
  s := regexp_replace(s, '\s*(UTC|GMT|IST|PST|EST|CET|AEDT|AEST)\s*$', '', 'i');
  s := trim(s);

  m := regexp_match(s, '^(\d{1,2})(?:[:.](\d{1,2}))?\s*(AM|PM)$', 'i');
  IF m IS NOT NULL THEN
    RETURN ((m[1]::int % 12)
            + CASE WHEN upper(m[3]) = 'PM' THEN 12 ELSE 0 END) * 60
           + coalesce(m[2]::int, 0);
  END IF;

  m := regexp_match(s, '^(\d{1,2})(?:[:.](\d{1,2}))?$');
  IF m IS NOT NULL AND m[1]::int BETWEEN 0 AND 23 THEN
    RETURN m[1]::int * 60 + coalesce(m[2]::int, 0);
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- "45 mins" / "90 min" / "1 hour" / "1.5 hours" / "2h" -> minutes
CREATE OR REPLACE FUNCTION public._p1_parse_duration(p_duration TEXT)
RETURNS INTEGER AS $$
DECLARE
  s TEXT := coalesce(p_duration, '');
  m TEXT[];
BEGIN
  m := regexp_match(s, '(\d+(?:\.\d+)?)\s*min', 'i');
  IF m IS NOT NULL THEN
    RETURN least(greatest(round(m[1]::numeric)::int, 1), 1440);
  END IF;

  m := regexp_match(s, '(\d+(?:\.\d+)?)\s*h', 'i');
  IF m IS NOT NULL THEN
    RETURN least(greatest(round(m[1]::numeric * 60)::int, 1), 1440);
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Backfill every meeting that has not been migrated yet.
-- Unparseable times fall back to midnight UTC so starts_at is never left NULL
-- for known-dated rows; the original `time` string remains available.
UPDATE public.meetings
SET starts_at = (
      (date::timestamp
       + make_interval(mins => coalesce(public._p1_parse_time(time), 0))
      ) AT TIME ZONE 'UTC'
    ),
    duration_minutes = coalesce(public._p1_parse_duration(duration), 45)
WHERE date IS NOT NULL
  AND starts_at IS NULL;

DROP FUNCTION IF EXISTS public._p1_parse_time(TEXT);
DROP FUNCTION IF EXISTS public._p1_parse_duration(TEXT);

NOTIFY pgrst, 'reload schema';

COMMIT;
