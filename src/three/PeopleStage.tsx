import React, { useEffect, useRef, useState } from 'react';
import type { Focus, Formation, PeopleGroup, PeopleHandle } from './PeopleScene';

/** Where the 3D people stand. Three.js is fetched only when one of these is on the page, after the words are up. */
export const PeopleStage: React.FC<{ formation: Formation; groups?: PeopleGroup[]; focus?: Focus; className?: string }> = ({ formation, groups, focus, className = '' }) => {
  const host = useRef<HTMLDivElement>(null);
  const people = useRef<PeopleHandle | null>(null);
  const latest = useRef({ formation, groups, focus });
  latest.current = { formation, groups, focus };
  const [state, setState] = useState<'loading' | 'ready' | 'flat'>('loading');

  useEffect(() => {
    let gone = false;
    import('./PeopleScene')
      .then(({ createPeople }) => {
        if (gone || !host.current) return;
        people.current = createPeople(host.current, latest.current);
        setState('ready');
      })
      // No WebGL on this machine, or the file did not arrive: a still picture does the job.
      .catch(() => { if (!gone) setState('flat'); });
    return () => { gone = true; people.current?.dispose(); people.current = null; };
  }, []);

  useEffect(() => { people.current?.set({ formation, groups, focus }); }, [formation, groups, focus]);

  return <div ref={host} className={`people-stage is-${state} ${className}`} aria-hidden="true" />;
};
