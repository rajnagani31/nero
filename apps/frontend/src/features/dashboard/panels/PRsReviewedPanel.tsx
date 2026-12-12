import React, { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Check,
  FolderGit2,
  GitPullRequest,
} from "lucide-react";
import { AnalyticsPanelShell } from "@/features/dashboard/components/AnalyticsPanelShell";
import { BarHoverCursor } from "@/features/dashboard/components/BarHoverCursor";
import { PanelDropdown } from "@/features/dashboard/components/PanelDropdown";
import { fetchAnalyticsCharts } from "@/services/analyticsApi";
import type {
  AnalyticsFilterState,
  ChartPoint,
  Kpi1Metric,
  PRCommentLeaderboardItem,
  RepoMetricItem,
} from "@/types/analytics";
import { cn } from "@/utils/cn";

interface PRsReviewedPanelProps {
  filters: AnalyticsFilterState;
  series: ChartPoint[];
  breakdown: RepoMetricItem[];
  prsWithMostComments?: PRCommentLeaderboardItem[];
  headlineValue?: number | null;
  onRetry?: () => void;
}

interface MetricOption {
  value: Kpi1Metric;
  label: string;
  yAxisLabel: string;
  unitLabel: string;
  allowDecimals: boolean;
}

const KPI1_METRIC_OPTIONS: readonly MetricOption[] = [
  {
    value: "prs_reviewed",
    label: "PRs reviewed",
    yAxisLabel: "PRS REVIEWED",
    unitLabel: "PRs",
    allowDecimals: false,
  },
  {
    value: "total_reviews",
    label: "Total reviews",
    yAxisLabel: "TOTAL REVIEWS",
    unitLabel: "reviews",
    allowDecimals: false,
  },
  {
    value: "avg_reviews_per_pr",
    label: "Avg reviews / PR",
    yAxisLabel: "AVG REVIEWS / PR",
    unitLabel: "reviews / PR",
    allowDecimals: true,
  },
  {
    value: "median_comments_per_pr",
    label: "Median comments / PR",
    yAxisLabel: "MEDIAN COMMENTS / PR",
    unitLabel: "comments / PR",
    allowDecimals: true,
  },
  {
    value: "mean_comments_per_pr",
    label: "Mean comments / PR",
    yAxisLabel: "MEAN COMMENTS / PR",
    unitLabel: "comments / PR",
    allowDecimals: true,
  },
] as const;

