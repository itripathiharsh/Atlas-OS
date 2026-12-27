import React from 'react';
import { ArrowRight, Check, Clock, X } from 'lucide-react';
import type { WorkflowInstance } from '../services/workflowService';
import { approvalSteps } from '../lib/approvalText';

const WORD = { approved: 'approved', rejected: 'rejected', waiting: 'has it now', next: 'is next', skipped: 'was not needed' } as const;

/** Who has already decided and who has the request now. */
export const ApprovalTrail: React.FC<{ inst: WorkflowInstance; nameOf: (id: string) => string | undefined; me?: string }> = ({ inst, nameOf, me }) => {
  const steps = approvalSteps(inst, (id) => (id && id === me ? 'You' : nameOf(id)));
  if (!steps.length) return null;
  const rejected = steps.find((s) => s.state === 'rejected' && s.comment);
  return (
    <>
      <div className="approval-trail">
        {steps.map((s, i) => (
          <React.Fragment key={i}>
            {i > 0 && <ArrowRight size={11} aria-hidden />}
            <span className={`trail-step ${s.state}`}>
              {s.state === 'approved' ? <Check size={11} /> : s.state === 'rejected' ? <X size={11} /> : <Clock size={11} />}
              {s.who} {s.who === 'You' && s.state === 'waiting' ? 'have it now' : s.who === 'You' && s.state === 'next' ? 'are next' : WORD[s.state]}
            </span>
          </React.Fragment>
        ))}
      </div>
      {rejected && <div style={{ fontSize: '0.8rem', marginTop: 5, color: 'var(--atlas-danger-strong)' }}>“{rejected.comment}”</div>}
    </>
  );
};
