import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, Check, Download, ExternalLink, Loader2 } from 'lucide-react';
import { formatDay } from '../../lib/dateUtils';
import { hasSomethingToRead, type ReadingItem } from '../../lib/reading';
import { filesService } from '../../services/filesService';
import { AtlasDialog } from '../AtlasDialog';
import { MarkdownViewer } from '../MarkdownViewer';

const PdfPages = lazy(() => import('./PdfPages').then((m) => ({ default: m.PdfPages })));

interface DocumentReaderProps {
  item: ReadingItem | null;
  next?: ReadingItem;
  onConfirm: (item: ReadingItem) => Promise<void>;
  onOpen: (item: ReadingItem) => void;
  onClose: () => void;
}

/** Opens a document in a popup. The tick box unlocks at the end of the text, and ticking it saves straight away. */
export const DocumentReader: React.FC<DocumentReaderProps> = ({ item, next, onConfirm, onOpen, onClose }) => (
  <AtlasDialog isOpen={Boolean(item)} onClose={onClose} title={item?.title || ''} subtitle={item?.subtitle} maxWidth={760} titleId="reader-dialog">
    {item && <Reading key={item.key} item={item} next={next} onConfirm={onConfirm} onOpen={onOpen} onClose={onClose} />}
  </AtlasDialog>
);

type Shown = { name: string; url: string; downloadUrl: string; kind: 'pdf' | 'picture' | 'other' };

const Reading: React.FC<DocumentReaderProps & { item: ReadingItem }> = ({ item, next, onConfirm, onOpen, onClose }) => {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<Shown | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [ready, setReady] = useState(!item.fileId);
  const [progress, setProgress] = useState(0);
  const [atEnd, setAtEnd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!item.fileId) return undefined;
    let stopped = false;
    Promise.all([filesService.getFileById(item.fileId), filesService.downloadFile(item.fileId)])
      .then(([info, link]) => {
        if (stopped) return;
        if (!info || !link.url) throw new Error(link.error || 'The file could not be opened.');
        const ext = info.name.split('.').pop()?.toLowerCase() || '';
        const kind = ext === 'pdf' ? 'pdf' : ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext) ? 'picture' : 'other';
        setFile({ name: info.name, url: link.url, downloadUrl: link.downloadUrl || link.url, kind });
      })
      .catch((e: any) => !stopped && setFileError(e?.message || 'The file could not be opened.'));
    return () => {
      stopped = true;
    };
  }, [item.fileId]);

  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el || !el.clientHeight) return;
    const hidden = el.scrollHeight - el.clientHeight;
    setProgress(hidden <= 0 ? 1 : Math.min(1, el.scrollTop / hidden));
    if (ready && el.scrollTop >= hidden - 24) setAtEnd(true);
  }, [ready]);

  useEffect(() => {
    if (!content.current || !scroller.current) return undefined;
    const watcher = new ResizeObserver(measure);
    watcher.observe(content.current);
    watcher.observe(scroller.current);
    return () => watcher.disconnect();
  }, [measure]);

  const confirm = async () => {
    setSaving(true);
    setError(null);
    try {
      await onConfirm(item);
    } catch (e: any) {
      setError(e?.message || 'That was not saved. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const readable = hasSomethingToRead(item);
  const canTick = atEnd && !saving;

  return (
    <div className="reader">
      <div className="reader-progress" aria-hidden="true"><span style={{ transform: `scaleX(${atEnd ? 1 : progress})` }} /></div>
      <div className="reader-scroll" ref={scroller} onScroll={measure} tabIndex={0} role="region" aria-label={`Text of ${item.title}`}>
        <div ref={content}>
          {item.body?.trim() ? <MarkdownViewer content={item.body} /> : item.summary && <p className="reader-summary">{item.summary}</p>}
          {!readable && <p className="reader-note"><AlertCircle size={15} /> <span>HR has not added the full document yet{item.mustConfirm && !item.confirmed ? ', so there is nothing to confirm' : ''}.</span></p>}
          {item.fileId && !file && !fileError && <p className="reader-wait"><Loader2 size={15} className="animate-spin" /> Opening the file…</p>}
          {file?.kind === 'pdf' && !fileError && (
            <Suspense fallback={<p className="reader-wait"><Loader2 size={15} className="animate-spin" /> Opening the pages…</p>}>
              <PdfPages url={file.url} title={item.title} onReady={() => setReady(true)} onError={setFileError} />
            </Suspense>
          )}
          {file?.kind === 'picture' && !fileError && <img className="reader-picture" src={file.url} alt={item.title} onLoad={() => setReady(true)} onError={() => setFileError('This picture could not be shown here.')} />}
          {fileError && <p className="reader-note"><AlertCircle size={15} /> <span>{fileError}{file ? ' Download it to read it.' : ' Close this and try again, or tell HR.'}</span></p>}
          {file && (fileError || file.kind === 'other') && (
            <div className="reader-file">
              <span>{file.name}</span>
              <a className="btn btn-outline btn-sm" href={file.downloadUrl} download={file.name} target="_blank" rel="noreferrer" onClick={() => setReady(true)}><Download size={13} /> Download to read</a>
            </div>
          )}
        </div>
      </div>

      {error && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{error}</span></div>}

      <div className="reader-foot">
        {item.confirmed ? (
          <span className="reader-done" role="status"><span className="reader-tick"><Check size={13} /></span> You read this{item.confirmedAt ? ` on ${formatDay(item.confirmedAt, { year: 'numeric' })}` : ''}</span>
        ) : item.mustConfirm && readable ? (
          <label className={`reader-check ${canTick ? 'open' : ''}`}>
            <input type="checkbox" checked={saving} disabled={!canTick} onChange={() => void confirm()} />
            <span><strong>I have read this</strong><small>{saving ? 'Saving…' : atEnd ? 'Tick the box to confirm.' : !ready ? (file?.kind === 'other' || fileError ? 'Download the file first.' : 'Opening the document…') : 'Scroll to the end to tick this box.'}</small></span>
          </label>
        ) : <span />}
        <div className="reader-actions">
          {file && file.kind !== 'other' && !fileError && <a className="btn btn-ghost btn-sm" href={file.url} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Open in a new tab</a>}
          {item.confirmed && next ? (
            <>
              <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>Close</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpen(next)}>Next: {next.title} <ArrowRight size={13} /></button>
            </>
          ) : <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>{item.confirmed ? 'Done' : 'Close'}</button>}
        </div>
      </div>
    </div>
  );
};
