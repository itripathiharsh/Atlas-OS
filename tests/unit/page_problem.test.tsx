import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../../src/components/ErrorBoundary';
import { isPageLoadError, mayReloadByItself } from '../../src/lib/pageLoad';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const Broken = ({ message }: { message: string }): never => {
  throw new Error(message);
};

describe('When a page cannot be shown', () => {
  let host: HTMLDivElement;
  let root: Root;
  const show = (key: string, child: React.ReactNode) =>
    act(async () => root.render(<ErrorBoundary resetKey={key}>{child}</ErrorBoundary>));

  beforeEach(() => {
    sessionStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('opening another page clears the error', async () => {
    await show('/projects', <Broken message="boom" />);
    expect(host.textContent).toContain('This page hit a problem');
    await show('/my-work', <p>My work</p>);
    expect(host.textContent).toBe('My work');
  });

  it('says Atlas is not reachable when the page could not be downloaded', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await show('/projects', <Broken message="Failed to fetch dynamically imported module: http://x/ProjectsScreen.tsx" />);
    expect(host.textContent).toContain('Atlas is not reachable right now');
    expect(host.textContent).not.toContain('technical details');
  });

  it('knows a failed download from a real bug in each browser', () => {
    for (const m of [
      'Failed to fetch dynamically imported module: http://x/a.js',
      'error loading dynamically imported module: http://x/a.js',
      'Importing a module script failed.',
      'Unable to preload CSS for /assets/a.css',
    ]) expect(isPageLoadError(new Error(m))).toBe(true);
    expect(isPageLoadError(new TypeError("Cannot read properties of undefined (reading 'name')"))).toBe(false);
  });

  it('reloads by itself only once in a short time, so it can never loop', () => {
    expect(mayReloadByItself(1_000_000)).toBe(true);
    expect(mayReloadByItself(1_005_000)).toBe(false);
    expect(mayReloadByItself(1_040_000)).toBe(true);
  });
});
