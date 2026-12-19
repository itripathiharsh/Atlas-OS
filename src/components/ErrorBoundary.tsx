import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertCircle, RotateCcw, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
  showDetails: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    showDetails: false
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, showDetails: false };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[Atlas ErrorBoundary] Uncaught UI error:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null, showDetails: false });
  };

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            padding: '32px 24px',
            maxWidth: 600,
            margin: '40px auto',
            background: 'var(--atlas-white)',
            border: '1px solid color-mix(in oklab, var(--status-danger) 30%, transparent)',
            borderRadius: 12,
            boxShadow: 'var(--shadow-md)',
            textAlign: 'center'
          }}
        >
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: '50%',
              background: 'color-mix(in oklab, var(--status-danger) 10%, transparent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px',
              color: 'var(--status-danger)'
            }}
          >
            <AlertCircle size={28} />
          </div>

          <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 8 }}>
            {this.props.fallbackTitle || 'Component Encountered an Issue'}
          </h2>

          <p style={{ fontSize: 13.5, color: 'var(--atlas-text-secondary)', lineHeight: 1.5, marginBottom: 20 }}>
            An unexpected error occurred while rendering this section. You can try resetting the component or refreshing your workspace.
          </p>

          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginBottom: 16 }}>
            <button className="btn btn-outline btn-sm" onClick={this.handleReset} style={{ gap: 6 }}>
              <RotateCcw size={14} />
              <span>Try Again</span>
            </button>
            <button className="btn btn-primary btn-sm" onClick={this.handleReload} style={{ gap: 6 }}>
              <RefreshCw size={14} />
              <span>Reload Page</span>
            </button>
          </div>

          {this.state.error && (
            <div style={{ marginTop: 16, textAlign: 'left' }}>
              <button
                type="button"
                onClick={() => this.setState(s => ({ showDetails: !s.showDetails }))}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--atlas-text-muted)',
                  fontSize: 12,
                  cursor: 'pointer',
                  textDecoration: 'underline'
                }}
              >
                {this.state.showDetails ? 'Hide technical details' : 'Show technical details'}
              </button>
              {this.state.showDetails && (
                <pre
                  style={{
                    background: 'var(--atlas-surface-muted)',
                    padding: 12,
                    borderRadius: 6,
                    fontSize: 11,
                    color: 'var(--status-danger)',
                    overflowX: 'auto',
                    marginTop: 8
                  }}
                >
                  {this.state.error.toString()}
                </pre>
              )}
            </div>
          )}
        </div>
      );
    }

    return this.props.children;
  }
}
