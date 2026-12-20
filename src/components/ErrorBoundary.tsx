import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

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
          this computer.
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
