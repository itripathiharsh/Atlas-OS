import React, { useEffect, useState } from 'react';
import { ArrowUpRight, FileText, ListChecks, Mic, Plug, Search } from 'lucide-react';
import { extensionsService } from '../../services/extensionsService';
import { ExtensionLogo } from './ExtensionLogo';

interface Props {
  meetingLink?: string | null;
  status: string;
  navigate: (path: string) => void;
  canManage: boolean;
}

/**
 * Recap add-on panel on a meeting page. Recap works on Google Meet calls, so it only
 * appears for meetings with a meet.google.com link. Recap has no public API that Atlas
 * can read yet, so this hands off to the Recap console rather than embedding results.
 */
export const RecapPanel: React.FC<Props> = ({ meetingLink, status, navigate, canManage }) => {
  const [workspace, setWorkspace] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    extensionsService
      .getStatus()
      .then((s) => alive && setWorkspace(s.recap?.enabled ? s.recap.workspace_url : null))
      .catch(() => alive && setWorkspace(null));
    return () => {
      alive = false;
    };
  }, []);

  const isMeet = !!meetingLink && /meet\.google\.com/.test(meetingLink);
  if (!isMeet || workspace === undefined) return null;

  if (!workspace) {
    if (!canManage) return null;
    return (
      <div className="ext-upsell" style={{ marginBottom: 14 }}>
        <ExtensionLogo id="recap" size="sm" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600 }}>Record and summarise this Google Meet with Recap</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2 }}>Premium add-on · transcripts (Hinglish too), summaries and action items.</div>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/add-ons')}><Plug size={13} /> Connect</button>
      </div>
    );
  }

  const done = status === 'completed';
  return (
    <section className="recap-panel" style={{ marginBottom: 14 }} aria-label="Recap">
      <ExtensionLogo id="recap" size="sm" />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontWeight: 600 }}>
          {done ? 'Recording & summary in Recap' : 'Recap is set up for Google Meet'}
          <span className="badge badge-yellow" style={{ fontSize: '0.62rem' }}>Add-on</span>
        </div>
        <div className="recap-feats">
          <span><Mic size={12} /> Recording</span>
          <span><FileText size={12} /> Transcript</span>
          <span><ListChecks size={12} /> Action items</span>
          <span><Search size={12} /> Searchable</span>
        </div>
      </div>
      <a className="btn btn-primary btn-sm" href={workspace} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
        {done ? 'Open in Recap' : 'Open Recap'} <ArrowUpRight size={13} />
      </a>
    </section>
  );
};
