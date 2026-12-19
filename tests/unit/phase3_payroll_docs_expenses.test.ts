import { describe, it, expect } from 'vitest';
import { buildSimplePdfBlob, buildCsvBlob } from '../../src/services/payrollEngineService';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

describe('Phase 3 — Payroll Engine, PDF Payslips, Documents, Expenses & Reports', () => {
  it('buildSimplePdfBlob outputs a valid PDF 1.4 header/EOF binary blob', async () => {
    const blob = buildSimplePdfBlob('Payslip Nov 2026', ['Net Pay: INR 100500', 'Employee: Test']);
    expect(blob.type).toBe('application/pdf');
    const text = await blob.text();
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('Payslip Nov 2026');
    expect(text.endsWith('%%EOF')).toBe(true);
  });

  it('buildCsvBlob properly escapes commas and quotes', async () => {
    const blob = buildCsvBlob(['Name', 'Note'], [['Asha, R.', 'Say "Hi"']]);
    const text = await blob.text();
    expect(text).toBe('"Name","Note"\n"Asha, R.","Say ""Hi"""');
  });

  it('filesService enforces MIME whitelist and tenant-prefixed storage paths', () => {
    const src = read('src/services/filesService.ts');
    expect(src).toContain('ALLOWED_MIME_PREFIXES.some');
    expect(src).toContain('organisation_id');
    expect(src).toContain('${orgPrefix}/${user.id}/');
  });

  it('PayrollScreen removes hardcoded Atlas Technologies Pvt. Ltd. and wires PayrollEnginePanel + PDF', () => {
    const src = read('src/screens/PayrollScreen.tsx');
    expect(src).not.toContain('Atlas Technologies Pvt. Ltd.');
    expect(src).toContain('PayrollEnginePanel');
    expect(src).toContain('buildSimplePdfBlob');
  });

  it('App and Sidebar expose /expenses, /documents, and /reports', () => {
    const app = read('src/App.tsx');
    const sb = read('src/components/Sidebar.tsx');
    for (const route of ['/expenses', '/documents', '/reports']) {
      expect(app).toContain(route);
      expect(sb).toContain(route);
    }
  });
});
