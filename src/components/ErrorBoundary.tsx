import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let displayMessage = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; path?: string };
      if (parsed && typeof parsed.error === 'string') {
        displayMessage = parsed.path
          ? `${parsed.error} (${parsed.path})`
          : parsed.error;
      }
    } catch {
      // Keep raw error message if not JSON
    }
    return { hasError: true, message: displayMessage };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#0B0A09] px-6 text-[#F4EFE6]">
          <div className="max-w-lg rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#141210] p-8 text-center">
            <p className="font-mono text-xs tracking-[0.2em] text-[#D4A359] uppercase">
              Archive System Notice
            </p>
            <h1 className="mt-3 font-serif text-3xl text-[#F4EFE6]">
              Unable to load archive view
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#A89F91]">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 cursor-pointer rounded-sm bg-[#D4A359] px-5 py-2.5 text-xs font-semibold text-[#0B0A09] hover:bg-[#E2B46A]"
            >
              Reload Archive
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
