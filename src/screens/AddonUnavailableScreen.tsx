import React from 'react';
import { Blocks, Lock } from 'lucide-react';

interface AddonUnavailableScreenProps {
  name: string;
  isAdmin: boolean;
  navigate: (path: string) => void;
}

export const AddonUnavailableScreen: React.FC<AddonUnavailableScreenProps> = ({ name, isAdmin, navigate }) => (
  <div className="page-container">
    <div
      className="atlas-card card-body"
      style={{
        maxWidth: 540,
        margin: '48px auto',
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 12,
        padding: '2.2rem 1.8rem',
      }}
    >
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: 14,
          display: 'grid',
          placeItems: 'center',
          background: 'var(--surface-subtle)',
          border: '1px solid var(--border-subtle)',
          color: 'var(--text-muted)',
        }}
      >
        <Lock size={20} />
      </div>
      <h2 style={{ fontSize: '1.2rem', fontWeight: 600, margin: 0 }}>{name} is not enabled</h2>
      <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.55, maxWidth: 420 }}>
        {isAdmin
          ? `This optional add-on is currently deactivated for your organisation. Existing data is safely preserved and will reappear as soon as you re-enable ${name}.`
          : `An organisation administrator must activate ${name} from the Add-ons page before it can be accessed.`}
      </p>
      <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
        {isAdmin && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/add-ons')}>
            <Blocks size={13} /> Go to Add-ons
          </button>
        )}
        <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/my-work')}>
          Back to My Work
        </button>
      </div>
    </div>
  </div>
);
