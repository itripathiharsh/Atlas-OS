import React, { useEffect, useRef, useState } from 'react';
import { AtlasLogo } from '../components/AtlasLogo';
import { ByHVT, HVT_SITE } from '../components/ByHVT';
import { PeopleStage } from '../three/PeopleStage';
import type { Focus, Formation } from '../three/PeopleScene';
import '../styles/landing.css';

interface Props {
  navigate: (path: string) => void;
  signedIn?: boolean;
}

/** The scroll story. In every scene the people the title asks about are the yellow ones. */
const STEPS: { id: Formation; title: string; text: string; key?: [string, string][] }[] = [
  { id: 'today', title: 'Who’s\u00a0in today', text: 'People clock in from the office, from home or on the road. Leave and holidays sit on the same calendar, so nobody has to ask who is away.' },
  { id: 'org', title: 'Who looks after whom', text: 'One directory and one organisation chart. A request goes to the right person for approval because Atlas knows who reports to whom.' },
  {
    id: 'pay', title: 'What everyone takes home', text: 'A payslip shows every line of pay, tax and savings. Each person opens only their own. We check your country’s pay rules with you before the first run.',
    key: [['#FFC20A', 'Take-home'], ['#3A3E47', 'Tax'], ['#B9BDC4', 'Savings']],
  },
  { id: 'hiring', title: 'Who joins next', text: 'With the Hirewise add-on, people move from applied to joined. Their joining tasks, documents and laptop are waiting on day one.' },
];

const ROLES = [
  { key: 'employee', label: 'Employee', line: 'Your tasks, your hours, your leave and your payslip. No need to ask HR.' },
  { key: 'manager', label: 'Manager', line: 'Who is in, who is away, and the requests waiting for your answer.' },
  { key: 'hr', label: 'HR', line: 'Attendance, joiners, leavers, documents and requests for the whole company.' },
  { key: 'ceo', label: 'CEO', line: 'What needs you, which projects are late, and how the company is doing.' },
] as const;

const ADDONS = [
  { name: 'Hirewise', kind: 'Hiring', logo: 'hirewise', text: 'Open roles, candidates, interviews and offers, handed to onboarding when they say yes.' },
  { name: 'Leadwise', kind: 'CRM', logo: 'leadwise', text: 'Your partnership pipeline and today’s follow-ups, inside Atlas.', url: 'https://leadwise-red.vercel.app/' },
  { name: 'Recap', kind: 'Meetings', logo: 'recap', text: 'Records Google Meet calls and gives you the transcript, a summary and the action items.', url: 'https://recap-meet.vercel.app/' },
];

const SECURITY = [
  ['Guarded in the database', 'Each record is protected where it is stored, not just hidden on the screen.'],
  ['Six roles', 'Super admin, CEO, HR, manager, employee and intern each see what their job needs.'],
  ['A record of changes', 'Sensitive changes are logged with who, what and when.'],
  ['Keys stay on the server', 'Keys for connected tools are encrypted and never reach the browser.'],
  ['Private files', 'Documents open through links that expire.'],
  ['Decisions stay decided', 'Approved leave can’t be quietly edited afterwards.'],
];

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const wideScreen = () => window.matchMedia('(min-width: 900px)').matches;

