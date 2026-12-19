import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BadgeIndianRupee,
  Briefcase,
  CalendarDays,
  Check,
  Clock3,
  FileLock2,
  Fingerprint,
  KeyRound,
  LayoutGrid,
  ListChecks,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
} from 'lucide-react';
import { AtlasLogo } from '../components/AtlasLogo';
import { AtlasLockup } from '../components/AtlasLockup';
import { ByHVT, HVT_SITE } from '../components/ByHVT';
import { financialYear } from '../lib/indiaLocale';
import '../styles/landing.css';

interface Props {
  navigate: (path: string) => void;
  signedIn?: boolean;
}

const IST = 'Asia/Kolkata';

/* ------------------------------------------------------------------ helpers */

/** Counts up once when scrolled into view. */
const Count: React.FC<{ to: number; prefix?: string; suffix?: string; decimals?: number; locale?: string }> = ({
  to, prefix = '', suffix = '', decimals = 0, locale = 'en-IN',
}) => {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fmt = (n: number) => prefix + n.toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + suffix;
    el.textContent = fmt(0);
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const tick = (t: number) => {
        const p = Math.min(1, (t - start) / 1400);
        el.textContent = fmt(to * (1 - Math.pow(1 - p, 4)));
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [to, prefix, suffix, decimals, locale]);
  return <span ref={ref} className="lp-num" />;
};

const SplitWords: React.FC<{ text: string; delay?: number; className?: string }> = ({ text, delay = 0, className }) => (
  <>
    {text.split(' ').map((w, i) => (
      <React.Fragment key={i}>
        {i > 0 && ' '}
        <span className="lp-word">
          <span className={className} style={{ animationDelay: `${delay + i * 0.06}s` }}>{w}</span>
        </span>
      </React.Fragment>
    ))}
  </>
);

/* ------------------------------------------------------------------ data */

const MARQUEE = [
  'Attendance & shifts', 'Leave with state holidays', 'Payroll · PF · PT · TDS', 'Payslips in lakhs & crores',
  'OKRs & appraisals', 'Hiring pipeline', 'Assets', 'Projects & tasks', 'Meetings with Google Meet',
  'Announcements', 'Knowledge base', 'Ask Atlas AI', 'Audit log', 'Role-based access',
];

type RoleKey = 'employee' | 'manager' | 'hr' | 'ceo';
const ROLES: { key: RoleKey; label: string; who: string; line: string; items: { t: string; s: string; tone: string }[]; stat: [string, string] }[] = [
  {
    key: 'employee', label: 'Employee', who: 'Ananya · Pune',
    line: 'Clock in, apply leave, see payslips and goals — without asking HR.',
    items: [
      { t: 'Clocked in 09:12 IST', s: 'Office · Baner', tone: 'green' },
      { t: 'Diwali + 2 days leave', s: 'Sent to Priya for approval', tone: 'amber' },
      { t: 'November payslip ready', s: '₹86,420 credited', tone: 'saffron' },
    ],
    stat: ['14.5', 'days leave left'],
  },
  {
    key: 'manager', label: 'Manager', who: 'Priya · Bengaluru',
    line: 'Approve in one tap, see who is in today, and keep the sprint honest.',
    items: [
      { t: '3 leave requests', s: 'No clash with the release week', tone: 'amber' },
      { t: '7 of 8 in today', s: 'Rohan on WFH', tone: 'green' },
      { t: 'Appraisal cycle · 62%', s: '5 reviews due Friday', tone: 'violet' },
    ],
    stat: ['4 min', 'avg. approval time'],
  },
  {
    key: 'hr', label: 'HR', who: 'Meera · Chennai',
    line: 'Run payroll, holidays, onboarding and policies from one calm desk.',
    items: [
      { t: 'December payroll v3', s: 'PF, PT and TDS computed', tone: 'saffron' },
      { t: '2 joiners on Monday', s: 'Laptops assigned', tone: 'green' },
      { t: 'Holiday list 2027', s: 'Tamil Nadu + national', tone: 'violet' },
    ],
    stat: ['₹48.6 L', 'payroll this month'],
  },
  {
    key: 'ceo', label: 'CEO', who: 'Vikram · Mumbai',
    line: 'The whole company on one screen: people, projects and risks.',
    items: [
      { t: 'Headcount 142', s: '+6 this quarter', tone: 'green' },
      { t: 'DPDP readiness at risk', s: '2 blockers · due 31 Jan', tone: 'red' },
      { t: 'Attrition 3.1%', s: 'Down from 4.4%', tone: 'violet' },
    ],
    stat: ['2 / 3', 'projects on track'],
  },
];

