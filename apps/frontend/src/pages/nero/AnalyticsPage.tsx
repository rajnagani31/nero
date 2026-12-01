import React, { useState } from "react";
import { AlertTriangle, Bug, GitPullRequest } from "lucide-react";
import { toast } from "sonner";
import { GlobalScopeToolbar } from "@/components/ui/filters/GlobalScopeToolbar";
import {
  AnalyticsEmptyState,
  AnalyticsErrorState,
  AnalyticsLoadingState,
} from "@/features/dashboard/components/AnalyticsStates";
import { InfoTooltip } from "@/features/dashboard/components/InfoTooltip";
import { PRsReviewedPanel } from "@/features/dashboard/panels/PRsReviewedPanel";
import { BugsCaughtPanel } from "@/features/dashboard/panels/BugsCaughtPanel";
import { MergeTimePanel } from "@/features/dashboard/panels/MergeTimePanel";
import { TopContributorsPanel } from "@/features/dashboard/panels/TopContributorsPanel";
import { AddressedRatePanel } from "@/features/dashboard/panels/AddressedRatePanel";
import { CommentRatingsPanel } from "@/features/dashboard/panels/CommentRatingsPanel";
import { useAnalyticsData } from "@/hooks/useAnalyticsData";
import { useAnalyticsFilters } from "@/hooks/useAnalyticsFilters";
import { exportAnalyticsCsv } from "@/services/analyticsApi";
import { cn } from "@/utils/cn";

export const AnalyticsPage: React.FC = () => {
  const {
    filters,
    customRangeError,
    yearError,
    hasActiveFilters,
    setTeams,
    setRepos,
    setAuthors,
    setPeriod,
    setSpecificYear,
    setCustomRange,
    setGranularity,
    setTab,
    clearFilters,
  } = useAnalyticsFilters();

  const {
    teams,
    repositories,
    repositoriesLoading,
    repositoriesError,
    retryRepositories,
    authors,
    authorsLoading,
    authorsError,
    retryAuthors,
    stats,
    statsLoading,
    statsError,
    charts,
    chartsLoading,
    chartsError,
    retryAnalytics,
  } = useAnalyticsData(filters, { customRangeError, yearError });

  const [isExporting, setIsExporting] = useState(false);

  const handleExport = async () => {
    if (customRangeError || yearError) {
      toast.error(customRangeError ?? yearError ?? "Invalid date filter");
      return;
    }

    try {
      setIsExporting(true);
      await exportAnalyticsCsv(filters);
      toast.success("Analytics CSV exported successfully");
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Failed to export analytics CSV";
      toast.error(message);
    } finally {
      setIsExporting(false);
    }
  };

  const rangeValidationMessage = customRangeError ?? yearError;

  return (
    <div className="space-y-6 animate-fade-in font-sans min-h-full bg-[var(--greptile-canvas)] text-[var(--greptile-text-secondary)]">
      {/* ─── Page Title & Filter Toolbar ──────────────────────────── */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-[var(--greptile-border)] pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--greptile-text-primary)] flex items-center gap-2.5">
            <span>Analytics</span>
            <span className="text-[var(--greptile-text-muted)] font-normal text-base hidden sm:inline">
              — How Nero is reviewing your pull requests
            </span>
          </h1>
          <p className="text-xs text-[var(--greptile-text-muted)] mt-1">
            Review velocity, defect detection rates, and engineering throughput across active repositories.
          </p>
        </div>

        <GlobalScopeToolbar
          filters={filters}
          teams={teams}
          repositories={repositories}
          repositoriesLoading={repositoriesLoading}
          repositoriesError={repositoriesError}
          onRetryRepositories={retryRepositories}
          authors={authors}
          authorsLoading={authorsLoading}
          authorsError={authorsError}
          onRetryAuthors={retryAuthors}
          customRangeError={customRangeError}
          yearError={yearError}
          hasActiveFilters={hasActiveFilters}
          onTeamsChange={setTeams}
          onReposChange={setRepos}
          onAuthorsChange={setAuthors}
          onPeriodChange={setPeriod}
          onYearChange={setSpecificYear}
          onCustomRangeChange={setCustomRange}
          onGranularityChange={setGranularity}
          onClearFilters={clearFilters}
          onExport={handleExport}
          isExporting={isExporting}
        />
      </div>

      {/* ─── Invalid Date Range Banner ────────────────────────────── */}
      {rangeValidationMessage ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 px-4 py-3 rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-card)] text-xs text-[var(--nero-red)]"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{rangeValidationMessage}</span>
          </span>
          <button
            type="button"
            onClick={clearFilters}
            className="px-2.5 py-1 rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-surface-2)] text-[var(--greptile-text-primary)] hover:bg-[var(--greptile-card-hover)] transition-colors cursor-pointer"
          >
            Reset filters
          </button>
        </div>
      ) : null}

      {/* ─── Main Summary Box ─────────────────────────────────────── */}
      <div className="rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-card)] overflow-visible">
        <div className="flex items-center gap-1 px-4 py-2 border-b border-[var(--greptile-border)] bg-[var(--greptile-canvas)]">
          <button
            type="button"
            onClick={() => setTab("pr")}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-none transition-colors cursor-pointer",
              filters.tab === "pr"
                ? "bg-[var(--greptile-surface-2)] text-[var(--greptile-text-primary)] border border-[var(--greptile-border)]"
                : "text-[var(--greptile-text-muted)] hover:text-[var(--greptile-text-secondary)] border border-transparent hover:bg-[var(--greptile-card-hover)]"
            )}
          >
            <GitPullRequest className="h-3.5 w-3.5 text-[var(--greptile-text-muted)]" aria-hidden="true" />
            <span>PR Reviews</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("bug")}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-none transition-colors cursor-pointer",
              filters.tab === "bug"
                ? "bg-[var(--greptile-surface-2)] text-[var(--greptile-text-primary)] border border-[var(--greptile-border)]"
                : "text-[var(--greptile-text-muted)] hover:text-[var(--greptile-text-secondary)] border border-transparent hover:bg-[var(--greptile-card-hover)]"
            )}
          >
            <Bug className="h-3.5 w-3.5 text-[var(--greptile-text-muted)]" aria-hidden="true" />
            <span>Bugs Caught</span>
          </button>
        </div>

        {statsLoading ? (
          <AnalyticsLoadingState variant="summary" />
        ) : statsError ? (
          <AnalyticsErrorState
            title="Failed to load summary metrics"
            message={statsError.message}
            onRetry={retryAnalytics}
            className="border-0"
          />
        ) : stats ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--greptile-border)]">
            <KPIStatCell
              title="Total PRs"
              value={stats.total_prs}
              delta={stats.prs_delta_pct}
              tooltip="Pull requests processed in the selected timeframe"
              subtitle="Pull requests processed in period"
            />
            <KPIStatCell
              title="Total Reviews"
              value={stats.total_reviews}
              delta={stats.reviews_delta_pct}
              tooltip="Autonomous reviews completed by Nero"
              subtitle="Autonomous reviews completed"
            />
            <KPIStatCell
              title="Avg Merge Time"
              value={stats.avg_merge_time_display}
              delta={stats.merge_time_delta_pct}
              tooltip="Average turnaround from PR opened to merged"
              subtitle="PR open to merge turnaround"
            />
            <KPIStatCell
              title="# of bugs caught"
              value={stats.bugs_caught}
              delta={`in ${stats.bugs_caught_repos_count} repos`}
              tooltip="Issues caught before protected branch merge"
              subtitle="Caught before protected branch merge"
            />
          </div>
        ) : (
          <AnalyticsEmptyState
            message="No summary metrics available for the selected filters."
            className="border-0"
          />
        )}
      </div>

      {/* ─── 6 Interactive Chart Panels (Equal 2-Column Grid) ──────── */}
      {chartsLoading ? (
        <ChartSkeletonGrid />
      ) : chartsError ? (
        <AnalyticsErrorState
          title="Failed to load analytics charts"
          message={chartsError.message}
          onRetry={retryAnalytics}
        />
      ) : charts ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 auto-rows-fr">
          <PRsReviewedPanel
            series={charts.prs_reviewed.series}
            breakdown={charts.prs_reviewed.breakdown}
          />
          <BugsCaughtPanel
            series={charts.bugs_caught.series}
            breakdown={charts.bugs_caught.breakdown}
            severityBreakdown={charts.bugs_caught.severity_breakdown}
          />
          <MergeTimePanel
            series={charts.avg_merge_time.series}
            breakdown={charts.avg_merge_time.breakdown}
          />
          <TopContributorsPanel
            series={charts.top_contributors.series}
            breakdown={charts.top_contributors.breakdown}
          />
          <AddressedRatePanel
            series={charts.addressed_rate.series}
            breakdown={charts.addressed_rate.breakdown}
          />
          <CommentRatingsPanel data={charts.comment_ratings} />
        </div>
      ) : (
        <AnalyticsEmptyState message="No chart metrics available for the selected filters." />
      )}
    </div>
  );
};

