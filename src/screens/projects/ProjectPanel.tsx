import React from 'react';
import { AlertCircle } from 'lucide-react';

/** The frame every project tab uses: title, one line of help, an optional button, then the content. */
export const ProjectPanel: React.FC<{ title: string; hint?: string; action?: React.ReactNode; children?: React.ReactNode }> = ({ title, hint, action, children }) => (
  <section className="atlas-card project-panel">
    <header className="project-panel-head">
      <div>
        <h2>{title}</h2>
        {hint && <p>{hint}</p>}
      </div>
      {action}
    </header>
    {children}
  </section>
);

export const ProjectError: React.FC<{ message: string | null; onRetry?: () => void }> = ({ message, onRetry }) =>
  message ? (
    <div role="alert" className="list-row tone-danger" style={{ marginBottom: 12 }}>
      <span className="tone-icon danger"><AlertCircle size={15} /></span>
      <span className="list-row-main" style={{ fontSize: '0.84rem' }}>{message}</span>
      {onRetry && <button type="button" className="btn btn-outline btn-sm" onClick={onRetry}>Try again</button>}
    </div>
  ) : null;

export const ProjectEmpty: React.FC<{ icon: React.ReactNode; title: string; tone?: 'kesar' | 'teal'; action?: React.ReactNode; children?: React.ReactNode }> = ({ icon, title, tone = 'kesar', action, children }) => (
  <div className="pj-empty">
    <span className={`tone-icon ${tone}`}>{icon}</span>
    <div>
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
    {action}
  </div>
);

export const ProjectLoading: React.FC = () => (
  <div className="stack" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 58 }} />)}</div>
);
