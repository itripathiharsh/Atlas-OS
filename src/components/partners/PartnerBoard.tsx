import React, { useState } from 'react';
import { AlertTriangle, ArrowRight, MessageSquare, Wrench } from 'lucide-react';
import type { Partner, PartnerRequirement } from '../../data/atlasData';
import { formatDay } from '../../lib/dateUtils';
import { isPast, nextStepLate, openRequirements, PARTNER_STAGES, REQUIREMENT_KIND, type PartnerStage } from '../../lib/partners';
import { UserAvatar } from '../UserAvatar';

interface Props {
  partners: Partner[];
  onMove: (p: Partner, to: PartnerStage) => void;
  navigate: (path: string) => void;
}

const said = (p: Partner) => p.comments.filter((c) => c.kind === 'comment');

export const NextStep: React.FC<{ p: Partner }> = ({ p }) => {
  if (!p.nextAction) return <span className="pt-none">No next step set</span>;
  const late = nextStepLate(p);
  return <span className={`pt-next ${late ? 'late' : ''}`}>{late ? <AlertTriangle size={12} /> : <ArrowRight size={12} />}<span>{p.nextAction}{p.nextActionDate && <small>{late ? 'was due ' : 'by '}{formatDay(p.nextActionDate)}</small>}</span></span>;
};

export const StageSelect: React.FC<{ p: Partner; onMove: Props['onMove'] }> = ({ p, onMove }) => (
  <select className="pj-move" aria-label={`Move ${p.name} to`} title="Move to" value={p.stage} onChange={(e) => onMove(p, e.target.value as PartnerStage)}>
    {PARTNER_STAGES.map((s) => <option key={s.id} value={s.id}>{s.id}</option>)}
  </select>
);

/** One column per stage. Drag a card, or use its menu. */
export const PartnerBoard: React.FC<Props & { showEnded: boolean }> = ({ partners, onMove, navigate, showEnded }) => {
  const [dragging, setDragging] = useState<Partner | null>(null);
  const [over, setOver] = useState<PartnerStage | null>(null);
  const stages = PARTNER_STAGES.filter((s) => s.id !== 'Ended' || showEnded);
  const target = (s: PartnerStage) => Boolean(dragging && dragging.stage !== s);
  return (
    <div className={`pj-board pt-board ${showEnded ? 'with-ended' : ''}`}>
      {stages.map(({ id, means }) => {
        const list = partners.filter((p) => p.stage === id);
        return (
          <section
            key={id} aria-label={id}
            className={`pj-col pt-${id.toLowerCase()} ${target(id) ? 'can-drop' : ''} ${over === id && target(id) ? 'is-over' : ''}`}
            onDragOver={(e) => { if (target(id)) { e.preventDefault(); if (over !== id) setOver(id); } }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((c) => (c === id ? null : c)); }}
            onDrop={(e) => { e.preventDefault(); if (dragging && target(id)) onMove(dragging, id); setDragging(null); setOver(null); }}
          >
            <header><i aria-hidden="true" /><h3>{id}</h3><span className="tabular-nums">{list.length}</span></header>
            <p className="pt-means">{means}</p>
            {list.map((p) => {
              const open = openRequirements(p);
              const late = open.filter((r) => isPast(r.dueDate)).length;
              const talk = said(p).length;
              return (
                <article
                  key={p.id} draggable
                  className={`pj-task is-movable ${nextStepLate(p) ? 'is-late' : ''} ${dragging?.id === p.id ? 'is-dragging' : ''}`}
                  onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.name); setDragging(p); }}
                  onDragEnd={() => { setDragging(null); setOver(null); }}
                >
                  <div>
                    <button type="button" className="pj-task-title" onClick={() => navigate(`/partner/${p.id}`)}>{p.name}</button>
                    {p.domain && <p className="pt-domain">{p.domain}</p>}
                  </div>
                  {id === 'Ended' ? <span className="pt-none">{p.endedReason || 'No reason written'}</span> : <NextStep p={p} />}
                  <div className="pj-tags">
                    {p.partnershipPriority === 'High' && id !== 'Ended' && <span className="badge badge-yellow">High priority</span>}
                    {open.length > 0 && id !== 'Ended' && <span className={`pj-tag ${late ? 'late' : ''}`} title={open.map((r) => r.title).join('\n')}><Wrench size={12} /> {open.length} open requirement{open.length === 1 ? '' : 's'}</span>}
                    {talk > 0 && <span className="pj-tag" title={said(p)[0].body}><MessageSquare size={12} /> {talk}</span>}
                  </div>
                  <footer>
                    <span className="project-person" title={`${p.ownerName || 'Nobody'} looks after this partner`}><UserAvatar name={p.ownerName} size={22} /><span>{p.ownerName || 'Nobody yet'}</span></span>
                    <StageSelect p={p} onMove={onMove} />
                  </footer>
                </article>
              );
            })}
            {list.length === 0 && <p className="pj-col-empty">Nobody here</p>}
          </section>
        );
      })}
    </div>
  );
};

const Ask: React.FC<{ r: PartnerRequirement }> = ({ r }) => (
  <li className={isPast(r.dueDate) ? 'late' : ''}>{r.title}<small>{REQUIREMENT_KIND[r.kind]}{r.dueDate ? `, ${isPast(r.dueDate) ? 'was due' : 'by'} ${formatDay(r.dueDate)}` : ''}</small></li>
);

export const PartnerTable: React.FC<Props> = ({ partners, onMove, navigate }) => (
  <div className="atlas-card table-scroll">
    <table className="atlas-table pt-table">
      <thead><tr><th>Partner</th><th>Stage</th><th>Requirements and changes</th><th>Next step</th><th>Last comment</th><th>Looked after by</th></tr></thead>
      <tbody>
        {partners.map((p) => {
          const open = p.stage === 'Ended' ? [] : openRequirements(p);
          const last = said(p)[0];
          return (
            <tr key={p.id}>
              <td><button type="button" className="project-link" onClick={() => navigate(`/partner/${p.id}`)}>{p.name}</button>{p.domain && <small>{p.domain}</small>}</td>
              <td><StageSelect p={p} onMove={onMove} /></td>
              <td>{open.length ? <ul className="pt-asks">{open.slice(0, 2).map((r) => <Ask key={r.id} r={r} />)}{open.length > 2 && <li className="more">and {open.length - 2} more</li>}</ul> : <span className="pt-none">{p.stage === 'Ended' ? '–' : 'None open'}</span>}</td>
              <td>{p.stage === 'Ended' ? <span className="pt-none">{p.endedReason || 'Ended'}</span> : <NextStep p={p} />}</td>
              <td>{last ? <span className="pt-last">{last.body}<small>{last.authorName}, {formatDay(last.createdAt)}</small></span> : <span className="pt-none">None yet</span>}</td>
              <td><span className="project-person"><UserAvatar name={p.ownerName} size={22} /><span>{p.ownerName || 'Nobody yet'}</span></span></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);
