import React from "react";
import { Bug, GitPullRequest } from "lucide-react";
import {
  AnalyticsEmptyState,
  AnalyticsErrorState,
  AnalyticsLoadingState,
} from "@/features/dashboard/components/AnalyticsStates";
import { InfoTooltip } from "@/features/dashboard/components/InfoTooltip";
import type { ApiError } from "@/services/analyticsApi";
import type { AnalyticsStats, AnalyticsTab } from "@/types/analytics";
import { cn } from "@/utils/cn";

interface MainSummaryBoxProps {
  tab: AnalyticsTab;
  onTabChange: (tab: AnalyticsTab) => void;
  stats: AnalyticsStats | null;
  loading: boolean;
  error: ApiError | Error | null;
  onRetry: () => void;
}

interface SummaryMetricItem {
  id: string;
  title: string;
  value: string | number;
  delta?: string | null;
  deltaTone?: "positive" | "neutral" | "negative";
  tooltip: string;
  subtitle: string;
}

function formatRatio(value: number | null | undefined, fallback?: number): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value.toFixed(1);
  }
  if (typeof fallback === "number" && Number.isFinite(fallback)) {
    return fallback.toFixed(1);
  }
  return "—";
}

function resolveDeltaTone(
  delta: string | null | undefined,
  lowerIsBetter = false
): "positive" | "neutral" | "negative" {
  if (!delta) return "neutral";
  const trimmed = delta.trim();
  if (!trimmed || trimmed === "0%" || trimmed === "+0%" || trimmed === "-0%") {
    return "neutral";
  }
  const isNegative = trimmed.startsWith("-");
  const isPositive = trimmed.startsWith("+");
  if (!isNegative && !isPositive) {
    return "neutral";
  }
  if (lowerIsBetter) {
    return isNegative ? "positive" : "negative";
  }
  return isPositive ? "positive" : "negative";
}

function buildPrReviewMetrics(stats: AnalyticsStats): SummaryMetricItem[] {
  const computedAvgReviews =
    stats.total_prs > 0 ? stats.total_reviews / stats.total_prs : undefined;

  return [
    {
      id: "prs-reviewed",
      title: "PRs reviewed",
      value: stats.total_prs,
      delta: stats.prs_delta_pct,
      deltaTone: resolveDeltaTone(stats.prs_delta_pct),
      tooltip: "Unique pull requests reviewed by Nero in this period.",
      subtitle: "Unique PRs reviewed",
    },
    {
      id: "total-reviews",
      title: "Total reviews",
      value: stats.total_reviews,
      delta: stats.reviews_delta_pct,
      deltaTone: resolveDeltaTone(stats.reviews_delta_pct),
      tooltip: "Total review runs completed across all commits and pushes.",
      subtitle: "Completed review runs",
    },
    {
      id: "avg-reviews-per-pr",
      title: "Avg reviews / PR",
      value: formatRatio(stats.avg_reviews_per_pr, computedAvgReviews),
      delta: stats.avg_reviews_delta_pct ?? null,
      deltaTone: resolveDeltaTone(stats.avg_reviews_delta_pct),
      tooltip: "Average number of Nero review runs per reviewed pull request.",
      subtitle: "Review runs per PR",
    },
    {
      id: "median-comments-per-pr",
      title: "Median comments / PR",
      value: formatRatio(stats.median_comments_per_pr),
      delta: stats.median_comments_delta_pct ?? null,
      deltaTone: resolveDeltaTone(stats.median_comments_delta_pct),
      tooltip: "Median review comments posted by Nero per pull request.",
      subtitle: "Median feedback density",
    },
    {
      id: "mean-comments-per-pr",
      title: "Mean comments / PR",
      value: formatRatio(stats.mean_comments_per_pr),
      delta: stats.mean_comments_delta_pct ?? null,
      deltaTone: resolveDeltaTone(stats.mean_comments_delta_pct),
      tooltip: "Mean review comments posted by Nero per pull request.",
      subtitle: "Mean feedback density",
    },
  ];
}

function buildBugSummaryMetrics(stats: AnalyticsStats): SummaryMetricItem[] {
  return [
    {
      id: "bugs-caught",
      title: "# of bugs caught",
      value: stats.bugs_caught,
      delta: stats.bugs_delta_pct ?? `in ${stats.bugs_caught_repos_count} repos`,
      deltaTone: stats.bugs_delta_pct
        ? resolveDeltaTone(stats.bugs_delta_pct)
        : "neutral",
      tooltip: "Unique issues flagged by Nero before merge (excluding Info by default).",
      subtitle: `Across ${stats.bugs_caught_repos_count} repositories`,
    },
    {
      id: "addressed-rate",
      title: "Addressed rate",
      value: `${Math.round(stats.addressed_rate_pct)}%`,
      delta: stats.addressed_rate_delta_pct ?? null,
      deltaTone: resolveDeltaTone(stats.addressed_rate_delta_pct),
      tooltip: "Share of Nero comments resolved by follow-up commits or marked fixed.",
      subtitle: "Feedback acted on",
    },
    {
      id: "avg-merge-time",
      title: "Avg Merge Time",
      value: stats.avg_merge_time_display || "—",
      delta: stats.merge_time_delta_pct,
      deltaTone: resolveDeltaTone(stats.merge_time_delta_pct, true),
      tooltip: "Average turnaround from pull request opened to merged.",
      subtitle: "Open to merge turnaround",
    },
    {
      id: "prs-reviewed-bugs-tab",
      title: "PRs reviewed",
      value: stats.total_prs,
      delta: stats.prs_delta_pct,
      deltaTone: resolveDeltaTone(stats.prs_delta_pct),
      tooltip: "Unique pull requests reviewed by Nero in this period.",
      subtitle: "Scope pull requests",
    },
  ];
}

