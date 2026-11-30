import React from "react";
import { InfoTooltip } from "@/features/dashboard/components/InfoTooltip";
import {
  AnalyticsEmptyState,
  AnalyticsErrorState,
  AnalyticsLoadingState,
} from "@/features/dashboard/components/AnalyticsStates";
import { cn } from "@/utils/cn";

export interface AnalyticsPanelShellProps {
  title: string;
  icon?: React.ReactNode;
  tooltip?: string;
  tooltipLabel?: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  headline?: React.ReactNode;
  footer?: React.ReactNode;
  loading?: boolean;
  error?: Error | null;
  onRetry?: () => void;
  empty?: boolean;
  emptyMessage?: string;
  className?: string;
  children?: React.ReactNode;
}

export const AnalyticsPanelShell: React.FC<AnalyticsPanelShellProps> = ({
  title,
  icon,
  tooltip,
  tooltipLabel,
  subtitle,
  headerRight,
  headline,
  footer,
  loading = false,
  error = null,
  onRetry,
  empty = false,
  emptyMessage = "No data available for the selected filters.",
  className,
  children,
}) => {
  return (
    <section
      className={cn(
        "rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-card)] p-5 flex flex-col min-h-[380px] h-full",
        className
      )}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.08em] font-semibold text-[var(--greptile-text-primary)]">
            {icon ? (
              <span className="text-[var(--greptile-text-muted)] shrink-0">
                {icon}
              </span>
            ) : null}
            <span className="truncate">{title}</span>
            {tooltip ? (
              <InfoTooltip
                text={tooltip}
                label={tooltipLabel ?? `${title} info`}
              />
            ) : null}
          </h3>
          {subtitle ? (
            <p className="text-xs text-[var(--greptile-text-muted)] mt-1">
              {subtitle}
            </p>
          ) : null}
        </div>
        {headerRight ? (
          <div className="shrink-0 flex items-center gap-2">{headerRight}</div>
        ) : null}
      </div>

      {/* Body */}
      <div className="flex-1 flex flex-col pt-3">
        {loading ? (
          <AnalyticsLoadingState variant="panel" className="flex-1" />
        ) : error ? (
          <AnalyticsErrorState
            message={error.message || "Failed to load panel metrics."}
            onRetry={onRetry}
            className="flex-1"
          />
        ) : empty ? (
          <AnalyticsEmptyState message={emptyMessage} className="flex-1" />
        ) : (
          <>
            {headline ? <div className="mb-3">{headline}</div> : null}
            <div className="flex-1">{children}</div>
          </>
        )}
      </div>

      {/* Footer */}
      {!loading && !error && !empty && footer ? (
        <div className="mt-auto pt-3 border-t border-[var(--greptile-border)]">
          {footer}
        </div>
      ) : null}
    </section>
  );
};
