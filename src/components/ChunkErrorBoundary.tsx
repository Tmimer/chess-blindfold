import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ChunkErrorBoundaryProps {
  resetKey: string;
  children: ReactNode;
}

interface ChunkErrorBoundaryState {
  hasError: boolean;
}

/** Catch lazy route chunk load failures (offline first visit or stale deploy) with a reload option. */
export class ChunkErrorBoundary extends Component<ChunkErrorBoundaryProps, ChunkErrorBoundaryState> {
  state: ChunkErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ChunkErrorBoundaryState {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: ChunkErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Lazy route failed to load', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="flex flex-col items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-center"
          data-testid="chunk-error-boundary"
        >
          <p className="text-base font-semibold text-zinc-100">This page couldn’t load</p>
          <p className="text-sm text-zinc-400">
            An update was published or you’re offline without this page cached.
          </p>
          <button
            type="button"
            data-testid="chunk-error-reload"
            onClick={() => window.location.reload()}
            className="min-h-12 rounded-xl bg-sky-600 px-5 text-sm font-semibold text-white hover:bg-sky-500"
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
