import React, { Component, ReactNode } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../firebase';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  handleSignOutAndReset = async () => {
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let friendlyTitle = 'Something went wrong';
    let friendlyBody = this.state.message;
    try {
      const parsed = JSON.parse(this.state.message) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed && parsed.operationType) {
        friendlyTitle = 'Cloud Sync / Permission Error';
        friendlyBody = `Operation "${parsed.operationType}" on "${parsed.path ?? 'database'}" failed: ${parsed.error ?? 'Insufficient permissions or connection error.'}`;
      }
    } catch {
      // plain text error message
    }

    return (
      <div className="min-h-screen bg-[#f4f6fa] dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm p-6 space-y-4">
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">{friendlyTitle}</h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed break-words">
              {friendlyBody}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={this.handleReload}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 cursor-pointer"
            >
              Reload App
            </button>
            <button
              type="button"
              onClick={this.handleSignOutAndReset}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
            >
              Sign Out &amp; Retry
            </button>
          </div>
        </div>
      </div>
    );
  }
}
