// ==============================================================================
// Atlas OS — Real PostgreSQL 15+ Migration Verifier (001..059, incl. btree_gist),
// Concurrency/Exclusion Test, Mailpit Smoke Test & Full Backup/Restore Drill.
//
// Runs strictly against the local Docker Compose stack (docker-compose.staging.yml)
// with all dumps stored under D:\tmp\atlas-backups\. ZERO external paid services.
// ==============================================================================
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const COMPOSE_FILE = 'docker-compose.staging.yml';
const PG_USER = 'atlas_admin';
const MAIN_DB = 'atlas_staging';
const RESTORE_DB = 'atlas_restore_verify';
const MIGRATIONS_DIR = path.resolve(process.cwd(), 'supabase/migrations');
const BACKUP_DIR = process.env.ATLAS_BACKUP_DIR || 'D:\\tmp\\atlas-backups';
const MAILPIT_URL = process.env.MAILPIT_URL || 'http://127.0.0.1:8025';

function docker(args, input = undefined, allowFail = false) {
  const res = spawnSync('docker', args, {
    input,
    encoding: 'utf8',
    maxBuffer: 50 * 1024 * 1024,
  });
  if (res.status !== 0 && !allowFail) {
    throw new Error(`docker ${args.join(' ')} failed (exit ${res.status}):\n${res.stderr || res.stdout}`);
  }
  return res;
}

function psql(db, sql, allowFail = false) {
  return docker(
    ['compose', '-f', COMPOSE_FILE, 'exec', '-T', 'postgres', 'psql', '-v', 'ON_ERROR_STOP=1', '-U', PG_USER, '-d', db, '-At'],
    sql,
    allowFail
  );
}

async function waitForServices() {
  for (let i = 0; i < 30; i++) {
    const pg = docker(['compose', '-f', COMPOSE_FILE, 'exec', '-T', 'postgres', 'pg_isready', '-U', PG_USER, '-d', 'postgres'], undefined, true);
    if (pg.status === 0) break;
    if (i === 29) throw new Error('PostgreSQL 15 container did not become ready in time.');
    await new Promise((r) => setTimeout(r, 1000));
  }
  for (let i = 0; i < 20; i++) {
    try {
      const r = await fetch(`${MAILPIT_URL}/readyz`);
      if (r.ok) return;
    } catch {}
    if (i === 19) throw new Error(`Mailpit did not become ready at ${MAILPIT_URL}`);
    await new Promise((r) => setTimeout(r, 1000));
  }
}

