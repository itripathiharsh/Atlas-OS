import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { AtlasLogo } from '../components/AtlasLogo';
import { HVT_SITE } from '../components/ByHVT';
import '../styles/landing.css';

/** Who owns Atlas and what people may do with it. Open to everyone, signed in or not. LICENSE says the same for the code. */
const TermsScreen: React.FC<{ navigate: (path: string) => void; signedIn?: boolean }> = ({ navigate, signedIn }) => (
  <div className="lp">
    <main className="lp-terms">
      <header>
        <button type="button" className="lp-logo" onClick={() => navigate('/welcome')} aria-label="Atlas home"><AtlasLogo size="md" theme="dark" /></button>
        <button type="button" className="lp-btn glass sm" onClick={() => navigate(signedIn ? '/my-work' : '/login')}><ArrowLeft size={14} /> {signedIn ? 'Back to Atlas' : 'Sign in'}</button>
      </header>
      <h1>Terms of use</h1>
      <p className="lead">Atlas belongs to Harsh Vardhan Tripathi. Nobody may use, copy or share it without a signed agreement.</p>

      <h2>Who owns Atlas</h2>
      <p>Atlas, including its code, design, text, name and logo, is owned by Harsh Vardhan Tripathi, who makes it under the name HVT. All rights are reserved.</p>

      <h2>No use without a signed agreement</h2>
      <p>You may use Atlas only after your organisation and Harsh Vardhan Tripathi have both signed a written agreement, and only in the way that agreement allows. Until then, no use is allowed. A link, a login, a demo or a copy of the files is not permission.</p>
      <p>When your organisation has a signed agreement, its people and the people it invites may use Atlas under it for as long as it lasts.</p>

      <h2>No sharing without proper documents</h2>
      <p>Do not share Atlas, its code, its files or a login with anyone unless a document signed by Harsh Vardhan Tripathi says you may. Being shown or sent something does not make it yours. Rights pass to someone else only in a signed document that names those rights.</p>

      <h2>What is not allowed</h2>
      <ul>
        <li>Using Atlas without a signed agreement, or after it has ended.</li>
        <li>Copying the code, the design or the text.</li>
        <li>Selling, renting, sharing or hosting Atlas for anyone else.</li>
        <li>Changing it, or building another product from it.</li>
        <li>Using a login that was given to somebody else.</li>
        <li>Removing a copyright notice or the maker’s name.</li>
      </ul>
      <p>You may look at the public pages and ask for access. Nothing here limits what the law lets you do without permission.</p>

      <section className="warn">
        <h2>If you break these terms</h2>
        <p>Legal action will be taken against you. You will be sued for a court order to stop, and for money to cover the harm done.</p>
        <p>Where the law treats it as a crime, a criminal complaint will be made as well, and you can be charged. Under India’s Copyright Act, 1957, knowingly infringing copyright, or knowingly using an infringing copy of a computer program, can be punished with prison and a fine.</p>
      </section>

      <h2>Your data stays yours</h2>
      <p>What you and your organisation put into Atlas belongs to you, not to the maker of Atlas.</p>

      <h2>Parts made by others</h2>
      <p>Atlas uses open-source software and fonts, and shows some names and logos of other products. Those belong to their owners and keep their own terms.</p>

      <h2>Check before you act</h2>
      <p>Atlas is provided as it is, and it can contain mistakes. Check pay, tax, leave and filing details before you rely on them.</p>

      <h2>Signed agreements and law</h2>
      <p>If your organisation has a signed agreement for Atlas, that agreement applies wherever it differs from this page. Indian law applies to these terms.</p>

      <h2>Asking for access</h2>
      <p>Use the <a href="/contact" onClick={(e) => { e.preventDefault(); navigate('/contact'); }}>contact page</a>, or write to Harsh Vardhan Tripathi through <a href={HVT_SITE} target="_blank" rel="noreferrer">harshdev.pages.dev</a>.</p>

      <footer>
        <span>© 2026 Harsh Vardhan Tripathi. All rights reserved.</span>
        <span>Last updated 27 December 2026</span>
      </footer>
    </main>
  </div>
);

export default TermsScreen;
