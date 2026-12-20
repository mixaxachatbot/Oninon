import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { recordError } from '../lib/errorLog';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/** Last-resort screen so a render error never leaves an empty window. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Oninon hit an unexpected error', error, info);
    recordError({
      message: error.message || 'React render error',
      stack: [error.stack, info.componentStack].filter(Boolean).join('\n').slice(0, 2000),
      source: 'react',
      page: window.location.hash.replace(/^#\/?/, '') || 'app',
    });
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="error-screen" role="alert">
        <span className="error-icon" aria-hidden="true">
          <AlertTriangle size={24} />
        </span>
        <h1>Something went wrong</h1>
        <p>
          Oninon hit an unexpected error. Your saved scenes and uploads are still on
          this computer. The error was saved: reload, then open the Errors tab to send
          it or ask Oninon Helper.
        </p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => window.location.reload()}
        >
          <RotateCcw size={16} aria-hidden="true" />
          Reload app
        </button>
      </div>
    );
  }
}
