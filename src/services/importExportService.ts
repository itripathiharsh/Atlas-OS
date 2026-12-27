import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getLocalDateString } from '../lib/dateUtils';
import { buildCsvBlob, triggerDownload } from './payrollEngineService';

export interface ParsedImportRow {
  rowNumber: number;
  raw: Record<string, string>;
  email: string;
  name: string;
  status: 'valid' | 'error';
  error?: string;
}

export function parseCsvText(csvText: string): { headers: string[]; rows: Array<Record<string, string>> } {
  const lines = csvText.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };
  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; continue; }
      if (ch === '"') { inQuotes = !inQuotes; continue; }
      if (ch === ',' && !inQuotes) { out.push(cur.trim()); cur = ''; continue; }
      cur += ch;
    }
    out.push(cur.trim());
    return out;
  };
  const headers = splitLine(lines[0]);
  const rows = lines.slice(1).map((line) => {
    const vals = splitLine(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => { obj[h] = vals[idx] ?? ''; });
    return obj;
  });
  return { headers, rows };
}

export function validateEmployeeImportRows(
  rows: Array<Record<string, string>>,
  mapping: { emailCol: string; nameCol: string },
  existingEmails: Set<string>
): ParsedImportRow[] {
  const seen = new Set<string>();
  return rows.map((raw, idx) => {
    const email = (raw[mapping.emailCol] || '').trim().toLowerCase();
    const name = (raw[mapping.nameCol] || '').trim();
    const errors: string[] = [];
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Invalid email');
    if (!name) errors.push('Missing name');
    if (email && existingEmails.has(email)) errors.push('Already exists in organisation');
    if (email && seen.has(email)) errors.push('Duplicate in CSV file');
    if (email) seen.add(email);
    return {
      rowNumber: idx + 2,
      raw,
      email,
      name,
      status: errors.length > 0 ? 'error' : 'valid',
      error: errors.join('; ') || undefined,
    };
  });
}

export const importExportService = {
  async recordImportJob(filename: string, validated: ParsedImportRow[], createdBy: string) {
    if (!isSupabaseConfigured) throw new Error('Supabase not configured');
    const validRows = validated.filter((r) => r.status === 'valid').length;
    const errorRows = validated.length - validRows;
    const { data: job, error } = await supabase
      .from('import_jobs')
      .insert({
        job_type: 'employees',
        filename,
        total_rows: validated.length,
        valid_rows: validRows,
        error_rows: errorRows,
        status: 'validated',
        created_by: createdBy,
      })
      .select('*')
      .single();
    if (error) throw error;
    if (validated.length > 0) {
      const { error: rErr } = await supabase.from('import_job_rows').insert(
        validated.slice(0, 500).map((r) => ({
          job_id: job.id,
          row_number: r.rowNumber,
          raw_data: r.raw,
          status: r.status,
          error_message: r.error || null,
        }))
      );
      if (rErr) throw rErr;
    }
    return job;
  },

  exportErrorsCsv(validated: ParsedImportRow[]): void {
    const errs = validated.filter((r) => r.status === 'error');
    const blob = buildCsvBlob(
      ['Row', 'Email', 'Name', 'Error'],
      errs.map((r) => [r.rowNumber, r.email, r.name, r.error || ''])
    );
    triggerDownload(blob, 'import-errors.csv');
  },

  async exportOrganisationBackupJson(): Promise<void> {
    if (!isSupabaseConfigured) throw new Error('Supabase not configured');
    const [org, depts, teams, employees, holidays, leaveTypes] = await Promise.all([
      supabase.from('organisations').select('*'),
      supabase.from('departments').select('*'),
      supabase.from('teams').select('*'),
      supabase.from('employees').select('*'),
      supabase.from('holidays').select('*'),
      supabase.from('leave_types').select('*'),
    ]);
    const snapshot = {
      exported_at: new Date().toISOString(),
      organisations: org.data || [],
      departments: depts.data || [],
      teams: teams.data || [],
      employees: employees.data || [],
      holidays: holidays.data || [],
      leave_types: leaveTypes.data || [],
    };
    triggerDownload(new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' }), `atlas-org-backup-${getLocalDateString()}.json`);
  },
};