export const PRsReviewedPanel: React.FC<PRsReviewedPanelProps> = React.memo(
  ({
    filters,
    series,
    breakdown,
    prsWithMostComments,
    headlineValue,
    onRetry,
  }) => {
    const [selectedMetric, setSelectedMetric] =
      useState<Kpi1Metric>("prs_reviewed");
    const [metricData, setMetricData] = useState<{
      series: ChartPoint[];
      breakdown: RepoMetricItem[];
      prsWithMostComments?: PRCommentLeaderboardItem[];
      headlineValue?: number | null;
    } | null>(null);
    const [metricLoading, setMetricLoading] = useState(false);
    const [metricError, setMetricError] = useState<Error | null>(null);
    const [retryToken, setRetryToken] = useState(0);

    useEffect(() => {
      if (selectedMetric === "prs_reviewed") {
        setMetricData(null);
        setMetricError(null);
        setMetricLoading(false);
        return;
      }

      const controller = new AbortController();
      setMetricLoading(true);
      setMetricError(null);

      fetchAnalyticsCharts(
        filters,
        { metric: selectedMetric },
        controller.signal
      )
        .then((charts) => {
          if (controller.signal.aborted) return;
          setMetricData({
            series: charts.prs_reviewed.series,
            breakdown: charts.prs_reviewed.breakdown,
            prsWithMostComments: charts.prs_reviewed.prs_with_most_comments,
            headlineValue: charts.prs_reviewed.headline_value,
          });
          setMetricLoading(false);
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          setMetricError(
            err instanceof Error ? err : new Error("Failed to load metric")
          );
          setMetricLoading(false);
        });

      return () => {
        controller.abort();
      };
    }, [filters, selectedMetric, retryToken]);

    const activeOption = useMemo(
      () =>
        KPI1_METRIC_OPTIONS.find((opt) => opt.value === selectedMetric) ??
        KPI1_METRIC_OPTIONS[0],
      [selectedMetric]
    );

    const activeSeries = useMemo(() => {
      const raw =
        selectedMetric === "prs_reviewed"
          ? Array.isArray(series)
            ? series
            : []
          : metricData?.series ?? [];
      return raw.map((pt) => ({
        ...pt,
        value: typeof pt.value === "number" && Number.isFinite(pt.value) ? pt.value : 0,
      }));
    }, [selectedMetric, series, metricData]);

    const activeBreakdown = useMemo(
      () =>
        selectedMetric === "prs_reviewed"
          ? Array.isArray(breakdown)
            ? breakdown
            : []
          : metricData?.breakdown ?? [],
      [selectedMetric, breakdown, metricData]
    );

    const activePrLeaderboard = useMemo(
      () =>
        selectedMetric === "prs_reviewed"
          ? prsWithMostComments ?? []
          : metricData?.prsWithMostComments ?? prsWithMostComments ?? [],
      [selectedMetric, prsWithMostComments, metricData]
    );

    const resolvedHeadline = useMemo(() => {
      const explicit =
        selectedMetric === "prs_reviewed"
          ? headlineValue
          : metricData?.headlineValue;
      if (typeof explicit === "number" && Number.isFinite(explicit)) {
        return activeOption.allowDecimals ? explicit.toFixed(1) : `${explicit}`;
      }
      const numericPoints = activeSeries
        .map((pt) => pt.value)
        .filter((val): val is number => typeof val === "number" && Number.isFinite(val));
      if (numericPoints.length === 0) return "—";
      if (activeOption.allowDecimals) {
        const avg =
          numericPoints.reduce((sum, v) => sum + v, 0) / numericPoints.length;
        return avg.toFixed(1);
      }
      const total = numericPoints.reduce((sum, v) => sum + v, 0);
      return `${total}`;
    }, [selectedMetric, headlineValue, metricData, activeSeries, activeOption]);

    const hasSeriesData = activeSeries.some(
      (pt) => typeof pt.value === "number" && pt.value !== null
    );
    const isEmpty =
      !hasSeriesData &&
      activeBreakdown.length === 0 &&
      activePrLeaderboard.length === 0;

    const handleRetry = () => {
      if (selectedMetric === "prs_reviewed") {
        onRetry?.();
      } else {
        setRetryToken((prev) => prev + 1);
      }
    };

    const metricSelector = (
      <PanelDropdown
        label={activeOption.label}
        ariaLabel="Select PR review metric"
        align="right"
        widthClass="w-56"
      >
        {(close) => (
          <div
            role="listbox"
            aria-label="PR review metrics"
            className="space-y-0.5"
          >
            {KPI1_METRIC_OPTIONS.map((option) => {
              const selected = option.value === selectedMetric;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    setSelectedMetric(option.value);
                    close();
                  }}
                  className={cn(
                    "w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs font-mono text-left rounded-none transition-colors cursor-pointer",
                    selected
                      ? "bg-[var(--greptile-card-hover)] text-[var(--greptile-text-primary)]"
                      : "text-[var(--greptile-text-secondary)] hover:bg-[var(--greptile-card-hover)]"
                  )}
                >
                  <span>{option.label}</span>
                  {selected ? (
                    <Check
                      className="h-3.5 w-3.5 text-[var(--greptile-text-primary)] shrink-0"
                      aria-hidden="true"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        )}
      </PanelDropdown>
    );

    return (
      <AnalyticsPanelShell
        title="PRs reviewed by Nero"
        icon={<GitPullRequest className="h-4 w-4" aria-hidden="true" />}
        tooltip="Unique pull requests successfully reviewed by Nero in the selected timeframe (excluding failed or cancelled runs)."
        headerRight={metricSelector}
        loading={metricLoading}
        error={metricError}
        onRetry={handleRetry}
        empty={isEmpty}
        emptyMessage="No PR review activity recorded for the selected filters."
        headline={
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-[var(--greptile-text-primary)]">
              {resolvedHeadline}
            </span>
            <span className="text-xs font-mono text-[var(--greptile-text-muted)]">
              {activeOption.label}
            </span>
          </div>
        }
        footer={
          selectedMetric === "prs_reviewed" || selectedMetric === "total_reviews" ? (
            activeBreakdown.length > 0 ? (
              <div className="space-y-2">
                <div className="text-[11px] font-mono tracking-wider text-[var(--greptile-text-muted)]">
                  Top Repos by Review Count
                </div>
                <div className="space-y-1">
                  {activeBreakdown.map((item) => (
                    <div
                      key={item.repo_name}
                      className="flex items-center justify-between text-xs py-1 px-2 rounded-none hover:bg-[var(--greptile-card-hover)] transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FolderGit2
                          className="h-3.5 w-3.5 text-[var(--greptile-text-muted)] shrink-0"
                          aria-hidden="true"
                        />
                        <span className="font-mono text-[var(--greptile-text-secondary)] truncate">
                          {item.repo_name}
                        </span>
                      </div>
                      <span className="font-mono text-xs text-[var(--greptile-text-primary)] font-medium shrink-0 ml-2 tabular-nums">
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : undefined
          ) : activePrLeaderboard.length > 0 ? (
            <div className="space-y-2">
              <div className="text-[11px] font-mono tracking-wider text-[var(--greptile-text-muted)]">
                PRs With Most Comments
              </div>
              <div className="space-y-1">
                {activePrLeaderboard.map((pr) => (
                  <div
                    key={`${pr.repo_name}-${pr.pr_number}`}
                    className="flex items-center justify-between gap-2 text-xs py-1 px-2 rounded-none hover:bg-[var(--greptile-card-hover)] transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <GitPullRequest
                        className="h-3.5 w-3.5 text-[var(--greptile-text-muted)] shrink-0"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="text-[var(--greptile-text-primary)] truncate">
                          {pr.title}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--greptile-text-muted)] truncate">
                          {pr.repo_name} #{pr.pr_number}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-xs text-[var(--greptile-text-primary)] font-medium shrink-0 tabular-nums">
                      {pr.comment_count}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : activeBreakdown.length > 0 ? (
            <div className="space-y-2">
              <div className="text-[11px] font-mono tracking-wider text-[var(--greptile-text-muted)]">
                Top Repos by Review Count
              </div>
              <div className="space-y-1">
                {activeBreakdown.map((item) => (
                  <div
                    key={item.repo_name}
                    className="flex items-center justify-between text-xs py-1 px-2 rounded-none hover:bg-[var(--greptile-card-hover)] transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FolderGit2
                        className="h-3.5 w-3.5 text-[var(--greptile-text-muted)] shrink-0"
                        aria-hidden="true"
                      />
                      <span className="font-mono text-[var(--greptile-text-secondary)] truncate">
                        {item.repo_name}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-[var(--greptile-text-primary)] font-medium shrink-0 ml-2 tabular-nums">
                      {item.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : undefined
        }
      >
        <div className="h-[180px] w-full flex items-center gap-2">
          <div
            className="text-[10px] font-mono uppercase tracking-widest text-[var(--greptile-text-muted)] whitespace-nowrap select-none"
            style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
          >
            {activeOption.yAxisLabel}
          </div>
          <div className="flex-1 h-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={activeSeries}
                margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
              >
                <CartesianGrid vertical={false} stroke="#1f1f1f" />
                <XAxis
                  dataKey="label"
                  stroke="#5A5A5A"
                  fontSize={10}
                  tickLine={false}
                  axisLine={{ stroke: "#2a2a2a" }}
                />
                <YAxis
                  stroke="#5A5A5A"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={activeOption.allowDecimals}
                />
                <Tooltip
                  shared
                  cursor={<BarHoverCursor barWidth={10} />}
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    return (
                      <div className="rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-card)] px-3 py-1.5 text-xs font-mono">
                        <div className="text-[var(--greptile-text-muted)]">
                          {label}
                        </div>
                        <div className="text-[var(--greptile-text-primary)] font-semibold tabular-nums">
                          {payload[0].value ?? 0} {activeOption.unitLabel}
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="value"
                  fill="#FFFFFF"
                  radius={[0, 0, 0, 0]}
                  barSize={10}
                  activeBar={{ fill: "#E5E5E5" }}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </AnalyticsPanelShell>
    );
  }
);

PRsReviewedPanel.displayName = "PRsReviewedPanel";
