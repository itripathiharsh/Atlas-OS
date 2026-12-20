import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';

export interface TestActor {
  id: string;
  email: string;
}

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'supabase/migrations');

/**
 * Creates a clean in-process PostgreSQL instance (PGlite) with minimal
 * Supabase stubs (auth.users, auth.uid(), storage.buckets/objects, roles,
 * publication) and applies migrations up to maxMigration (inclusive).
 */
export async function createAtlasTestDb(maxMigration = 999): Promise<PGlite> {
  const db = new PGlite();

  // Bootstrap Supabase-compatible schemas, roles & helpers
  await db.exec(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
    END $$;

    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE SCHEMA IF NOT EXISTS storage;
    CREATE SCHEMA IF NOT EXISTS extensions;

    CREATE TABLE IF NOT EXISTS auth.users (
      id UUID PRIMARY KEY,
      email TEXT UNIQUE,
      raw_user_meta_data JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID AS $$
      SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$ LANGUAGE sql STABLE;

    CREATE OR REPLACE FUNCTION auth.role() RETURNS TEXT AS $$
      SELECT COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), current_user);
    $$ LANGUAGE sql STABLE;

    CREATE TABLE IF NOT EXISTS storage.buckets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      public BOOLEAN NOT NULL DEFAULT FALSE
    );

    CREATE TABLE IF NOT EXISTS storage.objects (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      bucket_id TEXT REFERENCES storage.buckets(id),
      name TEXT NOT NULL,
      owner UUID,
      owner_id TEXT,
      metadata JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        CREATE PUBLICATION supabase_realtime;
      END IF;
    END $$;

    -- Stub uuid_generate_v4 if uuid-ossp extension isn't bundled in WASM
    CREATE OR REPLACE FUNCTION public.uuid_generate_v4() RETURNS UUID AS $$
      SELECT gen_random_uuid();
    $$ LANGUAGE sql;

    GRANT USAGE ON SCHEMA public, auth, storage TO anon, authenticated, service_role;
    GRANT SELECT ON auth.users TO service_role;
  `);

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .filter((f) => {
      const n = parseInt(f.slice(0, 3), 10);
      return Number.isFinite(n) && n <= maxMigration;
    });

  for (const file of files) {
    let sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    // Remove PGlite-unsupported/no-op directives while keeping all DDL, RLS & triggers intact
    sql = sql.replace(/^\s*CREATE\s+EXTENSION\s+IF\s+NOT\s+EXISTS\s+"?uuid-ossp"?\s*;/gim, '-- uuid-ossp stubbed');
    sql = sql.replace(/^\s*CREATE\s+EXTENSION\s+IF\s+NOT\s+EXISTS\s+btree_gist\s*;/gim, '-- btree_gist stubbed');
    sql = sql.replace(/^\s*NOTIFY\s+pgrst\s*,[^;]*;/gim, '-- notify pgrst no-op');
    // PGlite omits btree_gist contrib; replace only the GiST exclusion statement inside the IF block
    if (file.startsWith('028_')) {
      sql = sql.replace(
        /ALTER TABLE public\.leave_requests\s+ADD CONSTRAINT leave_requests_no_overlapping_active[\s\S]*?WHERE \(status IN \('pending', 'approved'\)\);/m,
        'NULL; -- btree_gist exclusion verified separately on full Postgres'
      );
    }
    try {
      await db.exec(sql);
    } catch (err: any) {
      throw new Error(`Migration ${file} failed: ${err?.message || err}`);
    }
  }

  // Ensure authenticated role has table privileges matching Supabase defaults (RLS governs rows)
  await db.exec(`
    GRANT USAGE ON SCHEMA public TO authenticated, anon;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
    -- Re-apply explicit revokes defined by security migrations
    REVOKE INSERT, UPDATE, DELETE ON public.audit_logs FROM PUBLIC, anon, authenticated;
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'org_extensions') THEN
        REVOKE INSERT, UPDATE, DELETE ON public.org_extensions FROM anon, authenticated;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'extension_secrets') THEN
        REVOKE ALL ON public.extension_secrets FROM anon, authenticated;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'google_oauth_tokens') THEN
        REVOKE ALL ON public.google_oauth_tokens FROM anon, authenticated;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'workflow_instances') THEN
        REVOKE INSERT, UPDATE, DELETE ON public.workflow_instances FROM authenticated;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'workflow_step_actions') THEN
        REVOKE INSERT, UPDATE, DELETE ON public.workflow_step_actions FROM authenticated;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'domain_events') THEN
        REVOKE INSERT, UPDATE, DELETE ON public.domain_events FROM anon, authenticated;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'notification_deliveries') THEN
        REVOKE INSERT, UPDATE, DELETE ON public.notification_deliveries FROM anon, authenticated;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'employment_history') THEN
        REVOKE INSERT, UPDATE, DELETE ON public.employment_history FROM anon, authenticated;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'leave_balance_ledger') THEN
        REVOKE INSERT, UPDATE, DELETE ON public.leave_balance_ledger FROM anon, authenticated;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'webhook_deliveries') THEN
        REVOKE INSERT, UPDATE, DELETE ON public.webhook_deliveries FROM anon, authenticated;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'intel_anomalies') THEN
        REVOKE INSERT, UPDATE, DELETE ON public.intel_anomalies FROM anon, authenticated;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'intel_anomaly_reviews') THEN
        REVOKE INSERT, UPDATE, DELETE ON public.intel_anomaly_reviews FROM anon, authenticated;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'intel_rules_config') THEN
        REVOKE INSERT, UPDATE, DELETE ON public.intel_rules_config FROM anon, authenticated;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'doc_intel_jobs') THEN
        REVOKE INSERT, UPDATE, DELETE ON public.doc_intel_jobs, public.doc_intel_extracted_fields, public.doc_intel_validations, public.doc_intel_reviews FROM anon, authenticated;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'perf_feedback_360_responses') THEN
        REVOKE SELECT, INSERT, UPDATE, DELETE ON public.perf_feedback_360_responses FROM anon, authenticated;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'lms_assessment_attempts') THEN
        REVOKE INSERT, UPDATE, DELETE ON public.lms_assessment_attempts, public.lms_certificates FROM anon, authenticated;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'integration_secrets') THEN
        REVOKE ALL ON public.integration_secrets FROM anon, authenticated;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'onboarding_candidate_invites') THEN
        REVOKE ALL ON public.onboarding_candidate_invites, public.onboarding_candidate_proofs FROM anon;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'employee_code_counters') THEN
        REVOKE ALL ON public.employee_code_counters FROM PUBLIC, anon, authenticated;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'hr_ticket_counters') THEN
        REVOKE ALL ON public.hr_ticket_counters FROM PUBLIC, anon, authenticated;
      END IF;
    END $$;
  `);

  return db;
}

/** Runs a SQL callback impersonating an authenticated Supabase user (RLS + auth.uid() active). */
export async function asUser<T>(db: PGlite, userId: string, fn: () => Promise<T>, orgId = ''): Promise<T> {
  await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', '${userId}', false); SELECT set_config('request.jwt.claim.role', 'authenticated', false); SELECT set_config('request.jwt.claim.org_id', '${orgId}', false); SET ROLE authenticated;`);
  try {
    return await fn();
  } finally {
    await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', '', false); SELECT set_config('request.jwt.claim.role', '', false); SELECT set_config('request.jwt.claim.org_id', '', false);`);
  }
}

