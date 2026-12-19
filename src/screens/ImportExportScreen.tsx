import React, { useState } from 'react';
import { Upload, Download, Check, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usersService } from '../services/usersService';
import { parseCsvText, validateEmployeeImportRows, importExportService, ParsedImportRow } from '../services/importExportService';

interface ImportExportScreenProps {
  navigate: (path: string) => void;
}

export const ImportExportScreen: React.FC<ImportExportScreenProps> = () => {
  const { user } = useAuth();
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Array<Record<string, string>>>([]);
  const [filename, setFilename] = useState('');
  const [emailCol, setEmailCol] = useState('');
  const [nameCol, setNameCol] = useState('');
  const [validated, setValidated] = useState<ParsedImportRow[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const handleFile = async (file: File | null) => {
    if (!file) return;
    setErr(null); setMsg(null); setValidated(null);
    const text = await file.text();
    const parsed = parseCsvText(text);
    setFilename(file.name);
    setHeaders(parsed.headers);
    setRawRows(parsed.rows);
    setEmailCol(parsed.headers.find((h) => /email/i.test(h)) || parsed.headers[0] || '');
    setNameCol(parsed.headers.find((h) => /name/i.test(h)) || parsed.headers[1] || '');
  };

  const runDryRun = async () => {
    setErr(null); setMsg(null);
    try {
      const existing = await usersService.getAllUsers();
      const emailSet = new Set(existing.map((u) => u.email.toLowerCase()));
      const result = validateEmployeeImportRows(rawRows, { emailCol, nameCol }, emailSet);
      setValidated(result);
      if (user?.id) {
        await importExportService.recordImportJob(filename || 'employees.csv', result, user.id);
      }
      setMsg(`Validated ${result.length} rows (${result.filter((r) => r.status === 'valid').length} valid, ${result.filter((r) => r.status === 'error').length} errors).`);
    } catch (e: any) {
      setErr(e?.message || 'Validation failed');
    }
  };

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <span className="badge badge-yellow"><Upload size={11} /> Import &amp; Data Migration</span>
            <h1 className="hero-title">Bulk import &amp; <em>backup</em></h1>
            <p className="hero-subtitle">Map CSV columns, detect duplicates, review dry-run validation reports, or export your organisation backup JSON.</p>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={async () => {
            try { await importExportService.exportOrganisationBackupJson(); setMsg('Organisation JSON backup exported.'); } catch (e: any) { setErr(e?.message); }
          }}><Download size={14} /> Export Org Backup JSON</button>
        </div>
      </section>

      <div className="page-container stack">
        {msg && <div role="status" className="list-row"><span className="tone-icon teal"><Check size={14} /></span><span>{msg}</span></div>}
        {err && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}

        <div className="atlas-card card-body stack">
          <h3>Step 1: Upload Employee CSV</h3>
          <input className="atlas-input" type="file" accept=".csv,text/csv" onChange={(e) => handleFile(e.target.files?.[0] || null)} />
          {headers.length > 0 && (
            <>
              <h3>Step 2: Map Fields ({rawRows.length} rows detected)</h3>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
                <div><label className="atlas-label">Email column</label>
                  <select className="atlas-select" value={emailCol} onChange={(e) => setEmailCol(e.target.value)}>{headers.map((h) => <option key={h} value={h}>{h}</option>)}</select>
                </div>
                <div><label className="atlas-label">Full Name column</label>
                  <select className="atlas-select" value={nameCol} onChange={(e) => setNameCol(e.target.value)}>{headers.map((h) => <option key={h} value={h}>{h}</option>)}</select>
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={runDryRun}>Run Dry-Run Validation</button>
              </div>
            </>
          )}
        </div>

        {validated && (
          <div className="atlas-card card-body stack">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3>Validation Preview ({validated.length} rows)</h3>
              {validated.some((r) => r.status === 'error') && (
                <button type="button" className="btn btn-outline btn-sm" onClick={() => importExportService.exportErrorsCsv(validated)}>
                  <Download size={13} /> Download Error CSV
                </button>
              )}
            </div>
            <div className="table-scroll">
              <table className="atlas-table">
                <thead><tr><th>Row</th><th>Email</th><th>Name</th><th>Status</th><th>Detail</th></tr></thead>
                <tbody>
                  {validated.slice(0, 100).map((r) => (
                    <tr key={r.rowNumber}>
                      <td>{r.rowNumber}</td><td>{r.email || '—'}</td><td>{r.name || '—'}</td>
                      <td><span className={`badge ${r.status === 'valid' ? 'badge-success' : 'badge-danger'}`}>{r.status}</span></td>
                      <td>{r.error || 'Ready'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
