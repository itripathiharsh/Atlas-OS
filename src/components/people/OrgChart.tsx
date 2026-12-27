import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Crown, Minus, Plus } from 'lucide-react';
import { Person } from '../../data/atlasData';
import { layoutOrgChart, NODE_HEIGHT } from '../../lib/orgChart';
import { roleName } from '../../lib/pageAccess';
import { UserAvatar } from '../UserAvatar';

const PADDING = 24;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 1.4;
/** Smaller than this and names cannot be read, so the chart scrolls sideways instead. */
const MIN_FIT = 0.72;

interface OrgChartProps {
  people: Person[];
  /** Ids to keep bright while the rest fade, or null when nothing is searched. */
  matches: Set<string> | null;
  meId?: string;
  onOpen: (id: string) => void;
  photoStyle: (id: string) => React.CSSProperties | undefined;
}

export const OrgChart: React.FC<OrgChartProps> = ({ people, matches, meId, onOpen, photoStyle }) => {
  const scroller = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  const [chosenZoom, setChosenZoom] = useState<number | null>(null);
  const [active, setActive] = useState<string | null>(null);

  const { nodes, width, height } = useMemo(() => layoutOrgChart(people), [people]);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.person.id, n])), [nodes]);
  const fit = room && width ? Math.min(1, Math.max(MIN_FIT, (room - PADDING * 2) / width)) : 1;
  const zoom = chosenZoom ?? fit;
  const step = (by: number) => setChosenZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round((zoom + by) * 10) / 10)));

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return undefined;
    const measure = () => setRoom(el.clientWidth);
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, []);

  // Bring the first match, or the top of the company, into the middle.
  const focus = (matches ? nodes.find((n) => matches.has(n.person.id)) : nodes[0])?.x;
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && focus !== undefined) el.scrollLeft = focus * zoom + PADDING - el.clientWidth / 2;
  }, [focus, zoom, room]);

  return (
    <div className="atlas-card org-chart">
      <div className="org-chart-tools">
        <span className="org-chart-hint">A line joins a manager to the people who report to them. Click a person to open their profile.</span>
        <div className="org-chart-zoom">
          <button type="button" className="icon-btn" aria-label="Make smaller" title="Make smaller" disabled={zoom <= MIN_ZOOM} onClick={() => step(-0.1)}><Minus size={14} /></button>
          <span className="tabular-nums" aria-live="polite">{Math.round(zoom * 100)}%</span>
          <button type="button" className="icon-btn" aria-label="Make bigger" title="Make bigger" disabled={zoom >= MAX_ZOOM} onClick={() => step(0.1)}><Plus size={14} /></button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={chosenZoom === null} onClick={() => setChosenZoom(null)}>Fit</button>
        </div>
      </div>

      <div className="org-chart-scroll" ref={scroller}>
        <div className="org-chart-canvas" style={{ width, height, zoom }}>
          <svg width={width} height={height} aria-hidden="true">
            {nodes.map((n) => {
              const boss = n.bossId ? byId.get(n.bossId) : undefined;
              if (!boss) return null;
              const from = boss.y + NODE_HEIGHT;
              const middle = (from + n.y) / 2;
              const lit = active === n.person.id || active === boss.person.id;
              const faded = matches && !(matches.has(n.person.id) && matches.has(boss.person.id));
              return <path key={n.person.id} className={lit ? 'lit' : faded ? 'faded' : undefined} d={`M${boss.x} ${from}V${middle}H${n.x}V${n.y}`} />;
            })}
          </svg>
          {nodes.map(({ person, x, y, reports, bossId }) => (
            <button
              key={person.id}
              type="button"
              className={`org-node${matches && !matches.has(person.id) ? ' faded' : ''}${person.id === meId ? ' me' : ''}`}
              style={{ left: x, top: y }}
              aria-label={`${person.name}, ${person.title || roleName(person.role)}${bossId ? `, reports to ${byId.get(bossId)?.person.name}` : ''}`}
              onClick={() => onOpen(person.id)}
              onMouseEnter={() => setActive(person.id)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(person.id)}
              onBlur={() => setActive(null)}
            >
              <span className="org-node-photo">
                <span className="person-photo" style={photoStyle(person.id)}>
                  <UserAvatar name={person.name} src={person.avatar} size={44} status={person.status} showStatus />
                </span>
                {person.role === 'ceo' && <span className="org-node-crown"><Crown size={11} /></span>}
              </span>
              <strong>{person.name}{person.id === meId && ' (you)'}</strong>
              <span className="org-node-title">{person.title || roleName(person.role)}</span>
              {reports > 0 && <span className="org-node-count">{reports} {reports === 1 ? 'report' : 'reports'}</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
