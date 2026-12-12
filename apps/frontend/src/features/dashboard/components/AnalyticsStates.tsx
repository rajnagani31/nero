import React from "react";
import { AlertCircle, Inbox, RotateCcw } from "lucide-react";
import { cn } from "@/utils/cn";

export interface AnalyticsLoadingStateProps {
  variant?: "summary" | "panel" | "toolbar" | "list";
  rows?: number;
  className?: string;
}

export const AnalyticsLoadingState: React.FC<AnalyticsLoadingStateProps> = ({
  variant = "panel",
  rows = 4,
  className,
}) => {
  if (variant === "summary") {
    return (
      <div
        role="status"
        aria-label="Loading summary metrics"
        className={cn(
          "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--greptile-border)]",
          className
        )}
      >
        {[1, 2, 3, 4].map((idx) => (
          <div key={idx} className="p-4 space-y-2.5 animate-pulse">
            <div className="h-3 w-24 rounded-none bg-[var(--greptile-surface-2)]" />
            <div className="h-7 w-20 rounded-none bg-[var(--greptile-surface-2)]" />
            <div className="h-3 w-36 rounded-none bg-[var(--greptile-border-subtle)]" />
          </div>
        ))}
      </div>
    );
  }

  if (variant === "list") {
    return (
      <div
        role="status"
        aria-label="Loading options"
        className={cn("space-y-2 p-2", className)}
      >
        {Array.from({ length: rows }, (_, idx) => (
          <div
            key={idx}
            className="h-6 w-full rounded-none bg-[var(--greptile-surface-2)] animate-pulse"
          />
        ))}
      </div>
    );
  }

  if (variant === "toolbar") {
    return (
      <div
        role="status"
        aria-label="Loading filters"
        className={cn("flex flex-wrap items-center gap-2", className)}
      >
        {[1, 2, 3, 4, 5].map((idx) => (
          <div
            key={idx}
            className="h-9 w-28 rounded-none bg-[var(--greptile-surface-2)] border border-[var(--greptile-border)] animate-pulse"
          />
        ))}
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-label="Loading analytics panel"
      className={cn("space-y-4 animate-pulse", className)}
    >
      <div className="h-6 w-28 rounded-none bg-[var(--greptile-surface-2)]" />
      <div className="h-[190px] w-full rounded-none bg-[var(--greptile-surface-2)]" />
      <div className="space-y-2 pt-3 border-t border-[var(--greptile-border)]">
        <div className="h-3 w-32 rounded-none bg-[var(--greptile-surface-2)]" />
        <div className="h-4 w-full rounded-none bg-[var(--greptile-border-subtle)]" />
        <div className="h-4 w-4/5 rounded-none bg-[var(--greptile-border-subtle)]" />
      </div>
    </div>
  );
};

export interface AnalyticsEmptyStateProps {
  title?: string;
  message: string;
  dashed?: boolean;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export const AnalyticsEmptyState: React.FC<AnalyticsEmptyStateProps> = ({
  title,
  message,
  dashed = false,
  icon,
  action,
  className,
}) => {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center px-4 py-8 rounded-none",
        dashed
          ? "border border-dashed border-[var(--greptile-border)] bg-[var(--greptile-canvas)]"
          : "border border-[var(--greptile-border-subtle)] bg-[var(--greptile-card)]",
        className
      )}
    >
      <div className="text-[var(--greptile-text-faint)] mb-2">
        {icon ?? <Inbox className="h-5 w-5" aria-hidden="true" />}
      </div>
      {title ? (
        <div className="text-xs font-medium text-[var(--greptile-text-secondary)] mb-1">
          {title}
        </div>
      ) : null}
      <p className="text-xs text-[var(--greptile-text-muted)] max-w-sm">
        {message}
      </p>
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
};

export interface AnalyticsErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  compact?: boolean;
  className?: string;
}

export const AnalyticsErrorState: React.FC<AnalyticsErrorStateProps> = ({
  title = "Unable to load data",
  message,
  onRetry,
  compact = false,
  className,
}) => {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center text-center rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-card)]",
        compact ? "px-3 py-4 gap-2" : "px-5 py-8 gap-3",
        className
      )}
    >
      <div className="flex items-center gap-2 text-xs font-medium text-[var(--greptile-text-primary)]">
        <AlertCircle className="h-4 w-4 text-[var(--nero-red)] shrink-0" aria-hidden="true" />
        <span>{title}</span>
      </div>
      <p className="text-xs text-[var(--greptile-text-muted)] max-w-md break-words">
        {message}
      </p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-surface-2)] text-xs font-medium text-[var(--greptile-text-primary)] hover:bg-[var(--greptile-card-hover)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--greptile-text-primary)] transition-colors cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Retry</span>
        </button>
      ) : null}
    </div>
  );
};
