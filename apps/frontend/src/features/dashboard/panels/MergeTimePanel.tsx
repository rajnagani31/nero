import React, { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Check, Clock, FolderGit2 } from "lucide-react";
import { AnalyticsPanelShell } from "@/features/dashboard/components/AnalyticsPanelShell";
import { PanelDropdown } from "@/features/dashboard/components/PanelDropdown";
import { fetchAnalyticsCharts } from "@/services/analyticsApi";
import type {
  AnalyticsFilterState,
  ChartPoint,
  MergeTimeAggregation,
  RepoMetricItem,
} from "@/types/analytics";
import { cn } from "@/utils/cn";

interface MergeTimePanelProps {
  filters: AnalyticsFilterState;
  series: ChartPoint[];
  breakdown: RepoMetricItem[];
  periodAverage?: number | null;
  deltaPct?: string | null;
  onRetry?: () => void;
}

const AGGREGATION_OPTIONS: ReadonlyArray<{
  value: MergeTimeAggregation;
  label: string;
  yAxisLabel: string;
}> = [
  {
    value: "median",
    label: "Median",
    yAxisLabel: "MEDIAN TIME TO MERGE",
  },
  {
    value: "mean",
    label: "Mean",
    yAxisLabel: "MEAN TIME TO MERGE",
  },
] as const;

