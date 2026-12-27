import React, { Component, ErrorInfo, ReactNode, useEffect, useState } from 'react';
import { AlertCircle, RefreshCw, RotateCcw, WifiOff } from 'lucide-react';
import { atlasIsReachable, isPageLoadError, mayReloadByItself } from '../lib/pageLoad';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  /** When this changes (for example the page address), the error is cleared and the new page is shown. */
  resetKey?: string;
}

interface State {
  error: Error | null;
  failed: boolean;
  showDetails: boolean;
}

const CLEAR: State = { error: null, failed: false, showDetails: false };
const CHECK_EVERY_MS = 3000;

function Card({ icon, title, text, children }: { icon: ReactNode; title: string; text: string; children: ReactNode }) {
  return (
    <div className="page-container">
      <div className="atlas-card card-body page-problem" role="alert">
        <div className="page-problem-icon" aria-hidden="true">{icon}</div>
        <h2>{title}</h2>
        <p>{text}</p>
        {children}
      </div>
    </div>
  );
}

/** Shown when a page could not be downloaded. Opens the page by itself once Atlas answers again. */
function PageNotLoaded() {
  const [checking, setChecking] = useState(false);
  const [reachable, setReachable] = useState(false);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      const ok = await atlasIsReachable();
      if (stopped) return;
      setReachable(ok);
      if (ok) {
        if (mayReloadByItself()) window.location.reload();
        return;
      }
      timer = setTimeout(check, CHECK_EVERY_MS);
    };
    check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  const tryNow = async () => {
    setChecking(true);
    if (await atlasIsReachable()) window.location.reload();
    else setChecking(false);
  };

  return (
    <Card
      icon={<WifiOff size={26} />}
      title={reachable ? 'This page did not load' : 'Atlas is not reachable right now'}
      text={
        reachable
          ? 'Atlas is running, but this page did not load. Please try again.'
          : 'The server is off or your internet dropped. This page will open by itself as soon as Atlas is back.'
      }
    >
      <div className="page-problem-actions">
        <button type="button" className="btn btn-primary btn-sm" onClick={tryNow} disabled={checking}>
          <RefreshCw size={14} />
          <span>{checking ? 'Checking…' : 'Try now'}</span>
        </button>
      </div>
    </Card>
  );
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = CLEAR;

  public static getDerivedStateFromError(error: Error): State {
    return { error, failed: true, showDetails: false };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[Atlas ErrorBoundary] Uncaught UI error:', error, errorInfo);
  }

  public componentDidUpdate(prev: Props) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState(CLEAR);
  }

  public render() {
    const { failed, error, showDetails } = this.state;
    if (!failed) return this.props.children;
    if (isPageLoadError(error)) return <PageNotLoaded />;

    return (
      <Card
        icon={<AlertCircle size={26} />}
        title={this.props.fallbackTitle || 'This page hit a problem'}
        text="Something went wrong while showing this page. The rest of Atlas still works, so you can open another page or try this one again."
      >
        <div className="page-problem-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => this.setState(CLEAR)}>
            <RotateCcw size={14} />
            <span>Try again</span>
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => window.location.reload()}>
            <RefreshCw size={14} />
            <span>Reload page</span>
          </button>
        </div>
        {error && (
          <div className="page-problem-details">
            <button type="button" onClick={() => this.setState({ showDetails: !showDetails })} aria-expanded={showDetails}>
              {showDetails ? 'Hide technical details' : 'Show technical details'}
            </button>
            {showDetails && <pre>{String(error)}</pre>}
          </div>
        )}
      </Card>
    );
  }
}
