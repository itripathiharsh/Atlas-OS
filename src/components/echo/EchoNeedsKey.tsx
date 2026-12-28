import React from 'react';
import { KeyRound } from 'lucide-react';

/** What is saved in the chat when Echo has no key. The card below is drawn in its place. */
export const NEEDS_KEY_TEXT = 'Echo has no API key yet, so it could not answer.';
export const isNeedsKey = (content: string) => content === NEEDS_KEY_TEXT || content.startsWith('### [MOCK AI]');

const JOKES = [
  { title: 'Got an API key for me?', text: 'I am awake and I have had my chai, but nobody has given me an API key. No key, no answers.' },
  { title: 'Still no key. Still on chai.', text: 'Good question. I would love to answer it. My brain is waiting outside for its key.' },
  { title: 'That is cup number three', text: 'You keep asking, I keep sipping. One API key and I will get to work, promise.' },
];

const Robot: React.FC = () => (
  <svg viewBox="0 0 260 150" className="echo-robot" role="img" aria-label="A robot with a cup of chai, holding a sign that says: will think for API key">
    <ellipse cx="130" cy="141" rx="104" ry="6" fill="currentColor" opacity="0.08" />
    <g className="echo-robot-body">
      <path d="M78 26V15" stroke="#8A8A94" strokeWidth="3" strokeLinecap="round" />
      <circle className="echo-robot-bulb" cx="78" cy="11" r="5" fill="#FFCB2D" />
      <rect x="44" y="26" width="68" height="50" rx="16" fill="#E9E7E1" stroke="#C9C6BD" strokeWidth="1.5" />
      <rect x="51" y="34" width="54" height="33" rx="11" fill="#17171B" />
      <g className="echo-robot-eyes" fill="#FFCB2D"><rect x="62" y="43" width="9" height="11" rx="4.5" /><rect x="85" y="43" width="9" height="11" rx="4.5" /></g>
      <path d="M73 61q5-4 10 0" stroke="#FFCB2D" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <rect x="38" y="44" width="7" height="16" rx="3.5" fill="#C9C6BD" /><rect x="111" y="44" width="7" height="16" rx="3.5" fill="#C9C6BD" />
      <rect x="50" y="80" width="56" height="46" rx="14" fill="#E9E7E1" stroke="#C9C6BD" strokeWidth="1.5" />
      <circle cx="78" cy="98" r="6" fill="#17171B" /><path d="M78 98l-4.5 16h9z" fill="#17171B" />
      <rect x="57" y="125" width="15" height="14" rx="5" fill="#C9C6BD" /><rect x="84" y="125" width="15" height="14" rx="5" fill="#C9C6BD" />
      <path d="M52 92Q34 98 36 112" stroke="#C9C6BD" strokeWidth="8" fill="none" strokeLinecap="round" />
      <path d="M104 92q20 4 34 2" stroke="#C9C6BD" strokeWidth="8" fill="none" strokeLinecap="round" />
    </g>
    <g className="echo-robot-steam" stroke="#8A8A94" strokeWidth="2" fill="none" strokeLinecap="round"><path d="M24 98q-4-5 0-10t0-10" /><path d="M33 98q-4-5 0-10t0-10" /></g>
    <path d="M16 104h26l-3.5 21a4 4 0 0 1-4 3.5h-11a4 4 0 0 1-4-3.5z" fill="#F4F2EC" stroke="#C9C6BD" strokeWidth="1.5" /><path d="M17.3 110h23.400l-2.400 13.5a3 3 0 0 1-3 2.500H22.700a3 3 0 0 1-3-2.500z" fill="#C4763A" />
    <rect x="141" y="86" width="6" height="54" rx="3" fill="#A8794A" />
    <g className="echo-robot-sign" fontFamily="inherit" fontWeight="800" textAnchor="middle" fill="#3B2411">
      <path d="M133 27l108-4 4 66-110 5z" fill="#D9A86C" stroke="#A8794A" strokeWidth="2" />
      <text x="189" y="46" fontSize="13">WILL THINK</text><text x="189" y="60" fontSize="10">FOR</text><text x="189" y="79" fontSize="16">API KEY</text>
    </g>
  </svg>
);

/** Shown instead of an answer while the server has no AI key. An admin adds the key in Add-ons, Configure Echo. */
export const EchoNeedsKey: React.FC<{ canFix: boolean; turn: number; onAddKey: () => void }> = ({ canFix, turn, onAddKey }) => {
  const joke = JOKES[turn % JOKES.length];
  return (
    <div className="echo-nokey">
      <Robot />
      <h3>{joke.title}</h3>
      <p>{joke.text}</p>
      {canFix
        ? <button type="button" className="btn btn-primary btn-sm" onClick={onAddKey}><KeyRound size={13} /> Add API key</button>
        : <p className="echo-nokey-ask">Please ask your Atlas admin to add the API key. Tell them the robot said please.</p>}
    </div>
  );
};
