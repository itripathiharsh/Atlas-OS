import React, { useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ExtensionLogo, hasBrandLogo } from '../components/extensions/ExtensionLogo';
import { AddonCatalogItem, addonsService } from '../services/addonsService';

interface AddonModuleScreenProps {
  addon: AddonCatalogItem;
  navigate: (path: string) => void;
  onRefresh: () => void;
}

export const AddonModuleScreen: React.FC<AddonModuleScreenProps> = ({ addon, navigate, onRefresh }) => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'super_admin' || user?.role === 'admin';
  const [notes, setNotes] = useState(String(addon.config?.notes || ''));
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const saveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setErr(null);
    try {
      await addonsService.updateConfig(addon.id, { notes });
      setSavedMsg('Module configuration saved to your organisation profile.');
      onRefresh();
    } catch (error: any) {
      setErr(error?.message || 'Could not save configuration.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/add-ons')}>
          <ArrowLeft size={13} /> Back to Add-ons
        </button>
        <div style={{ display: 'flex', gap: 8 }}>
          <span className="health-pill ok"><span className="live-dot" /> Active</span>
          <span className="badge badge-outline">v{addon.version}</span>
          <span className="badge badge-yellow">{addon.availability_status}</span>
        </div>
      </div>

      <section className="atlas-card card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {hasBrandLogo(addon.id) && <ExtensionLogo id={addon.id} />}
          <h1 style={{ fontSize: '1.4rem', margin: 0 }}>{addon.name}</h1>
        </div>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: 0, maxWidth: 720 }}>{addon.description}</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
          {addon.features.map((f) => (
            <span key={f} className="badge badge-outline" style={{ fontSize: '0.73rem', gap: 5 }}>
              <Check size={11} color="var(--kesar-500)" /> {f}
            </span>
          ))}
        </div>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
        <section className="atlas-card card-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontWeight: 600, fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: 6 }}>
            <ShieldCheck size={15} color="var(--kesar-500)" /> Entitlement &amp; Runtime Status
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'grid', gap: 5 }}>
            <div><strong>Organisation activation:</strong> {addon.enabled ? 'Enabled' : 'Disabled'}</div>
            <div><strong>Availability:</strong> {addon.availability_status}</div>
            <div><strong>Entitlement source:</strong> {addon.entitlement_source}</div>
            <div><strong>Subscription status:</strong> {addon.subscription_status}</div>
            <div><strong>Runtime API access:</strong> {addon.runtime_access ? 'Allowed (verified server-side)' : 'Blocked'}</div>
          </div>
        </section>

        <section className="atlas-card card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Organisation Configuration</div>
          {savedMsg && <div className="badge badge-success" style={{ alignSelf: 'flex-start', gap: 4 }}><CheckCircle2 size={12} /> {savedMsg}</div>}
          {err && <div style={{ color: 'var(--status-danger)', fontSize: '0.78rem' }}>{err}</div>}
          <form onSubmit={saveConfig} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label className="atlas-field">
              <span className="atlas-label">Internal rollout notes</span>
              <textarea
                className="atlas-input"
                rows={3}
                disabled={!isAdmin}
                placeholder="Track pilot scope, branch rollout, or owner details…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
            {isAdmin && (
              <div>
                <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                  {saving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Save configuration
                </button>
              </div>
            )}
          </form>
        </section>
      </div>
    </div>
  );
};
