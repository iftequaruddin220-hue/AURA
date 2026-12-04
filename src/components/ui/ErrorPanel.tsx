import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from './Button';

export interface ErrorPanelProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  onDismiss?: () => void;
}

export const ErrorPanel: React.FC<ErrorPanelProps> = ({
  title = 'Unable to complete request',
  message,
  onRetry,
  onDismiss,
}) => {
  return (
    <div
      role="alert"
      className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-4 flex items-start justify-between gap-3"
    >
      <div className="flex items-start gap-3 min-w-0">
        <AlertTriangle className="w-4 h-4 text-[#DC2626] mt-0.5 shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#991B1B]">{title}</p>
          <p className="text-xs text-[#B91C1C] mt-0.5 break-words">{message}</p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {onRetry && (
          <Button size="sm" variant="secondary" onClick={onRetry}>
            Retry
          </Button>
        )}
        {onDismiss && (
          <Button size="sm" variant="ghost" onClick={onDismiss}>
            Dismiss
          </Button>
        )}
      </div>
    </div>
  );
};