export const MergeTimePanel: React.FC<MergeTimePanelProps> = React.memo(
  ({ filters, series, breakdown, periodAverage, deltaPct, onRetry }) => {
    const [aggregation, setAggregation] =
      useState<MergeTimeAggregation>("median");
    const [customData, setCustomData] = useState<{
      series: ChartPoint[];
      breakdown: RepoMetricItem[];
      periodAverage?: number | null;
      deltaPct?: string | null;
    } | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<Error | null>(null);
    const [retryToken, setRetryToken] = useState(0);

    useEffect(() => {
      if (aggregation === "median") {
        setCustomData(null);
        setError(null);
        setLoading(false);
        return;
      }

      const controller = new AbortController();
      setLoading(true);
      setError(null);

      fetchAnalyticsCharts(filters, { aggregation }, controller.signal)
        .then((charts) => {
          if (controller.signal.aborted) return;
          setCustomData({
            series: charts.avg_merge_time.series,
            breakdown: charts.avg_merge_time.breakdown,
            periodAverage: charts.avg_merge_time.period_average,
            deltaPct: charts.avg_merge_time.delta_pct,
          });
          setLoading(false);
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          setError(
            err instanceof Error
              ? err
              : new Error("Failed to load merge time metrics")
          );
          setLoading(false);
        });

      return () => {
        controller.abort();
      };
    }, [filters, aggregation, retryToken]);

    const activeOption = useMemo(
      () =>
        AGGREGATION_OPTIONS.find((opt) => opt.value === aggregation) ??
        AGGREGATION_OPTIONS[0],
      [aggregation]
    );

    const activeSeries = useMemo(
      () =>
        aggregation === "median"
          ? Array.isArray(series)
            ? series
            : []
          : customData?.series ?? [],
      [aggregation, series, customData]
    );

    const activeBreakdown = useMemo(() => {
      const raw =
        aggregation === "median"
          ? Array.isArray(breakdown)
            ? breakdown
            : []
          : customData?.breakdown ?? [];
      return [...raw].sort((a, b) => b.value - a.value);
    }, [aggregation, breakdown, customData]);

    const resolvedPeriodAverage = useMemo(() => {
      const explicit =
        aggregation === "median" ? periodAverage : customData?.periodAverage;
      if (typeof explicit === "number" && Number.isFinite(explicit)) {
        return explicit;
      }
      const numeric = activeSeries
        .map((pt) => pt.value)
        .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
      if (numeric.length === 0) return null;
      return numeric.reduce((sum, v) => sum + v, 0) / numeric.length;
    }, [aggregation, periodAverage, customData, activeSeries]);

    const activeDelta =
      aggregation === "median" ? deltaPct : customData?.deltaPct;

    const hasSeriesData = activeSeries.some(
      (pt) => typeof pt.value === "number" && pt.value !== null
    );
    const isEmpty = !hasSeriesData && activeBreakdown.length === 0;

    const handleRetry = () => {
      if (aggregation === "median") {
        onRetry?.();
      } else {
        setRetryToken((prev) => prev + 1);
      }
    };

    const aggregationSelector = (
      <PanelDropdown
        label={activeOption.label}
        ariaLabel="Select merge time aggregation"
        align="right"
        widthClass="w-36"
      >
        {(close) => (
          <div
            role="listbox"
            aria-label="Merge time aggregation"
            className="space-y-0.5"
          >
            {AGGREGATION_OPTIONS.map((option) => {
              const selected = option.value === aggregation;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    setAggregation(option.value);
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
                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
        title="Average time to merge"
        icon={<Clock className="h-4 w-4" aria-hidden="true" />}
        tooltip="Time elapsed from PR opened to PR merged across merged pull requests only. Buckets without merges are shown as gaps."
        headerRight={aggregationSelector}
        loading={loading}
        error={error}
        onRetry={handleRetry}
        empty={isEmpty}
        emptyMessage="No merged pull requests recorded for the selected filters."
        headline={
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono tabular-nums text-[var(--greptile-text-primary)]">
                {resolvedPeriodAverage !== null
                  ? `${resolvedPeriodAverage.toFixed(1)}d`
                  : "—"}
              </span>
              <span className="text-xs font-mono text-[var(--greptile-text-muted)]">
                {activeOption.label.toLowerCase()} turnaround
              </span>
            </div>
            {activeDelta ? (
              <span className="px-1.5 py-0.5 rounded-[3px] text-[11px] font-mono font-medium border border-[var(--greptile-delta-border)] bg-[var(--greptile-delta-bg)] text-[var(--greptile-delta-text)]">
                {activeDelta}
              </span>
            ) : null}
          </div>
        }
        footer={
          activeBreakdown.length > 0 ? (
            <div className="space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--greptile-text-muted)]">
                Top Repos by Merge Time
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
                      {item.value} {item.unit ?? "d"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : undefined
        }
      >
        <div className="h-[200px] w-full flex items-center gap-2">
          <div
            className="text-[10px] font-mono uppercase tracking-widest text-[var(--greptile-text-muted)] whitespace-nowrap select-none"
            style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
          >
            {activeOption.yAxisLabel}
          </div>
          <div className="flex-1 h-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={activeSeries}
                margin={{ top: 10, right: 10, left: -16, bottom: 0 }}
              >
                <defs>
                  <linearGradient
                    id="mergeTimeGradientMonochrome"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="5%" stopColor="#FFFFFF" stopOpacity={0.14} />
                    <stop offset="95%" stopColor="#FFFFFF" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="label"
                  stroke="#5A5A5A"
                  fontSize={11}
                  tickLine={false}
                  axisLine={{ stroke: "#262626" }}
                />
                <YAxis
                  stroke="#5A5A5A"
                  fontSize={11}
                  tickLine={false}
                  axisLine={{ stroke: "#262626" }}
                  unit="d"
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const val = payload[0].value;
                    return (
                      <div className="rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-card)] px-3 py-1.5 text-xs font-mono">
                        <div className="text-[var(--greptile-text-muted)]">
                          {label}
                        </div>
                        <div className="text-[var(--greptile-text-primary)] font-semibold">
                          {val !== null && val !== undefined
                            ? `${val} days to merge`
                            : "No merges"}
                        </div>
                      </div>
                    );
                  }}
                />
                {resolvedPeriodAverage !== null ? (
                  <ReferenceLine
                    y={resolvedPeriodAverage}
                    stroke="#5A5A5A"
                    strokeDasharray="3 3"
                    label={{
                      value: "Period average",
                      fill: "#8A8A8A",
                      fontSize: 10,
                      position: "insideTopRight",
                    }}
                  />
                ) : null}
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                  fillOpacity={1}
                  fill="url(#mergeTimeGradientMonochrome)"
                  connectNulls={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </AnalyticsPanelShell>
    );
  }
);

MergeTimePanel.displayName = "MergeTimePanel";
