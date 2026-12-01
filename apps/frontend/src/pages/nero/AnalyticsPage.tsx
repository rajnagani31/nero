import React, { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { GlobalScopeToolbar } from "@/components/ui/filters/GlobalScopeToolbar";
import {
  AnalyticsEmptyState,
  AnalyticsErrorState,
  AnalyticsLoadingState,
} from "@/features/dashboard/components/AnalyticsStates";
import { MainSummaryBox } from "@/features/dashboard/components/MainSummaryBox";
import { PRsReviewedPanel } from "@/features/dashboard/panels/PRsReviewedPanel";
import { BugsCaughtPanel } from "@/features/dashboard/panels/BugsCaughtPanel";
import { MergeTimePanel } from "@/features/dashboard/panels/MergeTimePanel";
import { TopContributorsPanel } from "@/features/dashboard/panels/TopContributorsPanel";
import { AddressedRatePanel } from "@/features/dashboard/panels/AddressedRatePanel";
import { CommentRatingsPanel } from "@/features/dashboard/panels/CommentRatingsPanel";
import { useAnalyticsData } from "@/hooks/useAnalyticsData";
import { useAnalyticsFilters } from "@/hooks/useAnalyticsFilters";
import { exportAnalyticsCsv } from "@/services/analyticsApi";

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
      <MainSummaryBox
        tab={filters.tab}
        onTabChange={setTab}
        stats={stats}
        loading={statsLoading}
        error={statsError}
        onRetry={retryAnalytics}
      />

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
            filters={filters}
            series={charts.prs_reviewed.series}
            breakdown={charts.prs_reviewed.breakdown}
            prsWithMostComments={charts.prs_reviewed.prs_with_most_comments}
            headlineValue={charts.prs_reviewed.headline_value}
            onRetry={retryAnalytics}
          />
          <BugsCaughtPanel
            filters={filters}
            series={charts.bugs_caught.series}
            breakdown={charts.bugs_caught.breakdown}
            severityBreakdown={
              charts.bugs_caught.severity_breakdown ??
              charts.bugs_caught.severity
            }
            onRetry={retryAnalytics}
          />
          <MergeTimePanel
            filters={filters}
            series={charts.avg_merge_time.series}
            breakdown={charts.avg_merge_time.breakdown}
            periodAverage={charts.avg_merge_time.period_average}
            deltaPct={charts.avg_merge_time.delta_pct}
            onRetry={retryAnalytics}
          />
          <TopContributorsPanel
            series={charts.top_contributors.series}
            breakdown={
              charts.top_contributors.breakdown.length > 0
                ? charts.top_contributors.breakdown
                : (charts.top_contributors.contributors ?? [])
            }
            onRetry={retryAnalytics}
          />
          <AddressedRatePanel
            series={charts.addressed_rate.series}
            breakdown={charts.addressed_rate.breakdown}
            headlinePct={charts.addressed_rate.headline_pct}
            addressedCount={charts.addressed_rate.addressed_count}
            totalCount={charts.addressed_rate.total_count}
            deltaPts={charts.addressed_rate.delta_pts}
            periodAverage={charts.addressed_rate.period_average}
            onRetry={retryAnalytics}
          />
          <CommentRatingsPanel
            data={charts.comment_ratings}
            onRetry={retryAnalytics}
          />
        </div>
      ) : (
        <AnalyticsEmptyState message="No chart metrics available for the selected filters." />
      )}
    </div>
  );
};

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