async function run() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  await waitForServices();

  const pgVersion = psql('postgres', 'SELECT version();').stdout.trim();
  console.log(`[PG15] Connected: ${pgVersion}`);

  // 1. Fresh clean database (never touches .local-pgdata/ or production)
  psql('postgres', `DROP DATABASE IF EXISTS ${MAIN_DB} WITH (FORCE);`);
  psql('postgres', `CREATE DATABASE ${MAIN_DB};`);
  psql('postgres', `DROP DATABASE IF EXISTS ${RESTORE_DB} WITH (FORCE);`);
  psql('postgres', `CREATE DATABASE ${RESTORE_DB};`);

  // 2. Bootstrap minimal Supabase-compatible schemas/roles/helpers (REAL extensions enabled!)
  psql(MAIN_DB, `
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
    END $$;

    CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
    CREATE EXTENSION IF NOT EXISTS btree_gist;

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

    GRANT USAGE ON SCHEMA public, auth, storage TO anon, authenticated, service_role;
    GRANT SELECT ON auth.users TO service_role;
  `);

  // 3. Apply ALL migrations 001..059 UNMODIFIED (including real btree_gist GiST exclusion in 028!)
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
  console.log(`[PG15] Applying ${files.length} migrations UNMODIFIED (real btree_gist enabled)...`);
  for (const file of files) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    psql(MAIN_DB, sql);
  }
  console.log(`[PG15] PASS: All ${files.length} migrations applied cleanly on real PostgreSQL 15!`);

  // 4. Verify btree_gist extension + GiST leave exclusion constraint actually EXISTS and ENFORCES overlap rejection!
  const extCheck = psql(MAIN_DB, `SELECT count(*) FROM pg_extension WHERE extname = 'btree_gist';`).stdout.trim();
  const conCheck = psql(MAIN_DB, `SELECT count(*) FROM pg_constraint WHERE conname = 'leave_requests_no_overlapping_active';`).stdout.trim();
  if (extCheck !== '1') throw new Error(`Expected btree_gist extension installed, got count=${extCheck}`);
  if (conCheck !== '1') throw new Error(`Expected leave_requests_no_overlapping_active constraint, got count=${conCheck}`);
  console.log('[PG15] PASS: btree_gist extension and leave_requests_no_overlapping_active GiST constraint verified.');

  // Seed canary records for overlap check + backup/restore checksum drill
  const orgId = '00000000-0000-4000-8000-000000000001';
  const userId = '11111111-1111-4111-8111-111111111111';
  psql(MAIN_DB, `
    INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES ('${userId}', 'canary@atlas-staging.local', '{"name":"Canary User"}'::jsonb)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.profiles (id, email, name, role, account_status, organisation_id, timezone, location, status, status_text)
    VALUES ('${userId}', 'canary@atlas-staging.local', 'Canary User', 'employee', 'active', '${orgId}', 'Asia/Kolkata', 'Bengaluru', 'available', 'Available')
    ON CONFLICT (id) DO UPDATE SET account_status = 'active', organisation_id = '${orgId}';

    INSERT INTO public.payroll_runs (organisation_id, period, pay_date, employees_count, gross_total, tax_total, net_total, status)
    VALUES ('${orgId}', 'Feb 2027', '2027-02-28', 1, 60000, 6000, 54000, 'draft');

    BEGIN;
      SELECT set_config('request.jwt.claim.sub', '${userId}', true);
      SELECT set_config('request.jwt.claim.org_id', '${orgId}', true);
      INSERT INTO public.leave_requests (organisation_id, user_id, leave_type, start_date, end_date, total_days, reason, status)
      VALUES ('${orgId}', '${userId}', 'casual', '2027-02-10', '2027-02-12', 3, 'Canary leave', 'pending');
    COMMIT;
  `);

  // Negative test: overlapping active leave request MUST fail with 23P01 exclusion violation!
  const overlapRes = psql(
    MAIN_DB,
    `BEGIN;
       SELECT set_config('request.jwt.claim.sub', '${userId}', true);
       SELECT set_config('request.jwt.claim.org_id', '${orgId}', true);
       INSERT INTO public.leave_requests (organisation_id, user_id, leave_type, start_date, end_date, total_days, reason, status)
       VALUES ('${orgId}', '${userId}', 'sick', '2027-02-11', '2027-02-13', 3, 'Overlap attempt', 'pending');
     COMMIT;`,
    true
  );
  if (overlapRes.status === 0) {
    throw new Error('SECURITY/INTEGRITY FAIL: Overlapping leave request was NOT blocked by btree_gist exclusion constraint!');
  }
  if (!/leave_requests_no_overlapping_active|exclusion constraint/i.test(overlapRes.stderr)) {
    throw new Error(`Unexpected overlap failure message: ${overlapRes.stderr}`);
  }
  console.log('[PG15] PASS: Overlapping leave request blocked by real btree_gist exclusion constraint!');

  // 5. Catalog Audit on real PG15
  const noRls = psql(MAIN_DB, `SELECT tablename FROM pg_tables WHERE schemaname='public' AND rowsecurity=FALSE ORDER BY tablename;`).stdout.trim();
  const missingIso = psql(MAIN_DB, `
    SELECT c.table_name FROM information_schema.columns c
    WHERE c.table_schema='public' AND c.column_name='organisation_id'
      AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname='public' AND p.tablename=c.table_name AND p.permissive='RESTRICTIVE')
    ORDER BY c.table_name;
  `).stdout.trim();
  const noSearchPath = psql(MAIN_DB, `
    SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.prosecdef=TRUE
      AND (p.proconfig IS NULL OR NOT EXISTS (SELECT 1 FROM unnest(p.proconfig) cfg WHERE cfg LIKE 'search_path=%'))
    ORDER BY p.proname;
  `).stdout.trim();
  if (noRls) throw new Error(`Tables missing RLS: ${noRls}`);
  if (missingIso) throw new Error(`Tables missing RESTRICTIVE tenant policy: ${missingIso}`);
  if (noSearchPath) throw new Error(`SECURITY DEFINER missing search_path: ${noSearchPath}`);
  console.log('[PG15] PASS: Catalog audit clean (0 missing RLS, 0 missing RESTRICTIVE policy, 0 unpinned SECURITY DEFINER).');

  // 6. Full pg_dump -> pg_restore Drill into D:\tmp\atlas-backups\
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dumpFile = path.join(BACKUP_DIR, `atlas_staging_${stamp}.dump`);
  const dumpBuf = execFileSync(
    'docker',
    ['compose', '-f', COMPOSE_FILE, 'exec', '-T', 'postgres', 'pg_dump', '-Fc', '-U', PG_USER, '-d', MAIN_DB],
    { maxBuffer: 100 * 1024 * 1024 }
  );
  fs.writeFileSync(dumpFile, dumpBuf);
  const dumpBytes = fs.statSync(dumpFile).size;
  console.log(`[BACKUP] Exported ${dumpFile} (${(dumpBytes / 1024).toFixed(1)} KB)`);

  // Ensure supabase roles & extensions exist in restore target (matching managed PG restore behavior)
  psql(RESTORE_DB, `
    CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
    CREATE EXTENSION IF NOT EXISTS btree_gist;
  `);

  const restoreRes = spawnSync(
    'docker',
    ['compose', '-f', COMPOSE_FILE, 'exec', '-T', 'postgres', 'pg_restore', '--no-owner', '-U', PG_USER, '-d', RESTORE_DB],
    { input: dumpBuf, encoding: 'utf8', maxBuffer: 100 * 1024 * 1024 }
  );
  if (restoreRes.status !== 0 && !/already exists/i.test(restoreRes.stderr || '')) {
    throw new Error(`pg_restore failed (exit ${restoreRes.status}): ${restoreRes.stderr}`);
  }

  // Compare row counts across critical tables between MAIN_DB and RESTORE_DB
  const tables = ['organisations', 'profiles', 'leave_requests', 'payroll_runs', 'plugin_registry', 'permissions', 'audit_logs'];
  const comparison = {};
  for (const tbl of tables) {
    const srcCount = Number(psql(MAIN_DB, `SELECT count(*) FROM public.${tbl};`).stdout.trim());
    const dstCount = Number(psql(RESTORE_DB, `SELECT count(*) FROM public.${tbl};`).stdout.trim());
    comparison[tbl] = { source: srcCount, restored: dstCount };
    if (srcCount !== dstCount) {
      throw new Error(`RESTORE MISMATCH on public.${tbl}: source=${srcCount} restored=${dstCount}`);
    }
  }
  const restoredOverlap = psql(
    RESTORE_DB,
    `BEGIN;
       SELECT set_config('request.jwt.claim.sub', '${userId}', true);
       SELECT set_config('request.jwt.claim.org_id', '${orgId}', true);
       INSERT INTO public.leave_requests (organisation_id, user_id, leave_type, start_date, end_date, total_days, reason, status)
       VALUES ('${orgId}', '${userId}', 'sick', '2027-02-11', '2027-02-13', 3, 'Post-restore overlap', 'pending');
     COMMIT;`,
    true
  );
  if (restoredOverlap.status === 0) {
    throw new Error('Post-restore btree_gist constraint missing!');
  }
  if (!/leave_requests_no_overlapping_active|exclusion constraint/i.test(restoredOverlap.stderr)) {
    throw new Error(`Unexpected post-restore overlap failure: ${restoredOverlap.stderr}`);
  }
  console.log('[RESTORE] PASS: Exact row-count match & btree_gist constraint intact after restore:', JSON.stringify(comparison));

  // 7. Mailpit Real Local Email Delivery Smoke Check
  const mailRes = await fetch(`${MAILPIT_URL}/api/v1/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      From: { Email: 'no-reply@atlas.local', Name: 'Atlas OS Staging' },
      To: [{ Email: 'canary@atlas-staging.local', Name: 'Canary User' }],
      Subject: '[LOCAL STAGING] Atlas OS Mailpit Verification',
      Text: 'This email was captured locally by Mailpit (zero cost, not sent externally).',
    }),
  });
  if (!mailRes.ok) throw new Error(`Mailpit send failed: HTTP ${mailRes.status} ${await mailRes.text()}`);
  const inboxRes = await fetch(`${MAILPIT_URL}/api/v1/messages?limit=5`);
  const inboxJson = await inboxRes.json();
  const captured = (inboxJson.messages || []).some((m) => String(m.Subject || '').includes('Mailpit Verification'));
  if (!captured) throw new Error('Mailpit did not persist the verification message in inbox.');
  console.log(`[MAILPIT] PASS: Email delivered and verified in local inbox (${MAILPIT_URL}). Total messages: ${inboxJson.total}`);
}

run().catch((err) => {
  console.error('[STAGING VERIFY FAIL]', err?.message || err);
  process.exit(1);
});
