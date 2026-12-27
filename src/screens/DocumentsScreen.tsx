import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, BookOpen, BookOpenCheck, Check, FileText, Loader2, Paperclip, Pencil, Plus, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { documentsVaultService, CompanyDocument, DocumentAcknowledgement, DocumentCategory } from '../services/documentsVaultService';
import { filesService } from '../services/filesService';
import { hrms2026Service, HRDocumentItem } from '../services/hrms2026Service';
import { usersService } from '../services/usersService';
import { AtlasDialog } from '../components/AtlasDialog';
import { DocumentReader } from '../components/documents/DocumentReader';
import { hasSomethingToRead, isWaiting, type ReadingItem } from '../lib/reading';
import { formatDay, getLocalDateString } from '../lib/dateUtils';

interface DocumentsScreenProps {
  navigate: (path: string) => void;
}

const PAPER_KINDS = ['Contract', 'Letter', 'Policy', 'Salary', 'Tax', 'Other'];
const emptyForm = () => ({ personId: '', kind: 'Letter', title: '', summary: '', body: '', categoryId: '', requiresAck: true, readAgain: false, effectiveDate: getLocalDateString() });

const isCertificate = (d: HRDocumentItem) => d.title.startsWith('LMS Certificate: ');

export const DocumentsScreen: React.FC<DocumentsScreenProps> = ({ navigate }) => {
  const { user } = useAuth();
  const isHR = accessControlService.isHR(user);
  const [cats, setCats] = useState<DocumentCategory[]>([]);
  const [docs, setDocs] = useState<CompanyDocument[]>([]);
  const [acks, setAcks] = useState<DocumentAcknowledgement[]>([]);
  const [mine, setMine] = useState<HRDocumentItem[]>([]);
  const [staff, setStaff] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CompanyDocument | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [file, setFile] = useState<File | null>(null);
  const [readers, setReaders] = useState<CompanyDocument | null>(null);
  const [sent, setSent] = useState<HRDocumentItem[] | null>(null);

  const load = async () => {
    if (!user?.id) return;
    try {
      const [c, p, a, d, s] = await Promise.all([
        documentsVaultService.getCategories(),
        documentsVaultService.getCompanyDocuments(),
        documentsVaultService.getAcknowledgements(),
        hrms2026Service.getHRDocuments(user.id),
        isHR ? usersService.getStaffDirectory().catch(() => []) : Promise.resolve([]),
      ]);
      setCats(c);
      setDocs(p.filter((x) => x.active !== false));
      setAcks(a);
      setMine(d);
      setStaff(s.map((x) => ({ id: x.id, name: x.name })));
    } catch (e: any) {
      setErr(e?.message || 'Could not load the documents.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [user?.id]);

  const companyCats = cats.filter((c) => c.scope === 'company');
  const ackOf = (d: CompanyDocument, userId = user?.id) => acks.find((a) => a.company_doc_id === d.id && a.user_id === userId && a.version === d.version);
  const policyItem = (d: CompanyDocument): ReadingItem => {
    const ack = ackOf(d);
    return {
      key: `policy-${d.id}`,
      title: d.title,
      subtitle: `From ${formatDay(d.effective_date, { year: 'numeric' })}${d.version > 1 ? ` · version ${d.version}` : ''}`,
      summary: d.summary,
      body: d.body,
      fileId: d.file_id,
      mustConfirm: d.requires_ack,
      confirmed: d.requires_ack && Boolean(ack),
      confirmedAt: ack?.acknowledged_at,
    };
  };
  const paperItem = (d: HRDocumentItem): ReadingItem => ({
    key: `paper-${d.id}`,
    title: d.title,
    subtitle: `${d.category} · ${formatDay(d.updated_at, { year: 'numeric' })} · only you and HR can see it`,
    body: d.body,
    fileId: d.file_id,
    mustConfirm: d.mandatory,
    confirmed: d.status === 'acknowledged',
    confirmedAt: d.acknowledged_at,
  });
  const items = [...docs.map(policyItem), ...mine.filter((d) => !isCertificate(d)).map(paperItem)];
  const waitingItems = items.filter(isWaiting);
  const openItem = items.find((i) => i.key === openKey) || null;
  const groups = useMemo(() => {
    const map = new Map<string, CompanyDocument[]>();
    // Must-read documents come first.
    for (const d of [...docs].sort((a, b) => Number(b.requires_ack) - Number(a.requires_ack))) {
      const name = cats.find((c) => c.id === d.category_id)?.name || 'Company documents';
      map.set(name, [...(map.get(name) || []), d]);
    }
    return [...map];
  }, [docs, cats]);

  /** Saving the tick. The popup shows any problem, and everything on the page updates behind it. */
  const confirmRead = async (item: ReadingItem) => {
    const id = item.key.slice(item.key.indexOf('-') + 1);
    if (item.key.startsWith('policy-')) {
      const doc = docs.find((d) => d.id === id);
      if (doc && user?.id) await documentsVaultService.acknowledgePolicy(doc.id, user.id, doc.version);
    } else {
      await hrms2026Service.acknowledgeHRDocument(id);
    }
    await load();
  };

  const openForm = (doc?: CompanyDocument) => {
    setFormErr(null);
    setFile(null);
    setEditing(doc || null);
    setForm(doc
      ? { ...emptyForm(), title: doc.title, summary: doc.summary || '', body: doc.body || '', categoryId: doc.category_id || '', requiresAck: doc.requires_ack, effectiveDate: doc.effective_date }
      : { ...emptyForm(), categoryId: companyCats.find((c) => c.code === 'handbook')?.id || companyCats[0]?.id || '' });
    setFormOpen(true);
  };

  const showSent = async () => {
    setErr(null);
    try {
      setSent(user?.id ? await hrms2026Service.getPapersSent(user.id) : []);
    } catch (e: any) {
      setErr(e?.message || 'Could not load the papers.');
    }
  };

  const publish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const forPerson = !editing && form.personId !== '';
    const body = form.body.trim() || null;
    if (!body && !file && !editing?.file_id && (forPerson || form.requiresAck)) {
      setFormErr('Write the full text or add a file, so there is something to read.');
      return;
    }
    setBusy(true);
    setFormErr(null);
    try {
      let fileId: string | null = editing?.file_id || null;
      if (file) {
        // A paper for one person is confidential: it opens for them and HR only.
        const up = await filesService.uploadFile(file, forPerson ? 'HR papers' : 'Policies', forPerson ? 'Confidential' : 'Internal');
        if (up.error) throw new Error(up.error);
        fileId = up.data?.id || null;
      }
      if (forPerson) {
        await hrms2026Service.sendPaper({ user_id: form.personId, title: form.title.trim(), category: form.kind, body, file_id: fileId, mustConfirm: form.requiresAck });
      } else {
        const values = { title: form.title.trim(), summary: form.summary.trim(), body, category_id: form.categoryId, file_id: fileId, requires_ack: form.requiresAck, effective_date: form.effectiveDate };
        if (editing) await documentsVaultService.updateCompanyDocument(editing.id, { ...values, version: editing.version + (form.readAgain ? 1 : 0) });
        else await documentsVaultService.createCompanyDocument(values);
      }
      const person = staff.find((x) => x.id === form.personId)?.name;
      setForm(emptyForm());
      setFile(null);
      setFormOpen(false);
      setMsg(forPerson ? `Sent to ${person || 'them'}. They get a notification.` : editing ? 'Saved.' : 'Published. Everyone in the company can see it now.');
      await load();
    } catch (ex: any) {
      setFormErr(ex?.message || 'It was not published.');
    } finally {
      setBusy(false);
    }
  };

  const waiting = waitingItems.length;
  const readBy = editing ? acks.filter((a) => a.company_doc_id === editing.id && a.version === editing.version).length : 0;

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <span className="badge badge-yellow"><FileText size={11} /> Documents</span>
            <h1 className="hero-title">Policies and <em>your papers</em></h1>
            <p className="hero-subtitle">Company policies everyone should read, and the letters and forms that belong only to you.</p>
          </div>
          {isHR && <button type="button" className="btn btn-primary" onClick={() => openForm()}><Plus size={15} /> Add a document</button>}
        </div>
      </section>

      <div className="page-container">
        {msg && <div role="status" className="list-row" style={{ marginBottom: 12 }}><span className="tone-icon teal"><Check size={14} /></span><span>{msg}</span></div>}
        {err && <div role="alert" className="list-row tone-danger" style={{ marginBottom: 12 }}><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}

        {loading ? <div className="atlas-card card-body"><Loader2 size={15} className="animate-spin" /> Loading documents…</div> : (
          <>
            <div className={`list-row ${waiting ? 'tone-warn' : ''}`} style={{ marginBottom: 14 }}>
              <span className={`tone-icon ${waiting ? 'warn' : 'teal'}`}>{waiting ? <BookOpenCheck size={15} /> : <Check size={15} />}</span>
              <span className="list-row-main" style={{ fontSize: '0.86rem' }}>
                {waiting
                  ? <><strong>{waiting} {waiting === 1 ? 'document' : 'documents'} for you to read.</strong> Open it, scroll to the end and tick the box.</>
                  : 'You are up to date. Nothing to read.'}
              </span>
              {waiting > 0 && <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpenKey(waitingItems[0].key)}><BookOpen size={13} /> Start reading</button>}
            </div>

            <div className="panel-grid">
              <div className="atlas-card">
                <div className="card-header"><div><h2>Company policies</h2><p className="card-sub">The same for everyone. Click one to read it.</p></div></div>
                <div className="card-body" style={{ display: 'grid', gap: 18 }}>
                  {docs.length === 0 && <div className="empty-state">HR has not published any policies yet.</div>}
                  {groups.map(([name, list]) => (
                    <section key={name} className="stack">
                      {groups.length > 1 && <h3 className="group-title">{name}</h3>}
                      {list.map((d) => {
                        const item = policyItem(d);
                        const count = staff.filter((s) => ackOf(d, s.id)).length;
                        return (
                          <div key={d.id} className="doc-row">
                            <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                              <button type="button" className="doc-open" onClick={() => setOpenKey(item.key)}>{d.title}</button>
                              {d.summary && <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '3px 0 0' }}>{d.summary}</p>}
                              <div className="card-sub">
                                {d.file_id && <Paperclip size={11} style={{ marginRight: 4 }} aria-label="Has a file" />}{item.subtitle}
                                {isHR && d.requires_ack && staff.length > 0 && <button type="button" className="link-btn" onClick={() => setReaders(d)}><Users size={11} /> {count} of {staff.length} have read it</button>}
                                {isHR && <button type="button" className="link-btn" onClick={() => openForm(d)}><Pencil size={11} /> {hasSomethingToRead(item) ? 'Edit' : 'Add the full text'}</button>}
                              </div>
                            </div>
                            <RowState item={item} onOpen={() => setOpenKey(item.key)} />
                          </div>
                        );
                      })}
                    </section>
                  ))}
                </div>
              </div>

              <div className="atlas-card">
                <div className="card-header"><div><h2>My documents</h2><p className="card-sub">Only you and HR can see these. Click one to read it.</p></div>{isHR && <button type="button" className="btn btn-outline btn-sm" onClick={() => void showSent()}><Users size={13} /> Sent to people</button>}</div>
                <div className="card-body stack">
                  {mine.length === 0 ? <div className="empty-state">HR has not shared any documents with you yet.</div> : mine.map((d) => {
                    const item = paperItem(d);
                    return isCertificate(d) ? (
                      <div key={d.id} className="doc-row">
                        <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                          <button type="button" className="doc-open" onClick={() => navigate('/lms/certificates')}>{d.title.replace(/^LMS Certificate: /, 'Certificate: ')}</button>
                          <div className="card-sub">Course · {formatDay(d.updated_at, { year: 'numeric' })}</div>
                        </div>
                        <div className="doc-side"><button type="button" className="btn btn-outline btn-sm" tabIndex={-1} onClick={() => navigate('/lms/certificates')}>View</button></div>
                      </div>
                    ) : (
                      <div key={d.id} className="doc-row">
                        <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                          <button type="button" className="doc-open" onClick={() => setOpenKey(item.key)}>{d.title}</button>
                          <div className="card-sub">{d.file_id && <Paperclip size={11} style={{ marginRight: 4 }} aria-label="Has a file" />}{d.category} · {formatDay(d.updated_at, { year: 'numeric' })}</div>
                        </div>
                        <RowState item={item} onOpen={() => setOpenKey(item.key)} />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <DocumentReader
        item={openItem}
        next={waitingItems.find((i) => i.key !== openKey)}
        onConfirm={confirmRead}
        onOpen={(i) => setOpenKey(i.key)}
        onClose={() => setOpenKey(null)}
      />

      <AtlasDialog isOpen={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Edit the document' : 'Add a document'} subtitle={form.personId ? 'Only this person and HR will see it' : 'Everyone in the company will see it'} maxWidth={620} titleId="publish-dialog">
        <form onSubmit={publish} className="stack" style={{ gap: 14 }}>
          {formErr && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{formErr}</span></div>}
          {!editing && (
            <label className="atlas-field"><span className="atlas-label">Who is it for</span>
              <select className="atlas-select" value={form.personId} onChange={(e) => setForm({ ...form, personId: e.target.value })}>
                <option value="">Everyone</option>
                {[...staff].sort((a, b) => a.name.localeCompare(b.name)).map((x) => <option key={x.id} value={x.id}>Only {x.name}</option>)}
              </select>
            </label>
          )}
          <label className="atlas-field"><span className="atlas-label">Title</span><input className="atlas-input" required maxLength={160} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
          {form.personId ? (
            <label className="atlas-field"><span className="atlas-label">What kind of paper</span>
              <select className="atlas-select" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>{PAPER_KINDS.map((k) => <option key={k}>{k}</option>)}</select>
            </label>
          ) : (
            <>
              <label className="atlas-field"><span className="atlas-label">What it says, in a line or two</span><textarea className="atlas-input" required rows={2} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} /></label>
              <div className="form-grid">
                <label className="atlas-field"><span className="atlas-label">Put it under</span>
                  <select className="atlas-select" required value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                    <option value="">Choose one</option>
                    {companyCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                <label className="atlas-field"><span className="atlas-label">Applies from</span><input className="atlas-input" type="date" required value={form.effectiveDate} onChange={(e) => setForm({ ...form, effectiveDate: e.target.value })} /></label>
              </div>
            </>
          )}
          <label className="atlas-field"><span className="atlas-label">Full text</span>
            <textarea className="atlas-input" rows={9} value={form.body} placeholder="Write or paste the document here" aria-describedby="doc-text-help" onChange={(e) => setForm({ ...form, body: e.target.value })} />
            <small id="doc-text-help" className="card-sub">Start a line with ## for a heading, or - for a list.</small>
          </label>
          <label className="atlas-field"><span className="atlas-label">{editing?.file_id ? 'Replace the file (PDF or picture)' : 'Or add a file (PDF or picture)'}</span>
            <input className="atlas-input" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            <small className="card-sub">Have it in Word? Save it as a PDF first, so people can read it here.</small>
          </label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.86rem' }}><input type="checkbox" checked={form.requiresAck} onChange={(e) => setForm({ ...form, requiresAck: e.target.checked })} /> {form.personId ? 'They must read it and confirm' : 'Everyone must read it and confirm'}</label>
          {readBy > 0 && form.requiresAck && (
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.86rem' }}><input type="checkbox" checked={form.readAgain} onChange={(e) => setForm({ ...form, readAgain: e.target.checked })} /> Ask everyone to read it again ({readBy} already {readBy === 1 ? 'has' : 'have'})</label>
          )}
          <div className="form-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setFormOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save' : form.personId ? 'Send' : 'Publish'}</button>
          </div>
        </form>
      </AtlasDialog>

      <AtlasDialog isOpen={sent !== null} onClose={() => setSent(null)} title="Sent to people" subtitle="Papers for one person, and who still has to read theirs" maxWidth={560} titleId="sent-dialog">
        <div className="stack" style={{ maxHeight: 420, overflowY: 'auto' }}>
          {sent?.length === 0 && <div className="empty-state">Nothing sent yet.</div>}
          {[...(sent || [])].sort((a, b) => Number(a.status === 'acknowledged') - Number(b.status === 'acknowledged') || b.updated_at.localeCompare(a.updated_at)).map((d) => (
            <div key={d.id} className="list-row">
              <span className="list-row-main">{staff.find((x) => x.id === d.user_id)?.name || 'Someone who left'}<span className="card-sub" style={{ display: 'block' }}>{d.title}</span></span>
              {d.status === 'acknowledged' ? <span className="badge badge-success">Read{d.acknowledged_at ? ` ${formatDay(d.acknowledged_at)}` : ''}</span> : d.mandatory ? <span className="badge badge-yellow">Not yet</span> : <span className="badge badge-outline">Sent {formatDay(d.updated_at)}</span>}
            </div>
          ))}
        </div>
      </AtlasDialog>

      <AtlasDialog isOpen={Boolean(readers)} onClose={() => setReaders(null)} title="Who has read it" subtitle={readers?.title} maxWidth={420} titleId="readers-dialog">
        {readers && (
          <div className="stack" style={{ maxHeight: 380, overflowY: 'auto' }}>
            {[...staff].sort((a, b) => Number(Boolean(ackOf(readers, a.id))) - Number(Boolean(ackOf(readers, b.id))) || a.name.localeCompare(b.name)).map((s) => (
              <div key={s.id} className="list-row"><span className="list-row-main">{s.name}</span>{ackOf(readers, s.id) ? <span className="badge badge-success">Read {formatDay(ackOf(readers, s.id)!.acknowledged_at)}</span> : <span className="badge badge-yellow">Not yet</span>}</div>
            ))}
          </div>
        )}
      </AtlasDialog>
    </div>
  );
};

/** The right side of a row: read it, already read, or waiting for HR to add the text. */
const RowState: React.FC<{ item: ReadingItem; onOpen: () => void }> = ({ item, onOpen }) => (
  <div className="doc-side">
    {item.confirmed ? (
      <span className="badge badge-success"><Check size={11} /> Read{item.confirmedAt ? ` ${formatDay(item.confirmedAt)}` : ''}</span>
    ) : item.mustConfirm && !hasSomethingToRead(item) ? (
      <span className="badge badge-outline">Waiting for HR</span>
    ) : (
      <button type="button" className={`btn btn-sm ${item.mustConfirm ? 'btn-primary' : 'btn-outline'}`} tabIndex={-1} onClick={onOpen}><BookOpen size={13} /> {item.mustConfirm ? 'Read and confirm' : 'Read'}</button>
    )}
  </div>
);
