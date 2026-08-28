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
  CheckCircle2
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { NotificationPreferences, ProfileRow } from '../types/database';

interface SystemScreensProps {
  type: 'settings' | '404' | 'denied' | 'error' | 'pending';
  navigate: (path: string) => void;
}

const AVATAR_PRESETS = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1580489944761-15a19d654956?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=150&auto=format&fit=crop&q=80'
];

export const SystemScreens: React.FC<SystemScreensProps> = ({ type, navigate }) => {
  const { user, updateProfile, signOut } = useAuth();

  // Settings Form State
  const [name, setName] = useState(user?.name || '');
  const [title, setTitle] = useState(user?.title || 'Software Engineer');
  const [phone, setPhone] = useState(user?.phone || '');
  const [workHours, setWorkHours] = useState(user?.work_hours || '09:00 AM – 06:00 PM');
  const [timezone, setTimezone] = useState(user?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  const [location, setLocation] = useState(user?.location || 'Remote');
  const [joinedDate, setJoinedDate] = useState(user?.joined_date || user?.created_at?.split('T')[0] || new Date().toISOString().split('T')[0]);
  const [avatarUrl, setAvatarUrl] = useState(user?.avatar_url || AVATAR_PRESETS[0]);
  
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
      setTitle(user.title || 'Software Engineer');
      setPhone(user.phone || '');
      setWorkHours(user.work_hours || '09:00 AM – 06:00 PM');
      setTimezone(user.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
      setLocation(user.location || 'Remote');
      setJoinedDate(user.joined_date || user.created_at?.split('T')[0] || new Date().toISOString().split('T')[0]);
      if (user.avatar_url) setAvatarUrl(user.avatar_url);
      if (user.notification_preferences) setNotifications(user.notification_preferences);
    }
  }, [user]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        alert('Please choose an image under 2MB.');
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
      title: title.trim() || 'Software Engineer',
      phone: phone.trim(),
      work_hours: workHours.trim(),
      timezone: timezone.trim(),
      location: location.trim(),
      joined_date: joinedDate,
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
    return (
      <div className="page-container" style={{ paddingBottom: 60 }}>
        {/* Header */}
        <div style={{ marginBottom: 24 }}>
          <h1 style={{ fontSize: 24, marginBottom: 4, color: 'var(--atlas-navy)', fontWeight: 700 }}>
            Employee Profile & Settings
          </h1>
          <p style={{ fontSize: 13.5, color: 'var(--atlas-text-secondary)' }}>
            Manage your personal identity, avatar image, job position, work schedule, and notification alerts.
          </p>
        </div>

        {saveSuccess && (
          <div
            style={{
              padding: '12px 16px',
              borderRadius: 8,
              background: 'rgba(16, 185, 129, 0.1)',
              border: '1px solid rgba(16, 185, 129, 0.3)',
              color: '#065F46',
              marginBottom: 20,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              fontSize: 13.5,
              fontWeight: 600,
              animation: 'fadeIn 150ms ease-out'
            }}
          >
            <CheckCircle2 size={18} color="var(--status-active)" />
            <span>Your profile preferences and work details have been updated successfully.</span>
          </div>
        )}

        {saveError && (
          <div
            style={{
              padding: '12px 16px',
              borderRadius: 8,
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              color: '#991B1B',
              marginBottom: 20,
              fontSize: 13.5
            }}
          >
            {saveError}
          </div>
        )}

        <form onSubmit={handleSaveSettings} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 24, alignItems: 'start' }}>
          {/* Left Column: Personal Identity & Avatar */}
          <div className="atlas-card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
            <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', fontWeight: 700, margin: 0 }}>
              Profile Identity & Avatar
            </h3>

            {/* Avatar Uploader & Presets */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
                <div style={{ position: 'relative' }}>
                  <img
                    src={avatarUrl}
                    alt={name}
                    style={{
                      width: 80,
                      height: 80,
                      borderRadius: '50%',
                      objectFit: 'cover',
                      border: '3px solid var(--atlas-yellow)',
                      boxShadow: 'var(--shadow-sm)'
                    }}
                  />
                  <label
                    htmlFor="avatar-upload"
                    style={{
                      position: 'absolute',
                      bottom: 0,
                      right: 0,
                      width: 28,
                      height: 28,
                      borderRadius: '50%',
                      background: 'var(--atlas-navy)',
                      color: 'var(--atlas-white)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                    }}
                    title="Upload new photo"
                  >
                    <Camera size={14} color="#FCA311" />
                  </label>
                  <input
                    id="avatar-upload"
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    style={{ display: 'none' }}
                  />
                </div>

                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)' }}>
                    {name || 'Teammate'}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                    {title || 'Software Engineer'}
                  </div>
                  <label
                    htmlFor="avatar-upload"
                    className="btn btn-outline btn-sm"
                    style={{ gap: 6, display: 'inline-flex', cursor: 'pointer', fontSize: 12, padding: '4px 10px' }}
                  >
                    <Upload size={13} />
                    <span>Upload Image</span>
                  </label>
                </div>
              </div>

              {/* Avatar URL or Preset Selector */}
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                  Quick Avatar Presets
                </label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {AVATAR_PRESETS.map((preset, idx) => (
                    <img
                      key={idx}
                      src={preset}
                      alt=""
                      onClick={() => setAvatarUrl(preset)}
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: '50%',
                        cursor: 'pointer',
                        border: avatarUrl === preset ? '2px solid var(--atlas-yellow)' : '1px solid var(--atlas-grey)',
                        opacity: avatarUrl === preset ? 1 : 0.6,
                        transition: 'all 0.15s'
                      }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                  Custom Image URL
                </label>
                <input
                  type="url"
                  placeholder="https://example.com/avatar.jpg"
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, background: 'var(--atlas-white)', outline: 'none' }}
                />
              </div>
            </div>

            <hr style={{ border: 'none', borderTop: '1px solid var(--atlas-grey)', margin: '4px 0' }} />

            {/* Inputs: Full Name & Position */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                  Full Name <span style={{ color: 'var(--status-danger)' }}>*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Harsh Vardhan Tripathi"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, outline: 'none' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                  Position / Job Title <span style={{ color: 'var(--status-danger)' }}>*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. AI Developer, Backend Engineer, Frontend Architect"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, outline: 'none' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                  Enterprise Email
                </label>
                <input
                  type="email"
                  disabled
                  value={displayEmail}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, background: 'var(--atlas-bg)', color: 'var(--atlas-text-secondary)' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                  Mobile / Phone Number
                </label>
                <input
                  type="tel"
                  placeholder="e.g. +91 98765 43210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, outline: 'none' }}
                />
              </div>
            </div>
          </div>

          {/* Right Column: Work Schedule, Joining Date, & Notifications */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            {/* Work Timings & Organization */}
            <div className="atlas-card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
              <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', fontWeight: 700, margin: 0 }}>
                Work Schedule & Joining Details
              </h3>

              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                  Working Hours / Shift Timings
                </label>
                <input
                  type="text"
                  placeholder="e.g. 09:00 AM – 06:00 PM UTC+5:30 (Flexible)"
                  value={workHours}
                  onChange={(e) => setWorkHours(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, outline: 'none' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                    Primary Timezone
                  </label>
                  <input
                    type="text"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    placeholder="e.g. Asia/Kolkata (UTC+5:30)"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, outline: 'none' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                    Location / Base
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. Remote / Bengaluru"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, outline: 'none' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                  Date of Joining
                </label>
                <input
                  type="date"
                  value={joinedDate}
                  onChange={(e) => setJoinedDate(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, background: 'var(--atlas-white)', outline: 'none' }}
                />
              </div>
            </div>

            {/* Notification Preferences */}
            <div className="atlas-card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
              <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', fontWeight: 700, margin: 0 }}>
                Notification Preferences
              </h3>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {[
                  { id: 'email_alerts' as const, label: 'Email Notifications', desc: 'Receive critical project alerts and executive broadcasts.' },
                  { id: 'task_assigned' as const, label: 'Task Assignment Alerts', desc: 'Get notified immediately when assigned to a task or review.' },
                  { id: 'mention_alerts' as const, label: 'Mention & Tag Alerts', desc: 'Receive alerts when teammates tag you in decisions or discussions.' },
                  { id: 'daily_digest' as const, label: 'Daily Morning Digest', desc: 'Summary of daily priorities, deadlines, and scheduled syncs.' },
                  { id: 'desktop_push' as const, label: 'Desktop Push Notifications', desc: 'In-browser popup alerts for incoming channel messages.' }
                ].map((item) => {
                  const isChecked = !!notifications[item.id];
                  return (
                    <div
                      key={item.id}
                      onClick={() => setNotifications(prev => ({ ...prev, [item.id]: !prev[item.id] }))}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '10px 12px',
                        borderRadius: 6,
                        background: 'var(--atlas-bg)',
                        border: '1px solid var(--atlas-grey)',
                        cursor: 'pointer',
                        userSelect: 'none'
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)' }}>{item.label}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)' }}>{item.desc}</div>
                      </div>

                      {/* Custom Toggle Switch */}
                      <div
                        style={{
                          width: 36,
                          height: 20,
                          borderRadius: 10,
                          background: isChecked ? 'var(--atlas-navy)' : '#CBD5E1',
                          position: 'relative',
                          transition: 'background 0.2s',
                          flexShrink: 0,
                          marginLeft: 12
                        }}
                      >
                        <div
                          style={{
                            width: 16,
                            height: 16,
                            borderRadius: '50%',
                            background: 'var(--atlas-white)',
                            position: 'absolute',
                            top: 2,
                            left: isChecked ? 18 : 2,
                            transition: 'left 0.2s',
                            boxShadow: '0 1px 3px rgba(0,0,0,0.2)'
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => navigate('/my-work')}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={saving}
                style={{ gap: 6, padding: '8px 20px' }}
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                <span>{saving ? 'Saving...' : 'Save Preferences'}</span>
              </button>
            </div>
          </div>
        </form>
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
          background: 'rgba(252, 163, 17, 0.15)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          marginBottom: 20
        }}>
          <Clock size={32} color="#FCA311" />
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
            <span style={{ color: '#FCA311', fontWeight: 600 }}>Awaiting HR Assignment</span>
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