const AI_Q = 'Who is on leave next week in the Bengaluru team?';
const AI_A = ['Two people: Rohan (Mon–Tue, earned leave) and Kavya (Fri, Karnataka Rajyotsava swap).', 'No clash with the 18 Dec release.'];

/* ------------------------------------------------------------------ screen */

export const LandingScreen: React.FC<Props> = ({ navigate, signedIn }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const [role, setRole] = useState<RoleKey>('employee');
  const [roleLocked, setRoleLocked] = useState(false);
  const [typed, setTyped] = useState(0);
  const [indian, setIndian] = useState(true);
  const aiRef = useRef<HTMLDivElement>(null);

  const go = (path: string) => () => {
    window.scrollTo({ top: 0 });
    navigate(path);
  };
  const primary = signedIn ? go('/my-work') : go('/signup');

  // Reveal on scroll
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const els = root.querySelectorAll<HTMLElement>('[data-reveal]');
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('in');
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  // Scroll progress + nav state
  useEffect(() => {
    const onScroll = () => {
      const h = document.documentElement;
      const p = h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight);
      rootRef.current?.style.setProperty('--lp-progress', String(p));
      navRef.current?.classList.toggle('scrolled', h.scrollTop > 24);
      heroRef.current?.style.setProperty('--lp-scroll', String(Math.min(1, h.scrollTop / 700)));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Role tabs auto-advance until the visitor picks one
  useEffect(() => {
    if (roleLocked) return;
    const t = window.setInterval(() => {
      setRole((r) => ROLES[(ROLES.findIndex((x) => x.key === r) + 1) % ROLES.length].key);
    }, 4200);
    return () => window.clearInterval(t);
  }, [roleLocked]);

  // Typewriter for the AI section, started when visible
  useEffect(() => {
    const el = aiRef.current;
    if (!el) return;
    let timer = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      timer = window.setInterval(() => {
        setTyped((n) => {
          if (n >= AI_Q.length + 1) { window.clearInterval(timer); return n; }
          return n + 1;
        });
      }, 34);
    }, { threshold: 0.5 });
    io.observe(el);
    return () => { io.disconnect(); window.clearInterval(timer); };
  }, []);

  // Rupee format toggle
  useEffect(() => {
    const t = window.setInterval(() => setIndian((v) => !v), 2600);
    return () => window.clearInterval(t);
  }, []);

  const onHeroMove = (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    e.currentTarget.style.setProperty('--my', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  };
  const onSpot = (e: React.MouseEvent<HTMLElement>) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>('.lp-spot');
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty('--x', `${e.clientX - r.left}px`);
    card.style.setProperty('--y', `${e.clientY - r.top}px`);
  };

  const active = ROLES.find((r) => r.key === role)!;
  const today = new Intl.DateTimeFormat('en-IN', { timeZone: IST, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  const year = new Date().getFullYear();

  return (
    <div className="lp" ref={rootRef}>
      <div className="lp-progress" aria-hidden />

      {/* NAV */}
      <header className="lp-nav" ref={navRef}>
        <div className="lp-nav-inner">
          <button type="button" className="lp-logo" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Atlas home">
            <AtlasLogo size="md" theme="dark" />
          </button>
          <nav className="lp-links" aria-label="Sections">
            <a href="#product">Product</a>
            <a href="#india">Built for India</a>
            <a href="#roles">For every role</a>
            <a href="#add-ons">Add-ons</a>
            <a href="#security">Security</a>
          </nav>
          <div className="lp-nav-cta">
            {!signedIn && <button type="button" className="lp-btn ghost sm" onClick={go('/login')}>Sign in</button>}
            <button type="button" className="lp-btn primary sm" onClick={primary}>
              {signedIn ? 'Open workspace' : 'Get started'} <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </header>

      {/* HERO */}
      <section className="lp-hero" ref={heroRef} onMouseMove={onHeroMove}>
        <div className="lp-hero-bg" aria-hidden>
          <span className="orb o1" /><span className="orb o2" /><span className="orb o3" />
          <span className="lp-grid" />
          <span className="lp-noise" />
        </div>

        <div className="lp-hero-copy">
          <span className="lp-pill">
            <span className="lp-pill-tag">New</span>
            Leadwise &amp; Recap add-ons are here
            <ArrowRight size={13} />
          </span>
          <h1 className="lp-h1">
            <SplitWords text="The people OS" delay={0.1} />
            <br />
            <SplitWords text="built for how" delay={0.28} />{' '}
            <span className="lp-word"><em style={{ animationDelay: '0.46s' }}>India</em></span>{' '}
            <SplitWords text="works." delay={0.52} />
          </h1>
          <p className="lp-lead">
            Attendance, leave, payroll with PF, PT and TDS, appraisals, hiring and projects — in one calm, fast workspace your whole team will actually open.
          </p>
          <div className="lp-cta-row">
            <button type="button" className="lp-btn primary lg" onClick={primary}>
              {signedIn ? 'Open your workspace' : 'Start with Atlas'} <ArrowRight size={16} />
            </button>
            {!signedIn && (
              <button type="button" className="lp-btn glass lg" onClick={go('/login')}>
                <Sparkles size={15} /> Explore the demo
              </button>
            )}
          </div>
          <div className="lp-hero-meta">
            <span><Check size={13} /> IST &amp; en-IN everywhere</span>
            <span><Check size={13} /> FY April–March</span>
            <span><Check size={13} /> Role-based access</span>
          </div>
        </div>

        {/* product mock */}
        <div className="lp-stage" aria-hidden>
          <div className="lp-app">
            <div className="lp-app-bar"><i /><i /><i /><span>atlas.app / command-centre</span></div>
            <div className="lp-app-body">
              <aside className="lp-app-side">
                <div className="lp-app-brand" />
                {['Command Centre', 'My Work', 'Directory', 'Attendance', 'Leave', 'Payroll', 'Performance', 'Hiring'].map((t, i) => (
                  <div key={t} className={`lp-side-item${i === 0 ? ' on' : ''}`}><span />{t}</div>
                ))}
              </aside>
              <div className="lp-app-main">
                <div className="lp-app-head">
                  <div><small>{today}</small><b>Good morning, Vikram</b></div>
                  <span className="lp-chip-live"><span className="dot" />Live</span>
                </div>
                <div className="lp-kpis">
                  <div><small>In office today</small><b>118 <em>/ 142</em></b><div className="lp-spark s1" /></div>
                  <div><small>Payroll · Dec</small><b>₹48.6 L</b><div className="lp-spark s2" /></div>
                  <div><small>Open roles</small><b>9</b><div className="lp-spark s3" /></div>
                </div>
                <div className="lp-app-split">
                  <div className="lp-chart">
                    <div className="lp-chart-head"><b>Attendance this week</b><small>Mon – Sat</small></div>
                    <div className="lp-bars">
                      {[82, 88, 91, 86, 94, 58].map((h, i) => (
                        <span key={i} style={{ ['--h' as string]: `${h}%`, animationDelay: `${0.9 + i * 0.08}s` } as React.CSSProperties} />
                      ))}
                    </div>
                  </div>
                  <div className="lp-list">
                    <b>Needs you</b>
                    {[
                      ['PN', 'Priya · 3 leave approvals', '#2F6FEB'],
                      ['MI', 'Meera · Payroll v3 ready', '#0E8C83'],
                      ['RK', 'Rohan · Offer letter sign-off', '#D4457A'],
                    ].map(([i, t, c]) => (
                      <div key={i} className="lp-list-row"><span style={{ background: c }}>{i}</span>{t}</div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="lp-float f1">
            <span className="ic green"><Clock3 size={15} /></span>
            <div><b>Meera clocked in</b><small>Chennai · 09:04 IST</small></div>
          </div>
          <div className="lp-float f2">
            <span className="ic saffron"><BadgeIndianRupee size={15} /></span>
            <div><b>₹1,42,860 credited</b><small>Payslip · PF + PT + TDS</small></div>
          </div>
          <div className="lp-float f3">
            <span className="ic violet"><Check size={15} /></span>
            <div><b>Leave approved</b><small>Priya, in 4 min</small></div>
          </div>
        </div>
      </section>

      {/* MARQUEE */}
      <section className="lp-marquee" aria-label="What's inside">
        <div className="lp-marquee-track">
          {[...MARQUEE, ...MARQUEE].map((t, i) => (
            <span key={i}><Sparkles size={12} />{t}</span>
          ))}
        </div>
      </section>

      {/* BENTO */}
      <section className="lp-section" id="product">
        <div className="lp-head" data-reveal>
          <span className="lp-eyebrow">The product</span>
          <h2>Everything your people need. <em>Nothing</em> they don't.</h2>
          <p>Eight modules that share one directory, one calendar and one set of permissions — so nothing is typed twice.</p>
        </div>

        <div className="lp-bento" onMouseMove={onSpot}>
          <article className="lp-card lp-spot b-att" data-reveal style={{ ['--d' as string]: '0s' } as React.CSSProperties}>
            <div className="lp-card-ic"><Fingerprint size={18} /></div>
            <h3>Attendance that just works</h3>
            <p>Clock in from office or home and see who's in, all on IST.</p>
            <div className="viz-ring">
              <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" /><circle cx="60" cy="60" r="50" className="v" /></svg>
              <div><b><Count to={94} suffix="%" /></b><small>present today</small></div>
            </div>
          </article>

          <article className="lp-card lp-spot b-pay" data-reveal style={{ ['--d' as string]: '0.08s' } as React.CSSProperties}>
            <div className="lp-card-ic"><BadgeIndianRupee size={18} /></div>
            <h3>Payroll, the Indian way</h3>
            <p>PF, professional tax and TDS worked out for every payslip, in lakhs and crores.</p>
            <div className="viz-slip">
              <div className="slip-top"><small>Net pay · December</small><b><Count to={142860} prefix="₹" /></b></div>
              {[['Basic + HRA', 68, 'var(--lp-saffron)'], ['Special allowance', 22, '#FFB27A'], ['PF (employee)', 6, '#2CC4B8'], ['TDS', 4, '#9B87F5']].map(([l, w, c]) => (
                <div key={l as string} className="slip-row">
                  <span>{l}</span>
                  <i><u style={{ ['--w' as string]: `${w}%`, background: c as string } as React.CSSProperties} /></i>
                </div>
              ))}
            </div>
          </article>

          <article className="lp-card lp-spot b-leave" data-reveal style={{ ['--d' as string]: '0.16s' } as React.CSSProperties}>
            <div className="lp-card-ic"><CalendarDays size={18} /></div>
            <h3>Leave with your state's holidays</h3>
            <p>Gazetted and restricted holidays, clash checks and approvals in a tap.</p>
            <div className="viz-cal">
              {Array.from({ length: 28 }, (_, i) => {
                const cls = [24].includes(i) ? 'hol' : [15, 16, 17].includes(i) ? 'lv' : i % 7 === 6 ? 'off' : '';
                return <span key={i} className={cls} style={{ animationDelay: `${i * 0.02}s` }}>{i + 1}</span>;
              })}
              <div className="cal-tag"><span className="hol" />Christmas · 25 Dec</div>
            </div>
          </article>

          <article className="lp-card lp-spot b-perf" data-reveal style={{ ['--d' as string]: '0.04s' } as React.CSSProperties}>
            <div className="lp-card-ic"><Target size={18} /></div>
            <h3>OKRs & appraisals</h3>
            <p>Goals that roll up, review cycles that close on time.</p>
            <div className="viz-okr">
              {[['Ship payroll v3', 82], ['Hire 6 engineers', 50], ['DPDP readiness', 34]].map(([t, v]) => (
                <div key={t as string}><span>{t}</span><i><u style={{ ['--w' as string]: `${v}%` } as React.CSSProperties} /></i><b>{v}%</b></div>
              ))}
            </div>
          </article>

          <article className="lp-card lp-spot b-hire" data-reveal style={{ ['--d' as string]: '0.12s' } as React.CSSProperties}>
            <div className="lp-card-ic"><Briefcase size={18} /></div>
            <h3>Hiring & onboarding</h3>
            <p>From applied to day one, laptop and all.</p>
            <div className="viz-pipe">
              {[['Applied', 48], ['Screen', 21], ['Interview', 9], ['Offer', 3]].map(([s, n], i) => (
                <div key={s as string} style={{ ['--i' as string]: i } as React.CSSProperties}><b>{n}</b><small>{s}</small></div>
              ))}
            </div>
          </article>

          <article className="lp-card lp-spot b-proj" data-reveal style={{ ['--d' as string]: '0.2s' } as React.CSSProperties}>
            <div className="lp-card-ic"><LayoutGrid size={18} /></div>
            <h3>Projects, tasks & meetings</h3>
            <p>Work lives next to the people doing it — with health that's computed, not guessed.</p>
            <div className="viz-tasks">
              {[['Payroll v3 release', 'done'], ['Appraisal forms', 'doing'], ['DPDP data map', 'risk']].map(([t, s]) => (
                <div key={t} className={`task ${s}`}><span />{t}<em>{s === 'done' ? 'Done' : s === 'doing' ? 'In progress' : 'At risk'}</em></div>
              ))}
            </div>
          </article>
        </div>
      </section>

      {/* INDIA */}
      <section className="lp-india" id="india">
        <div className="lp-india-bg" aria-hidden />
        <div className="lp-section">
          <div className="lp-head light" data-reveal>
            <span className="lp-eyebrow">Built for India</span>
            <h2>Not translated. <em>Designed</em> here.</h2>
            <p>Most HR tools bolt India on at the end. Atlas starts from how Indian teams are actually paid, rostered and given leave.</p>
          </div>

          <div className="lp-india-grid">
            <div className="lp-icard" data-reveal style={{ ['--d' as string]: '0s' } as React.CSSProperties}>
              <small>Numbers the way you read them</small>
              <div className="rupee">
                <span className={indian ? 'on' : ''}>₹12,45,000</span>
                <span className={indian ? '' : 'on'}>₹1,245,000</span>
              </div>
              <div className="rupee-tag">
                <span className={indian ? 'on' : ''}>Lakh · Crore</span>
                <span className={indian ? '' : 'on'}>Million</span>
              </div>
            </div>
            <div className="lp-icard" data-reveal style={{ ['--d' as string]: '0.08s' } as React.CSSProperties}>
              <small>Statutory, already done</small>
              <div className="stat-chips">
                {['PF', 'PT', 'TDS', 'HRA', 'Old & new regime'].map((c, i) => (
                  <span key={c} style={{ animationDelay: `${i * 0.12}s` }}>{c}</span>
                ))}
              </div>
            </div>
            <div className="lp-icard" data-reveal style={{ ['--d' as string]: '0.16s' } as React.CSSProperties}>
              <small>Financial year</small>
              <div className="fy">
                {['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'].map((m, i) => (
                  <span key={m} style={{ animationDelay: `${i * 0.05}s` }}>{m}</span>
                ))}
              </div>
              <b className="fy-label">{financialYear()}</b>
            </div>
            <div className="lp-icard" data-reveal style={{ ['--d' as string]: '0.24s' } as React.CSSProperties}>
              <small>Holidays by state</small>
              <ul className="hols">
                <li><span>14 Jan</span>Pongal <em>Tamil Nadu</em></li>
                <li><span>26 Jan</span>Republic Day <em>National</em></li>
                <li><span>14 Mar</span>Holi <em>Most states</em></li>
                <li><span>01 May</span>Maharashtra Day <em>Maharashtra</em></li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ROLES */}
      <section className="lp-section" id="roles">
        <div className="lp-head" data-reveal>
          <span className="lp-eyebrow">For every role</span>
          <h2>One app. <em>Four</em> very different days.</h2>
          <p>Everyone sees what they need — and only what they're allowed to.</p>
        </div>

        <div className="lp-roles" data-reveal>
          <div className="lp-role-tabs" role="tablist" aria-label="Roles">
            {ROLES.map((r) => (
              <button
                key={r.key}
                type="button"
                role="tab"
                aria-selected={role === r.key}
                className={role === r.key ? 'on' : ''}
                onClick={() => { setRole(r.key); setRoleLocked(true); }}
              >
                {r.label}
                {role === r.key && !roleLocked && <span className="lp-role-timer" />}
              </button>
            ))}
          </div>
          <div className="lp-role-panel" key={role}>
            <div className="lp-role-copy">
              <small>{active.who}</small>
              <h3>{active.line}</h3>
              <div className="lp-role-stat"><b>{active.stat[0]}</b><span>{active.stat[1]}</span></div>
            </div>
            <div className="lp-role-feed">
              {active.items.map((it, i) => (
                <div key={it.t} className={`lp-feed-row t-${it.tone}`} style={{ animationDelay: `${i * 0.09}s` }}>
                  <span className="bullet" />
                  <div><b>{it.t}</b><small>{it.s}</small></div>
                  <ArrowUpRight size={14} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* AI */}
      <section className="lp-section lp-ai-wrap">
        <div className="lp-ai" data-reveal ref={aiRef}>
          <div className="lp-ai-copy">
            <span className="lp-eyebrow">Ask Atlas</span>
            <h2>Ask your company <em>anything</em>.</h2>
            <p>Plain-language questions over the data you're allowed to see. No reports to build, no spreadsheets to merge.</p>
          </div>
          <div className="lp-ai-chat">
            <div className="q">
              <span className="me">VR</span>
              <p>{AI_Q.slice(0, typed)}<i className={typed <= AI_Q.length ? 'caret' : 'caret off'} /></p>
            </div>
            <div className={`a${typed > AI_Q.length ? ' show' : ''}`}>
              <span className="bot"><Sparkles size={14} /></span>
              <div>
                {AI_A.map((l) => <p key={l}>{l}</p>)}
                <div className="a-chips"><span>Rohan · EL</span><span>Kavya · RH swap</span></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ADD-ONS */}
      <section className="lp-section" id="add-ons">
        <div className="lp-head" data-reveal>
          <span className="lp-eyebrow">Premium add-ons</span>
          <h2>Plug in <em>more</em> when you need it.</h2>
          <p>Separate products from the same studio, connected securely on the server — your keys never reach the browser.</p>
        </div>
        <div className="lp-addons" onMouseMove={onSpot}>
          <a className="lp-addon lp-spot" href="https://leadwise-red.vercel.app/" target="_blank" rel="noreferrer" data-reveal>
            <span className="lp-addon-logo"><img src="/add-ons/leadwise-mark.png" alt="" width={34} height={34} /></span>
            <div>
              <h3>Leadwise <span>CRM</span></h3>
              <p>Your partnership pipeline by stage, with today's follow-ups, right inside Atlas.</p>
            </div>
            <ArrowUpRight size={18} className="go" />
          </a>
          <a className="lp-addon lp-spot" href="https://recap-meet.vercel.app/" target="_blank" rel="noreferrer" data-reveal style={{ ['--d' as string]: '0.08s' } as React.CSSProperties}>
            <span className="lp-addon-logo"><img src="/add-ons/recap-mark.png" alt="" width={34} height={34} /></span>
            <div>
              <h3>Recap <span>Meetings</span></h3>
              <p>Record Google Meet calls and get transcripts, summaries and action items.</p>
            </div>
            <ArrowUpRight size={18} className="go" />
          </a>
        </div>
      </section>

      {/* SECURITY */}
      <section className="lp-section" id="security">
        <div className="lp-head" data-reveal>
          <span className="lp-eyebrow">Security</span>
          <h2>Private <em>by default</em>.</h2>
          <p>Salary slips and medical leave are nobody else's business. Atlas is built that way from the database up.</p>
        </div>
        <div className="lp-sec-grid">
          {[
            [ShieldCheck, 'Row-level security', 'Every table is guarded in the database itself, not just hidden in the UI.'],
            [Users, 'Six clear roles', 'Super admin, CEO, HR, manager, employee and intern — each with its own view.'],
            [ScrollText, 'Audit log', 'Sensitive changes are recorded with who, what and when.'],
            [KeyRound, 'Secrets stay server-side', 'Integration keys are encrypted and never sent to the browser.'],
            [FileLock2, 'Private file storage', 'Documents live in locked buckets with signed, short-lived links.'],
            [ListChecks, 'Immutable decisions', 'Approved leave can’t be quietly edited after the fact.'],
          ].map(([Icon, t, d], i) => {
            const I = Icon as typeof ShieldCheck;
            return (
              <div key={t as string} className="lp-sec" data-reveal style={{ ['--d' as string]: `${(i % 3) * 0.07}s` } as React.CSSProperties}>
                <I size={18} />
                <h3>{t as string}</h3>
                <p>{d as string}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* CTA */}
      <section className="lp-cta" data-reveal>
        <div className="lp-cta-glow" aria-hidden />
        <h2>Give your team a <em>calmer</em> Monday.</h2>
        <p>Set up your workspace in minutes. Bring your people, holidays and salary structures — Atlas does the rest.</p>
        <div className="lp-cta-row center">
          <button type="button" className="lp-btn primary lg" onClick={primary}>
            {signedIn ? 'Open your workspace' : 'Get started'} <ArrowRight size={16} />
          </button>
          {!signedIn && <button type="button" className="lp-btn glass lg" onClick={go('/login')}>Sign in</button>}
        </div>
      </section>

      {/* FOOTER */}
      <footer className="lp-footer">
        <div className="lp-footer-top">
          <div className="lp-footer-brand">
            <AtlasLockup height={60} />
            <p>The people OS for Indian teams. Designed and built in Lucknow.</p>
          </div>
          <div className="lp-footer-cols">
            <div>
              <b>Product</b>
              <a href="#product">Modules</a>
              <a href="#india">Built for India</a>
              <a href="#roles">Roles</a>
              <a href="#security">Security</a>
            </div>
            <div>
              <b>Family</b>
              <a href="https://leadwise-red.vercel.app/" target="_blank" rel="noreferrer">Leadwise</a>
              <a href="https://recap-meet.vercel.app/" target="_blank" rel="noreferrer">Recap</a>
              <a href={HVT_SITE} target="_blank" rel="noreferrer">By HVT</a>
            </div>
            <div>
              <b>Account</b>
              {signedIn ? <button type="button" onClick={go('/my-work')}>Open workspace</button> : (
                <>
                  <button type="button" onClick={go('/login')}>Sign in</button>
                  <button type="button" onClick={go('/signup')}>Create account</button>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="lp-footer-mark" data-reveal>
          <div className="lp-footer-word" aria-hidden>atlas<span className="dot" /></div>
          <div className="lp-footer-made">
            <span>A product by</span>
            <ByHVT height={40} />
          </div>
        </div>
        <div className="lp-footer-bottom">
          <span>© {year} Atlas · A product by HVT</span>
          <span>Made in India · Times in IST</span>
        </div>
      </footer>
    </div>
  );
};

export default LandingScreen;
