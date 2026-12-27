import { flushSync } from 'react-dom';

type Transition = { ready: Promise<void>; finished: Promise<void>; updateCallbackDone: Promise<void> };

/** Runs a DOM update inside a View Transition when the browser supports it. `done` runs once everything has settled. */
export function withViewTransition(update: () => void, done: () => void = () => {}): void {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => Transition };
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!doc.startViewTransition || reduce || document.visibilityState !== 'visible') {
    update();
    done();
    return;
  }
  const t = doc.startViewTransition(() => flushSync(update));
  // A transition can be skipped (hidden tab, rapid navigation); the DOM update still runs, so swallow the rejection.
  const ignore = () => {};
  t.ready.catch(ignore);
  t.updateCallbackDone.catch(ignore);
  t.finished.then(done, done);
}
