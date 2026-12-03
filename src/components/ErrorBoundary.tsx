import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('AURA Visual Error caught by ErrorBoundary:', error, errorInfo);
    this.setState({ errorInfo });
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="bg-[#fdfcfb] border border-[#d97706]/40 p-6 flex flex-col items-center justify-center text-center my-4 min-h-[200px]">
          <div className="w-10 h-10 rounded-full bg-[#fef3c7] flex items-center justify-center text-[#d97706] mb-3">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <h4 className="font-serif-cormorant text-xl text-[#1a1a1a] mb-1">
            {this.props.fallbackTitle || 'Visualization Render Error'}
          </h4>
          <p className="text-xs font-mono-space text-[#1a1a1a]/60 max-w-md mb-4">
            {this.state.error?.message || 'An unexpected rendering error occurred in this visual component.'}
          </p>
          <div className="flex items-center space-x-3">
            <button
              onClick={this.handleReset}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-[#1a1a1a] text-[#f8f7f4] text-xs font-mono-space uppercase tracking-wider hover:bg-[#333333] transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Render</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