export const MainSummaryBox: React.FC<MainSummaryBoxProps> = React.memo(
  ({ tab, onTabChange, stats, loading, error, onRetry }) => {
    const showSmallSampleHint =
      Boolean(stats) &&
      (Boolean(stats?.is_small_sample) ||
        (typeof stats?.total_prs === "number" &&
          stats.total_prs > 0 &&
          stats.total_prs < 10));

    const metrics = stats
      ? tab === "bug"
        ? buildBugSummaryMetrics(stats)
        : buildPrReviewMetrics(stats)
      : [];

    return (
      <section
        aria-label="Analytics summary"
        className="rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-card)] overflow-visible"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-[var(--greptile-border)] bg-[var(--greptile-canvas)]">
          <div className="flex items-center gap-1" role="tablist" aria-label="Summary view">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "pr"}
              onClick={() => onTabChange("pr")}
              className={cn(
                "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-none transition-colors cursor-pointer",
                tab === "pr"
                  ? "bg-[var(--greptile-surface-2)] text-[var(--greptile-text-primary)] border border-[var(--greptile-border)]"
                  : "text-[var(--greptile-text-muted)] hover:text-[var(--greptile-text-secondary)] border border-transparent hover:bg-[var(--greptile-card-hover)]"
              )}
            >
              <GitPullRequest className="h-3.5 w-3.5 text-[var(--greptile-text-muted)]" aria-hidden="true" />
              <span>PR Reviews</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "bug"}
              onClick={() => onTabChange("bug")}
              className={cn(
                "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-none transition-colors cursor-pointer",
                tab === "bug"
                  ? "bg-[var(--greptile-surface-2)] text-[var(--greptile-text-primary)] border border-[var(--greptile-border)]"
                  : "text-[var(--greptile-text-muted)] hover:text-[var(--greptile-text-secondary)] border border-transparent hover:bg-[var(--greptile-card-hover)]"
              )}
            >
              <Bug className="h-3.5 w-3.5 text-[var(--greptile-text-muted)]" aria-hidden="true" />
              <span>Bugs Caught</span>
            </button>
          </div>

          {showSmallSampleHint && stats ? (
            <span className="text-[11px] font-mono text-[var(--greptile-text-muted)] px-2 py-0.5 border border-[var(--greptile-border)] bg-[var(--greptile-surface-2)]">
              Based on {stats.total_prs} {stats.total_prs === 1 ? "PR" : "PRs"}
            </span>
          ) : null}
        </div>

        {loading ? (
          <AnalyticsLoadingState variant="summary" />
        ) : error ? (
          <AnalyticsErrorState
            title="Failed to load summary metrics"
            message={error.message}
            onRetry={onRetry}
            className="border-0"
          />
        ) : stats ? (
          <div
            className={cn(
              "grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[var(--greptile-border)]",
              metrics.length === 5 ? "lg:grid-cols-5" : "lg:grid-cols-4"
            )}
          >
            {metrics.map((metric) => (
              <KPIStatCell key={metric.id} metric={metric} />
            ))}
          </div>
        ) : (
          <AnalyticsEmptyState
            message="No summary metrics available for the selected filters."
            className="border-0"
          />
        )}
      </section>
    );
  }
);

MainSummaryBox.displayName = "MainSummaryBox";

const KPIStatCell: React.FC<{ metric: SummaryMetricItem }> = React.memo(
  ({ metric }) => {
    const deltaClassName =
      metric.deltaTone === "positive"
        ? "border-[var(--greptile-delta-border)] bg-[var(--greptile-delta-bg)] text-[var(--greptile-delta-text)]"
        : metric.deltaTone === "negative"
          ? "border-[var(--nero-red)]/30 bg-[var(--nero-red)]/10 text-[var(--nero-red)]"
          : "border-[var(--greptile-border)] bg-[var(--greptile-surface-2)] text-[var(--greptile-text-muted)]";

    return (
      <div className="p-4 space-y-2 hover:bg-[var(--greptile-card-hover)] transition-colors">
        <div className="flex items-center justify-between gap-2 text-[11px] font-mono uppercase tracking-wider text-[var(--greptile-text-muted)]">
          <span className="truncate">{metric.title}</span>
          <InfoTooltip
            text={metric.tooltip}
            label={`${metric.title} info`}
            align="right"
          />
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <div className="text-2xl font-bold font-mono tabular-nums text-[var(--greptile-text-primary)]">
            {metric.value}
          </div>
          {metric.delta ? (
            <span
              className={cn(
                "px-1.5 py-0.5 rounded-[3px] text-[11px] font-mono font-medium border shrink-0",
                deltaClassName
              )}
            >
              {metric.delta}
            </span>
          ) : null}
        </div>
        <p className="text-[11px] text-[var(--greptile-text-muted)] truncate">
          {metric.subtitle}
        </p>
      </div>
    );
  }
);

KPIStatCell.displayName = "KPIStatCell";
