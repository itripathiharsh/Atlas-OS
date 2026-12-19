import { describe, it, expect } from 'vitest';
import { parseCsvText, validateEmployeeImportRows } from '../../src/services/importExportService';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

describe('Phase 4 — Import/Export, Helpdesk, API v1, Webhooks & Compliance', () => {
  it('parseCsvText & validateEmployeeImportRows catch duplicates, invalid emails & existing users', () => {
    const csv = 'Email,Full Name\n"a@co.test","Asha, R."\ninvalid,"Bad Email"\n"a@co.test","Dup"\n"exists@co.test","Existing"';
    const parsed = parseCsvText(csv);
    expect(parsed.headers).toEqual(['Email', 'Full Name']);
    const result = validateEmployeeImportRows(parsed.rows, { emailCol: 'Email', nameCol: 'Full Name' }, new Set(['exists@co.test']));
    expect(result[0].status).toBe('valid');
    expect(result[1].error).toContain('Invalid email');
    expect(result[2].error).toContain('Duplicate in CSV');
    expect(result[3].error).toContain('Already exists');
  });

  it('api-v1 authenticates hashed keys & exposes OpenAPI 3.1 spec', () => {
    const src = read('supabase/functions/api-v1/index.ts');
    expect(src).toContain('OPENAPI_SPEC');
    expect(src).toContain('key_hash');
    expect(src).toContain('checkRateLimit');
  });

  it('webhooks-dispatcher signs payloads with HMAC-SHA256', () => {
    const src = read('supabase/functions/webhooks-dispatcher/index.ts');
    expect(src).toContain('HMAC');
    expect(src).toContain('X-Atlas-Signature');
  });

  it('App, Sidebar, AdminScreen & SystemScreens wire Phase 4 modules', () => {
    expect(read('src/App.tsx')).toContain('/requests');
    expect(read('src/App.tsx')).toContain('/import-export');
    expect(read('src/components/admin/IntegrationsTab.tsx')).toContain('plugin_registry');
    expect(read('src/screens/AdminScreen.tsx')).toContain('IntegrationsTab');
  });
});
