import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  Lock,
  RefreshCw,
  Home,
  Clock,
  LogOut,
  Camera,
  Upload,
  Check,
  Loader2,
  CheckCircle2,
  Sun,
  Moon,
  Monitor,
  User as UserIcon,
  Briefcase,
  Bell,
  Palette,
  ShieldCheck
} from 'lucide-react';
import { useTheme, Theme } from '../context/ThemeContext';
import { CountUp, ProgressRing } from '../components/motion';
import { getLocalDateString } from '../lib/dateUtils';
import { useAuth } from '../context/AuthContext';
import { SecurityMfaCard } from '../components/settings/SecurityMfaCard';
import { UserAvatar } from '../components/UserAvatar';
import { NotificationPreferences, ProfileRow } from '../types/database';
import { roleName } from '../lib/pageAccess';

interface SystemScreensProps {
  type: 'settings' | '404' | 'denied' | 'error' | 'pending';
  navigate: (path: string) => void;
}

export const SystemScreens: React.FC<SystemScreensProps> = ({ type, navigate }) => {
  const { theme, setTheme } = useTheme();
  const { user, updateProfile, signOut } = useAuth();

  // Settings Form State
  const [name, setName] = useState(user?.name || '');
  const [title, setTitle] = useState(user?.title || 'Team Member');
  const [phone, setPhone] = useState(user?.phone || '');
  const [workHours, setWorkHours] = useState(user?.work_hours || '09:30 AM – 06:30 PM');
  const [timezone, setTimezone] = useState(user?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata');
  const [location, setLocation] = useState(user?.location || 'Remote');
  const [joinedDate, setJoinedDate] = useState(user?.joined_date || user?.created_at?.split('T')[0] || getLocalDateString());
  const [avatarUrl, setAvatarUrl] = useState(user?.avatar_url || '');
  
  const [notifications, setNotifications] = useState<NotificationPreferences>({
    email_alerts: user?.notification_preferences?.email_alerts ?? true,
    task_assigned: user?.notification_preferences?.task_assigned ?? true,
    mention_alerts: user?.notification_preferences?.mention_alerts ?? true,
    daily_digest: user?.notification_preferences?.daily_digest ?? true,
    desktop_push: user?.notification_preferences?.desktop_push ?? false
  });

  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Sync state if user changes
  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setTitle(user.title || 'Team Member');
      setPhone(user.phone || '');
      setWorkHours(user.work_hours || '09:30 AM – 06:30 PM');
      setTimezone(user.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata');
      setLocation(user.location || 'Remote');
      setJoinedDate(user.joined_date || user.created_at?.split('T')[0] || getLocalDateString());
      if (user.avatar_url) setAvatarUrl(user.avatar_url);
      if (user.notification_preferences) setNotifications(user.notification_preferences);
    }
  }, [user]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        setSaveError('Please choose an image under 2 MB.');
        return;
      }
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          setAvatarUrl(event.target.result as string);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveSuccess(false);
    setSaveError(null);

    const updates: Partial<ProfileRow> = {
      name: name.trim() || user?.name || 'Teammate',
      phone: phone.trim(),
      timezone: timezone.trim(),
      location: location.trim(),
      avatar_url: avatarUrl,
      notification_preferences: notifications
    };

    const res = await updateProfile(updates);
    setSaving(false);

    if (res.error) {
      setSaveError(res.error);
    } else {
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 4000);
    }
  };

  const displayName = user?.name || user?.email?.split('@')[0] || 'Teammate';
  const displayEmail = user?.email || '';

  if (type === 'settings') {
    const NOTIFY_ITEMS = [
      { id: 'email_alerts' as const, label: 'Email', desc: 'Leave approvals, payslips and announcements.' },
      { id: 'task_assigned' as const, label: 'New assignments', desc: 'When someone assigns you a task or a review.' },
      { id: 'mention_alerts' as const, label: 'Mentions', desc: 'When a teammate tags you in a decision or comment.' },
      { id: 'daily_digest' as const, label: 'Morning digest', desc: 'Your day at 9:00 AM IST: meetings, deadlines and approvals.' },
      { id: 'desktop_push' as const, label: 'Browser notifications', desc: 'Pop-ups while Atlas is open in a tab.' },
    ];
    const completenessFields = [name.trim(), title.trim(), phone.trim(), workHours.trim(), timezone.trim(), location.trim(), joinedDate, avatarUrl];
    const completeness = Math.round((completenessFields.filter(Boolean).length / completenessFields.length) * 100);
    const TIMEZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'UTC'];
    const tzOptions = TIMEZONES.includes(timezone) ? TIMEZONES : [timezone, ...TIMEZONES];
    const roleLabel = roleName(user?.role);
    const THEMES: { key: Theme; label: string; icon: React.ReactNode }[] = [
      { key: 'light', label: 'Light', icon: <Sun size={16} /> },
      { key: 'dark', label: 'Dark', icon: <Moon size={16} /> },
      { key: 'system', label: 'Match device', icon: <Monitor size={16} /> },
    ];
    const SECTIONS = [
      { id: 'settings-profile', label: 'Profile', icon: <UserIcon size={15} /> },
      { id: 'settings-work', label: 'Work details', icon: <Briefcase size={15} /> },
      { id: 'settings-notifications', label: 'Notifications', icon: <Bell size={15} /> },
      { id: 'settings-appearance', label: 'Appearance', icon: <Palette size={15} /> },
      { id: 'settings-security', label: 'Security & privacy', icon: <ShieldCheck size={15} /> },
    ];

    return (
      <div>
        <section className="hero-band">
          <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 28 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 20, flex: '1 1 420px', minWidth: 0 }}>
              <div style={{ position: 'relative', flexShrink: 0 }}>
                <UserAvatar name={name || displayName} src={avatarUrl} size={84} />
                <label
                  htmlFor="avatar-upload"
                  className="settings-avatar-btn"
                  title="Upload a new photo"
                >
                  <Camera size={14} />
                  <span className="sr-only">Upload a new photo</span>
                </label>
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <span className="badge badge-yellow">Settings</span>
                  <span className="badge" style={{ textTransform: 'capitalize' }}>{roleLabel}</span>
                </div>
                <h1 className="hero-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{name || displayName}</h1>
                <p className="hero-subtitle">{[title, location].filter(Boolean).join(' · ') || 'Add your title and base location'}</p>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <ProgressRing value={completeness} size={112} stroke={9} track="rgba(255,255,255,0.1)">
                <span className="tabular-nums" style={{ display: 'block', fontSize: '1.55rem', fontWeight: 600, letterSpacing: '-0.04em' }}><CountUp value={completeness} />%</span>
                <span style={{ display: 'block', fontSize: '0.68rem', color: 'rgba(255,255,255,0.55)' }}>profile done</span>
              </ProgressRing>
            </div>
          </div>
        </section>

        <div className="page-container" style={{ paddingBottom: 96 }}>
          <div className="settings-layout">
            <nav className="settings-nav" aria-label="Settings sections">
              {SECTIONS.map((s) => (
                <a
                  key={s.id}
                  href={`#${s.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById(s.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                >
                  {s.icon}
                  {s.label}
                </a>
              ))}
            </nav>

            <div className="stack" style={{ gap: 16, minWidth: 0 }}>
              <form onSubmit={handleSaveSettings} className="stack" style={{ gap: 16, minWidth: 0 }}>
              <input id="avatar-upload" type="file" accept="image/*" onChange={handleFileUpload} style={{ display: 'none' }} />

              {saveError && (
                <div role="alert" className="list-row tone-danger">
                  <span className="tone-icon danger"><AlertTriangle size={15} /></span>
                  <span className="list-row-main"><span className="list-row-title" style={{ whiteSpace: 'normal' }}>{saveError}</span></span>
                </div>
              )}

              <section id="settings-profile" className="atlas-card settings-section">
                <div className="card-header">
                  <div>
                    <h2>Profile</h2>
                    <div className="card-sub">How you appear across Atlas, in the directory and on payslips.</div>
                  </div>
                </div>
                <div className="card-body settings-grid">
                  <div className="settings-photo">
                    <UserAvatar name={name || displayName} src={avatarUrl} size={56} />
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <label htmlFor="avatar-upload" className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }}>
                        <Upload size={13} /> Upload photo
                      </label>
                      {avatarUrl && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAvatarUrl('')}>Use initials</button>
                      )}
                    </div>
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>JPG or PNG, under 2 MB.</span>
                  </div>
                  <div>
                    <label htmlFor="settings-full-name" className="atlas-label">Full name</label>
                    <input id="settings-full-name" className="atlas-input" type="text" required placeholder="e.g. Ananya Krishnan" value={name} onChange={(e) => setName(e.target.value)} />
                  </div>
                  <div>
                    <label htmlFor="settings-job-title" className="atlas-label">Job title</label>
                    <input id="settings-job-title" className="atlas-input" type="text" disabled value={title} />
                    <span className="settings-hint"><Lock size={11} /> Managed by HR</span>
                  </div>
                  <div>
                    <label htmlFor="settings-email" className="atlas-label">Work email</label>
                    <input id="settings-email" className="atlas-input" type="email" disabled value={displayEmail} />
                    <span className="settings-hint"><Lock size={11} /> Managed by your admin</span>
                  </div>
                  <div>
                    <label htmlFor="settings-phone" className="atlas-label">Mobile</label>
                    <input id="settings-phone" className="atlas-input" type="tel" inputMode="tel" placeholder="+91 98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} />
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label htmlFor="settings-avatar-url" className="atlas-label">Photo URL (optional)</label>
                    <input id="settings-avatar-url" type="url" className="atlas-input" placeholder="https://…" value={avatarUrl.startsWith('data:') ? '' : avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} />
                  </div>
                </div>
              </section>

              <section id="settings-work" className="atlas-card settings-section">
                <div className="card-header">
                  <div>
                    <h2>Work details</h2>
                    <div className="card-sub">Used for attendance, meeting times and your directory card.</div>
                  </div>
                </div>
                <div className="card-body settings-grid">
                  <div>
                    <label htmlFor="settings-work-hours" className="atlas-label">Working hours</label>
                    <input id="settings-work-hours" className="atlas-input" type="text" disabled value={workHours} />
                    <span className="settings-hint"><Lock size={11} /> Managed by HR</span>
                  </div>
                  <div>
                    <label htmlFor="settings-timezone" className="atlas-label">Time zone</label>
                    <select id="settings-timezone" className="atlas-select" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                      {tzOptions.map((tz) => (
                        <option key={tz} value={tz}>{tz === 'Asia/Kolkata' ? 'India (IST, UTC+5:30)' : tz.replace('_', ' ')}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="settings-location" className="atlas-label">Base location</label>
                    <input id="settings-location" className="atlas-input" type="text" list="settings-cities" placeholder="e.g. Bengaluru" value={location} onChange={(e) => setLocation(e.target.value)} />
                    <datalist id="settings-cities">
                      {['Bengaluru', 'Mumbai', 'New Delhi', 'Gurugram', 'Noida', 'Hyderabad', 'Pune', 'Chennai', 'Kolkata', 'Ahmedabad', 'Jaipur', 'Kochi', 'Remote'].map((c) => <option key={c} value={c} />)}
                    </datalist>
                  </div>
                  <div>
                    <label htmlFor="settings-joined-date" className="atlas-label">Date of joining</label>
                    <input id="settings-joined-date" className="atlas-input" type="date" disabled value={joinedDate} />
                    <span className="settings-hint"><Lock size={11} /> Managed by HR</span>
                  </div>
                </div>
              </section>

              <section id="settings-notifications" className="atlas-card settings-section">
                <div className="card-header">
                  <div>
                    <h2>Notifications</h2>
                    <div className="card-sub">Choose what reaches you outside the inbox.</div>
                  </div>
                </div>
                <div className="card-body" style={{ paddingTop: 4 }}>
                  {NOTIFY_ITEMS.map((item) => {
                    const isChecked = !!notifications[item.id];
                    return (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isChecked}
                        key={item.id}
                        className="settings-switch-row"
                        onClick={() => setNotifications((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
                      >
                        <span style={{ minWidth: 0 }}>
                          <span style={{ display: 'block', fontWeight: 600, fontSize: '0.88rem' }}>{item.label}</span>
                          <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 2 }}>{item.desc}</span>
                        </span>
                        <span className="switch-track" aria-hidden><span className="switch-thumb" /></span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section id="settings-appearance" className="atlas-card settings-section">
                <div className="card-header">
                  <div>
                    <h2>Appearance</h2>
                    <div className="card-sub">Saved on this device. Changes apply right away.</div>
                  </div>
                </div>
                <div className="card-body">
                  <div className="settings-themes" role="radiogroup" aria-label="Theme">
                    {THEMES.map((t) => (
                      <button key={t.key} type="button" role="radio" aria-checked={theme === t.key} className={`settings-theme ${t.key}`} onClick={() => setTheme(t.key)}>
                        <span className="settings-theme-preview" aria-hidden>
                          <span /><span /><span />
                        </span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: '0.84rem' }}>{t.icon}{t.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              <div className="settings-savebar">
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                  {saveSuccess ? (
                    <><CheckCircle2 size={15} style={{ color: 'var(--status-active)' }} /> Saved</>
                  ) : (
                    'Changes to profile, work details and notifications save together.'
                  )}
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/my-work')} disabled={saving}>Cancel</button>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                    {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                    {saving ? 'Saving…' : 'Save changes'}
                  </button>
                </div>
              </div>
              </form>
              <SecurityMfaCard />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (type === 'pending') {
    return (
      <div
        style={{
          minHeight: '80vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          padding: 24
        }}
      >
        <div style={{
          width: 64, height: 64, borderRadius: '50%',
          background: 'color-mix(in oklab, var(--accent-gold-bright) 15%, transparent)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          marginBottom: 20
        }}>
          <Clock size={32} color="var(--accent-gold-bright)" />
        </div>

        <div className="badge badge-yellow" style={{ marginBottom: 12 }}>
          Onboarding Verification Required
        </div>

        <h1 style={{ fontSize: 26, color: 'var(--atlas-navy)', fontWeight: 700, marginBottom: 8 }}>
          Account Pending Admin Approval
        </h1>

        <p style={{ fontSize: 14.5, color: 'var(--atlas-text-secondary)', maxWidth: 520, lineHeight: 1.6, marginBottom: 24 }}>
          Welcome to Atlas, <strong>{displayName}</strong>! Your account has been registered. Before you can access team projects and workspace data, an HR administrator or Super Admin must assign your official department, team, and reporting manager.
        </p>

        <div className="atlas-card" style={{ maxWidth: 440, width: '100%', padding: '16px 20px', textAlign: 'left', marginBottom: 24 }}>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-muted)', marginBottom: 8 }}>
            Registered Details
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
            <span style={{ color: 'var(--atlas-text-secondary)' }}>Name:</span>
            <strong>{displayName}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
            <span style={{ color: 'var(--atlas-text-secondary)' }}>Email:</span>
            <strong>{displayEmail}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
            <span style={{ color: 'var(--atlas-text-secondary)' }}>Initial Role:</span>
            <span className="badge badge-navy">Employee (Pending)</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
            <span style={{ color: 'var(--atlas-text-secondary)' }}>Approval Status:</span>
            <span style={{ color: 'var(--atlas-warning-strong)', fontWeight: 600 }}>Awaiting HR Assignment</span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 12 }}>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => window.location.reload()}
            style={{ gap: 6 }}
          >
            <RefreshCw size={14} />
            <span>Check Approval Status</span>
          </button>
          <button
            className="btn btn-outline btn-sm"
            onClick={() => signOut()}
            style={{ gap: 6 }}
          >
            <LogOut size={14} />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    );
  }

  // Error States (404, Denied, Error)
  return (
    <div
      style={{
        minHeight: '80vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        padding: 24
      }}
    >
      <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'var(--status-danger-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
        {type === 'denied' ? <Lock size={28} color="var(--status-danger)" /> : <AlertTriangle size={28} color="var(--status-danger)" />}
      </div>

      <h1 style={{ fontSize: 28, color: 'var(--atlas-navy)', marginBottom: 8 }}>
        {type === '404' && '404 — Screen Not Found'}
        {type === 'denied' && 'Access Restricted'}
        {type === 'error' && 'System Error Encountered'}
      </h1>

      <p style={{ fontSize: 14, color: 'var(--atlas-text-secondary)', maxWidth: 440, marginBottom: 24 }}>
        {type === '404' && 'The requested Atlas route or document could not be located in this workspace.'}
        {type === 'denied' && 'You do not have sufficient role permissions to view this administrative resource.'}
        {type === 'error' && 'An unexpected condition interrupted state synchronization. Please retry.'}
      </p>

      <div style={{ display: 'flex', gap: 12 }}>
        <button className="btn btn-secondary btn-sm" onClick={() => navigate('/my-work')} style={{ gap: 6 }}>
          <Home size={14} />
          <span>Back to My Work</span>
        </button>
        <button className="btn btn-outline btn-sm" onClick={() => window.location.reload()} style={{ gap: 6 }}>
          <RefreshCw size={14} />
          <span>Refresh Workspace</span>
        </button>
      </div>
    </div>
  );
};
