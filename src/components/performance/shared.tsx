import React from 'react';
import { AlertCircle } from 'lucide-react';

/** Runs a change, reloads the page and says how it went. Resolves to false when it was not saved. */
export type Run = (change: () => Promise<unknown>, done: string) => Promise<boolean>;
export interface PersonOption { id: string; name: string; title?: string; avatar?: string; managerId?: string }

/** Shown inside dialogs too: a message on the page behind an open dialog cannot be seen. */
export const Problem: React.FC<{ text: string | null }> = ({ text }) =>
  text ? <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={15} /></span><span className="list-row-main">{text}</span></div> : null;

export const Section: React.FC<{ title: string; note?: string; action?: React.ReactNode; children: React.ReactNode }> = ({ title, note, action, children }) => (
  <section className="perf-section">
    <div className="perf-section-head">
      <div>
        <h2>{title}</h2>
        {note && <p className="card-sub">{note}</p>}
      </div>
      {action}
    </div>
    {children}
  </section>
);
