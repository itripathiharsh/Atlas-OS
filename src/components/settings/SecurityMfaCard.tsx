import React, { useState } from 'react';
import { ShieldCheck, Lock, Check, AlertCircle, Download } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';

export const SecurityMfaCard: React.FC = () => {
  const { user } = useAuth();
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [otp, setOtp] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const enrollMfa = async () => {
    setErr(null); setMsg(null);
    try {
      const mfa = (supabase.auth as any).mfa;
      if (!mfa?.enroll) {
        setErr('MFA enrollment requires a live Supabase Auth project.');
        return;
      }
      const { data, error } = await mfa.enroll({ factorType: 'totp', friendlyName: 'Atlas Authenticator' });
      if (error) throw error;
      setFactorId(data.id);
      setQrSvg(data.totp?.qr_code || null);
      setMsg('Scan the QR code in your authenticator app and enter the 6-digit code.');
    } catch (e: any) {
      setErr(e?.message || 'Failed to enroll MFA');
    }
  };

  const verifyMfa = async () => {
    if (!factorId) return;
    setErr(null); setMsg(null);
    try {
      const mfa = (supabase.auth as any).mfa;
      const { data: challenge, error: cErr } = await mfa.challenge({ factorId });
      if (cErr) throw cErr;
      const { error: vErr } = await mfa.verify({ factorId, challengeId: challenge.id, code: otp.trim() });
      if (vErr) throw vErr;
      setMsg('Two-factor authentication (TOTP) enabled.');
      setQrSvg(null); setOtp('');
    } catch (e: any) {
      setErr(e?.message || 'Invalid verification code');
    }
  };

  const requestDsar = async (requestType: 'export' | 'erasure' | 'correction') => {
    if (!user?.id) return;
    setErr(null); setMsg(null);
    try {
      const { error } = await supabase.from('dsar_requests').insert({ user_id: user.id, request_type: requestType, notes: `Self-service DPDP ${requestType} request` });
      if (error) throw error;
      setMsg(`Privacy ${requestType} request submitted.`);
    } catch (e: any) {
      setErr(e?.message || 'Failed to submit privacy request');
    }
  };

  return (
    <section id="settings-security" className="atlas-card settings-section">
      <div className="card-header">
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={16} /> Security, MFA &amp; DPDP Privacy
          </h2>
          <div className="card-sub">Protect your account with two-factor authentication and submit self-service privacy requests.</div>
        </div>
      </div>
      <div className="card-body stack" style={{ gap: 12 }}>
        {msg && <div role="status" className="list-row"><span className="tone-icon teal"><Check size={14} /></span><span>{msg}</span></div>}
        {err && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={enrollMfa}><Lock size={13} /> Enable TOTP MFA</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => requestDsar('export')}><Download size={13} /> Request My Data Export</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => requestDsar('correction')}>Request Data Correction</button>
        </div>

        {qrSvg && (
          <div className="stack" style={{ maxWidth: 280 }}>
            <img src={qrSvg} alt="MFA QR code" style={{ width: 180, height: 180, borderRadius: 8 }} />
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="atlas-input" placeholder="6-digit code" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value)} />
              <button type="button" className="btn btn-primary btn-sm" onClick={verifyMfa}>Verify</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