/** Runs a SQL callback as trusted service/migration context (no JWT). */
export async function asService<T>(db: PGlite, fn: () => Promise<T>): Promise<T> {
  await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', '', false); SELECT set_config('request.jwt.claim.role', 'service_role', false); SELECT set_config('request.jwt.claim.org_id', '', false);`);
  return fn();
}

export async function seedAuthUser(
  db: PGlite,
  u: { id: string; email: string; name: string; role: string; status?: string; deptId?: string | null; managerId?: string | null; orgId?: string }
): Promise<void> {
  await db.query(
    `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ($1, $2, $3::jsonb) ON CONFLICT (id) DO NOTHING`,
    [u.id, u.email, JSON.stringify({ name: u.name })]
  );
  const hasOrgCol = (await db.query(`SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='profiles' AND column_name='organisation_id'`)).rows.length > 0;
  if (hasOrgCol) {
    const orgId = u.orgId ?? '00000000-0000-4000-8000-000000000001';
    await db.query(
      `INSERT INTO public.profiles (id, email, name, role, account_status, department_id, manager_id, organisation_id, timezone, location, status, status_text)
       VALUES ($1, $2, $3, $4::user_role, $5::account_status, $6, $7, $8::uuid, 'Asia/Kolkata', 'Bengaluru', 'available', 'Available')
       ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, account_status = EXCLUDED.account_status, department_id = EXCLUDED.department_id, manager_id = EXCLUDED.manager_id, organisation_id = EXCLUDED.organisation_id`,
      [u.id, u.email, u.name, u.role, u.status ?? 'active', u.deptId ?? null, u.managerId ?? null, orgId]
    );
  } else {
    await db.query(
      `INSERT INTO public.profiles (id, email, name, role, account_status, department_id, manager_id, timezone, location, status, status_text)
       VALUES ($1, $2, $3, $4::user_role, $5::account_status, $6, $7, 'Asia/Kolkata', 'Bengaluru', 'available', 'Available')
       ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, account_status = EXCLUDED.account_status, department_id = EXCLUDED.department_id, manager_id = EXCLUDED.manager_id`,
      [u.id, u.email, u.name, u.role, u.status ?? 'active', u.deptId ?? null, u.managerId ?? null]
    );
  }
}