interface KPIStatCellProps {
  title: string;
  value: string | number;
  delta?: string;
  tooltip: string;
  subtitle: string;
}

const KPIStatCell: React.FC<KPIStatCellProps> = React.memo(
  ({ title, value, delta, tooltip, subtitle }) => {
    return (
      <div className="p-4 space-y-2 hover:bg-[var(--greptile-card-hover)] transition-colors">
        <div className="flex items-center justify-between text-xs font-mono uppercase tracking-wider text-[var(--greptile-text-muted)]">
          <span>{title}</span>
          <InfoTooltip text={tooltip} label={`${title} info`} align="right" />
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <div className="text-2xl font-bold font-mono tabular-nums text-[var(--greptile-text-primary)]">
            {value}
          </div>
          {delta ? (
            <span className="px-1.5 py-0.5 rounded-[3px] text-[11px] font-mono font-medium border border-[var(--greptile-delta-border)] bg-[var(--greptile-delta-bg)] text-[var(--greptile-delta-text)]">
              {delta}
            </span>
          ) : null}
        </div>
        <p className="text-[11px] text-[var(--greptile-text-muted)] truncate">
          {subtitle}
        </p>
      </div>
    );
  }
);
KPIStatCell.displayName = "KPIStatCell";

const ChartSkeletonGrid: React.FC = () => (
  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
    {[1, 2, 3, 4, 5, 6].map((idx) => (
      <div
        key={idx}
        className="rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-card)] p-5 h-[380px]"
      >
        <AnalyticsLoadingState variant="panel" />
      </div>
    ))}
  </div>
);
