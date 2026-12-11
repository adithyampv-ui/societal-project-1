import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, FileQuestion } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white border border-slate-200 rounded-lg p-7 text-center space-y-4 shadow-sm">
        <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
          <FileQuestion className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <p className="text-xs font-mono-tabular font-semibold text-slate-500">HTTP 404</p>
          <h1 className="text-xl font-bold text-slate-900">Page Not Found</h1>
          <p className="text-sm text-slate-600">
            The requested land acquisition portal route does not exist or has been moved.
          </p>
        </div>
        <div className="flex items-center justify-center gap-3 pt-1">
          <Link
            to="/"
            className="px-4 py-2 text-xs font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800"
          >
            Go to Dashboard
          </Link>
          <Link
            to="/login"
            className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50"
          >
            Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}

export function ServerErrorPage({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white border border-red-200 rounded-lg p-7 text-center space-y-4 shadow-sm">
        <div className="w-12 h-12 rounded-full bg-red-50 text-red-700 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <p className="text-xs font-mono-tabular font-semibold text-red-600">HTTP 500</p>
          <h1 className="text-xl font-bold text-slate-900">Something Went Wrong</h1>
          <p className="text-sm text-slate-600">
            An unexpected application error occurred while rendering this view. No parcel data was modified.
          </p>
        </div>
        <div className="flex items-center justify-center gap-3 pt-1">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="px-4 py-2 text-xs font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800"
            >
              Reload View
            </button>
          )}
          <Link
            to="/"
            className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50"
          >
            Return Home
          </Link>
        </div>
      </div>
    </div>
  );
}

interface BoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Portal UI ErrorBoundary caught error:', error.message, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <ServerErrorPage
          onRetry={() => {
            this.setState({ hasError: false });
            window.location.assign('/');
          }}
        />
      );
    }
    return this.props.children;
  }
}
