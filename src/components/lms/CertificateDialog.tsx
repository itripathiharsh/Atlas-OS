import React, { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FolderPlus, Loader2 } from 'lucide-react';
import { AtlasDialog } from '../AtlasDialog';
import { CertificateArt } from './CertificateArt';
import { certificatePdf } from '../../lib/certificate';
import { LmsCertificate, certificateDetails, lmsService } from '../../services/lmsService';

/** Shows a certificate at full size, with download as PDF. */
export const CertificateDialog: React.FC<{ certificate: LmsCertificate | null; isMine: boolean; onClose: () => void }> = ({ certificate, isMine, onClose }) => {
  const art = useRef<SVGSVGElement>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  if (!certificate) return null;
  const d = certificateDetails(certificate);

  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    setSaid(null);
    try {
      setSaid({ ok: true, text: await work() });
    } catch (e: any) {
      setSaid({ ok: false, text: e?.message || 'That did not work. Please try again.' });
    } finally {
      setBusy(false);
    }
  };

  const download = () => run(async () => {
    if (!art.current) throw new Error('The certificate is not ready yet.');
    const url = URL.createObjectURL(await certificatePdf(art.current));
    const a = document.createElement('a');
    a.href = url;
    a.download = `Certificate - ${d.recipient} - ${d.course}.pdf`.replace(/[\\/:*?"<>|]+/g, ' ');
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return 'Downloaded. It fits one A4 page, sideways.';
  });

  return (
    <AtlasDialog isOpen onClose={onClose} title={isMine ? 'Your certificate' : `${d.recipient}'s certificate`} subtitle={d.course} titleId="cert-dlg" maxWidth={980}>
      <div className="cert-view">
        <div className="cert-paper"><CertificateArt ref={art} {...d} /></div>
        <div className="cert-actions">
          {said ? (
            <span role={said.ok ? 'status' : 'alert'} className={`cert-said ${said.ok ? 'is-ok' : 'is-bad'}`}>{said.ok ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />} {said.text}</span>
          ) : (
            <span className="card-sub">Given by {d.company} for its own training. It is not an outside qualification.</span>
          )}
          {isMine && (
            <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void run(async () => { await lmsService.syncCertificateToDocs(certificate.id); return 'Added to your record on the Documents page.'; })}>
              <FolderPlus size={13} /> Add to my documents
            </button>
          )}
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void download()}>
            {busy ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} Download PDF
          </button>
        </div>
      </div>
    </AtlasDialog>
  );
};