export const LandingScreen: React.FC<Props> = ({ navigate, signedIn }) => {
  const stepsRef = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<Formation>('crowd');
  const [wide, setWide] = useState(wideScreen);
  const [week, setWeek] = useState([true, true, true, true, true, false, false]);
  const [role, setRole] = useState<(typeof ROLES)[number]['key']>('employee');

  const go = (path: string) => () => { window.scrollTo({ top: 0 }); navigate(path); };
  const primary = signedIn ? go('/my-work') : go('/contact');
  const primaryLabel = signedIn ? 'Open workspace' : 'Request access';

  // The step in the middle of the screen decides where the people stand.
  useEffect(() => {
    const steps = stepsRef.current?.querySelectorAll<HTMLElement>('[data-scene]');
    if (!steps) return;
    const io = new IntersectionObserver((entries) => {
      const here = entries.find((e) => e.isIntersecting);
      if (here) setScene((here.target as HTMLElement).dataset.scene as Formation);
    }, { rootMargin: '-50% 0px -50% 0px' });
    steps.forEach((s) => io.observe(s));
    const mq = window.matchMedia('(min-width: 900px)');
    const onSize = () => setWide(mq.matches);
    mq.addEventListener('change', onSize);
    return () => { io.disconnect(); mq.removeEventListener('change', onSize); };
  }, []);

  const focus = React.useMemo<Focus>(() => {
    if (scene === 'crowd') return wide ? { x: 0.24, y: -0.16, w: 1.5, h: 1.8 } : { x: -0.35, y: 0.42, w: 1.7, h: 0.75 };
    return wide ? { x: 0.36, y: 0.03, w: scene === 'pay' ? 0.56 : 0.62, h: 0.94 } : { x: 0.03, y: 0.24, w: scene === 'pay' ? 0.88 : 0.94, h: 0.58 };
  }, [scene, wide]);

  const daysOn = week.filter(Boolean).length;
  const active = ROLES.find((r) => r.key === role)!;

  return (
    <div className="lp">
      <header className="lp-nav">
        <button type="button" className="lp-logo" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Atlas home"><AtlasLogo size="sm" theme="light" /></button>
        <nav aria-label="Sections">
          <a href="#product">Product</a>
          <a href="#your-rules">Your rules</a>
          <a href="#roles">Roles</a>
          <a href="#add-ons">Add-ons</a>
          <a href="#security">Security</a>
        </nav>
        <div className="lp-nav-end">
          {!signedIn && <button type="button" className="lp-btn plain" onClick={go('/login')}>Sign in</button>}
          <button type="button" className="lp-btn" onClick={primary}>{primaryLabel}</button>
        </div>
      </header>

      <main>
        <div className="lp-map" id="product">
          <div className={`lp-map-stage on-${scene}`}><PeopleStage formation={scene} focus={focus} /></div>
          <div className="lp-map-steps" ref={stepsRef}>
            <section className="lp-step hero" data-scene="crowd">
              <div>
                <h1><span>Who’s in, </span><span>who’s off, </span><span>who’s been </span><span>paid.</span></h1>
                <p>Atlas keeps attendance, leave, pay, documents and projects for your whole team in one place.</p>
                <div className="lp-actions">
                  <button type="button" className="lp-btn big" onClick={primary}>{primaryLabel}</button>
                  {!signedIn && <button type="button" className="lp-btn line big" onClick={go('/login')}>Sign in</button>}
                </div>
              </div>
            </section>
            {STEPS.map((s) => (
              <section className="lp-step" data-scene={s.id} key={s.id}>
                <div>
                  <h2>{s.title}</h2>
                  <p>{s.text}</p>
                  {s.key && <ul className="lp-key">{s.key.map(([colour, label]) => <li key={label}><i style={{ background: colour }} />{label}</li>)}</ul>}
                </div>
              </section>
            ))}
          </div>
        </div>

        <div className="lp-sheet">
        <section className="lp-block" id="your-rules">
          <h2>Atlas follows your rules</h2>
          <div className="lp-rules">
            <div>
              <h3>Working week</h3>
              <div>
                <div className="lp-week" role="group" aria-label="Try it: choose the working days">
                  {DAYS.map((d, i) => <button key={d} type="button" aria-pressed={week[i]} onClick={() => setWeek(week.map((on, k) => (k === i ? !on : on)))}>{d}</button>)}
                </div>
                <p>{daysOn ? `A ${daysOn}-day week. ` : 'Nobody works. '}Every other Saturday works too.</p>
              </div>
            </div>
            <div><h3>Holidays</h3><p>Add the days your country and your team take off. Attendance and leave count around them.</p></div>
            <div><h3>Approvals</h3><p>Choose who says yes, and in what order: a team lead first, then a manager, then HR.</p></div>
            <div><h3>Who sees what</h3><p>Pages a person has no use for are not in their menu, and the records behind them stay closed.</p></div>
          </div>
        </section>

        <section className="lp-block" id="roles">
          <h2>The same Atlas, by job</h2>
          <div className="lp-tabs" role="tablist" aria-label="Roles">
            {ROLES.map((r) => <button key={r.key} type="button" role="tab" id={`role-${r.key}`} aria-selected={role === r.key} aria-controls="role-panel" onClick={() => setRole(r.key)}>{r.label}</button>)}
          </div>
          <div id="role-panel" role="tabpanel" aria-labelledby={`role-${role}`}>
            <p className="lp-role-line">{active.line}</p>
            <figure>
              <img src={`/landing/${role}.webp`} width={1440} height={900} alt={`What Atlas shows to: ${active.label}`} loading="lazy" />
              <figcaption>A real screen from Atlas, filled with sample people.</figcaption>
            </figure>
          </div>
        </section>

        <section className="lp-block lp-echo">
          <h2>Or just ask</h2>
          <div>
            <p className="q">“Who is on leave next week in the design team?”</p>
            <p>Atlas Echo answers questions like this in plain words. It reads only what the person asking is already allowed to see.</p>
          </div>
        </section>

        <section className="lp-block" id="add-ons">
          <h2>Add-ons</h2>
          <div className="lp-addons">
            {ADDONS.map((a) => {
              const inside = (
                <>
                  <img src={`/add-ons/${a.logo}-mark.png`} alt="" width={56} height={56} loading="lazy" />
                  <h3>{a.name}<span>{a.kind}</span></h3>
                  <p>{a.text}</p>
                  {a.url && <span className="lp-visit">Visit {a.name}</span>}
                </>
              );
              return a.url ? <a key={a.name} href={a.url} target="_blank" rel="noreferrer">{inside}</a> : <div key={a.name}>{inside}</div>;
            })}
          </div>
        </section>

        <section className="lp-block" id="security">
          <h2>Private from the start</h2>
          <dl className="lp-facts">
            {SECURITY.map(([title, text]) => <div key={title}><dt>{title}</dt><dd>{text}</dd></div>)}
          </dl>
        </section>
        </div>
      </main>

      <footer className="lp-foot">
        <div className="lp-foot-ask">
          <h2>{signedIn ? 'Your workspace is open.' : 'Tell us about your team.'}</h2>
          <div>
            {!signedIn && <p>Atlas is used by agreement. Once it is signed, your workspace is ready for your people.</p>}
            <button type="button" className="lp-btn big" onClick={primary}>{primaryLabel}</button>
          </div>
        </div>
        <div className="lp-foot-links">
          <div className="lp-foot-brand"><AtlasLogo size="md" theme="dark" /><ByHVT height={34} /></div>
          <nav aria-label="Footer">
            <a href="#product">Product</a>
            <a href="#your-rules">Your rules</a>
            <a href="#roles">Roles</a>
            <a href="#security">Security</a>
          </nav>
          <nav aria-label="Other products">
            <a href="https://leadwise-red.vercel.app/" target="_blank" rel="noreferrer">Leadwise</a>
            <a href="https://recap-meet.vercel.app/" target="_blank" rel="noreferrer">Recap</a>
            <a href={HVT_SITE} target="_blank" rel="noreferrer">By HVT</a>
          </nav>
          <nav aria-label="Account and legal">
            {!signedIn && <button type="button" onClick={go('/login')}>Sign in</button>}
            <button type="button" onClick={go('/contact')}>Contact</button>
            <button type="button" onClick={go('/terms')}>Terms of use</button>
          </nav>
        </div>
        <p className="lp-foot-legal">© {new Date().getFullYear()} Harsh Vardhan Tripathi. All rights reserved.</p>
      </footer>
    </div>
  );
};

export default LandingScreen;
