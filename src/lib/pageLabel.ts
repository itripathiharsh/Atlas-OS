import { useEffect, useSyncExternalStore } from 'react';

/** The name of the thing on screen (a project, a task, a person), so the top bar shows it instead of its ID. */
let label = '';
const listeners = new Set<() => void>();
const set = (next: string) => {
  label = next;
  listeners.forEach((l) => l());
};

export function usePageLabel(name?: string | null): void {
  useEffect(() => {
    if (!name) return undefined;
    set(name);
    return () => set('');
  }, [name]);
}

export function useCurrentPageLabel(): string {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => label
  );
}
