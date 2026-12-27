import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Loader2 } from 'lucide-react';
import { AtlasLogo } from '../components/AtlasLogo';
import { HVT_SITE } from '../components/ByHVT';
import { accessRequestsService, PRODUCTS, TEAM_SIZES, type AccessForm } from '../services/accessRequestsService';
import '../styles/landing.css';

const EMPTY: AccessForm = { name: '', email: '', company: '', country: '', teamSize: '', product: 'Atlas', message: '', understood: false };

const STEPS = [
  ['You write to us', 'Tell us who you are and what your team needs.'],
  ['We reply by email', 'We answer your questions and check that Atlas fits, including the pay and holiday rules of your country.'],
  ['We both sign', 'Your workspace opens once the agreement is signed.'],
];

/** Where people ask to use Atlas. Open to everyone, signed in or not. */
const ContactScreen: React.FC<{ navigate: (path: string) => void; signedIn?: boolean }> = ({ navigate, signedIn }) => {
  const [form, setForm] = useState<AccessForm>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState('');
  const doneRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => { if (sentTo) doneRef.current?.focus(); }, [sentTo]);

  const field = (key: Exclude<keyof AccessForm, 'understood'>) => ({
    id: `contact-${key}`,
    name: key,
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value }),
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await accessRequestsService.send(form);
      setSentTo(form.email.trim());
      setForm(EMPTY);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Your message could not be sent. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="lp">
      <main className="lp-contact">
        <header>
          <button type="button" className="lp-logo" onClick={() => navigate('/welcome')} aria-label="Atlas home"><AtlasLogo size="md" theme="dark" /></button>
          <button type="button" className="lp-btn glass sm" onClick={() => navigate(signedIn ? '/my-work' : '/login')}>{signedIn && <ArrowLeft size={14} />} {signedIn ? 'Back to Atlas' : 'Sign in'}</button>
        </header>

        <div className="lp-contact-grid">
          <div className="lp-contact-copy">
            <h1>Ask for <em>access</em></h1>
            <p className="lead">Atlas and its add-ons are used by agreement only. Tell us about your team and we’ll take it from there.</p>
            <ol>
              {STEPS.map(([title, text]) => <li key={title}><b>{title}</b><span>{text}</span></li>)}
            </ol>
            <p className="note">Joining a company that already uses Atlas? Ask your HR team to invite you.</p>
          </div>

          {sentTo ? (
            <section className="lp-contact-card done">
              <span className="tick"><Check size={22} /></span>
              <h2 ref={doneRef} tabIndex={-1}>Your request has arrived</h2>
              <p>The reply will come to <b>{sentTo}</b>. Until an agreement is signed, please don’t use or share Atlas.</p>
              <div className="row">
                <button type="button" className="lp-btn glass sm" onClick={() => navigate('/welcome')}>Back to the home page</button>
                <button type="button" className="lp-btn ghost sm" onClick={() => setSentTo('')}>Send another</button>
              </div>
            </section>
          ) : (
            <form className="lp-contact-card" onSubmit={submit}>
              <div className="two">
                <label>Your name<input {...field('name')} required minLength={2} maxLength={120} autoComplete="name" /></label>
                <label>Work email<input {...field('email')} type="email" required maxLength={200} autoComplete="email" /></label>
              </div>
              <div className="two">
                <label>Company<input {...field('company')} required maxLength={160} autoComplete="organization" /></label>
                <label>Country<input {...field('country')} required maxLength={80} autoComplete="country-name" /></label>
              </div>
              <div className="two">
                <label>Team size
                  <select {...field('teamSize')} required>
                    <option value="" disabled>Choose one</option>
                    {TEAM_SIZES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
                <label>What would you like to use?
                  <select {...field('product')} required>{PRODUCTS.map((p) => <option key={p}>{p}</option>)}</select>
                </label>
              </div>
              <label>What do you need it for?<textarea {...field('message')} required minLength={10} maxLength={3000} rows={5} /></label>
              <label className="tick-row">
                <input type="checkbox" required checked={form.understood} onChange={(e) => setForm({ ...form, understood: e.target.checked })} />
                <span>I understand that nobody may use or share Atlas before an agreement is signed. <a href="/terms" onClick={(e) => { e.preventDefault(); navigate('/terms'); }}>Read the terms</a></span>
              </label>
              {error && <p className="error" role="alert">{error} You can also write through <a href={HVT_SITE} target="_blank" rel="noreferrer">harshdev.pages.dev</a>.</p>}
              <button type="submit" className="lp-btn primary lg" disabled={busy}>{busy ? <><Loader2 size={16} className="animate-spin" /> Sending</> : <>Send request <ArrowRight size={16} /></>}</button>
              <p className="small">Your details are used only to answer this request.</p>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};

export default ContactScreen;
