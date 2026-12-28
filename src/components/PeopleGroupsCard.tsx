import React from 'react';
import type { PeopleGroup } from '../three/PeopleScene';
import { PeopleStage } from '../three/PeopleStage';
import { PAWN_COLOURS } from '../lib/pawnColours';

/** Leaves the bottom of the picture free for the names. */
const ROOM = { x: 0.03, y: 0.05, w: 0.94, h: 0.74 };

/** Real people as 3D pawns, one block per group. The same numbers are in the list: for screen readers, and on screen when 3D is not available. */
export const PeopleGroupsCard: React.FC<{ title: string; sub?: string; groups: PeopleGroup[]; action?: React.ReactNode }> = ({ title, sub, groups, action }) => {
  if (!groups.some((g) => g.count > 0)) return null;
  return (
    <section className="atlas-card people-card">
      <div className="card-header"><div><h2>{title}</h2>{sub && <p className="card-sub">{sub}</p>}</div>{action}</div>
      <div className="people-card-stage"><PeopleStage formation="groups" groups={groups} focus={ROOM} /></div>
      <ul className="people-card-list">{groups.map((g, i) => <li key={g.label} style={{ '--pawn': g.colour ?? PAWN_COLOURS[i % PAWN_COLOURS.length] } as React.CSSProperties}>{g.label} <strong>{g.count}</strong></li>)}</ul>
    </section>
  );
};
