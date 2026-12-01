import React, { useMemo } from "react";
import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CheckCircle2, FolderGit2 } from "lucide-react";
import { AnalyticsPanelShell } from "@/features/dashboard/components/AnalyticsPanelShell";
import type { ChartPoint, RepoMetricItem } from "@/types/analytics";

interface AddressedRatePanelProps {
  series: ChartPoint[];
  breakdown: RepoMetricItem[];
  headlinePct?: number | null;
  addressedCount?: number | null;
  totalCount?: number | null;
  deltaPts?: string | null;
  periodAverage?: number | null;
  onRetry?: () => void;
}

export const AddressedRatePanel: React.FC<AddressedRatePanelProps> = React.memo(
  ({
    series,
    breakdown,
    headlinePct,
    addressedCount,
    totalCount,
    deltaPts,
    periodAverage,
    onRetry,
  }) => {
    const safeSeries = useMemo(
      () => (Array.isArray(series) ? series : []),
      [series]
    );
    const safeBreakdown = useMemo(
      () => (Array.isArray(breakdown) ? breakdown : []),
      [breakdown]
    );

    const resolvedPeriodAverage = useMemo(() => {
      if (typeof periodAverage === "number" && Number.isFinite(periodAverage)) {
        return periodAverage;
      }
      const numeric = safeSeries
        .map((pt) => pt.value)
        .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
      if (numeric.length === 0) return null;
      return numeric.reduce((sum, v) => sum + v, 0) / numeric.length;
    }, [periodAverage, safeSeries]);

    const resolvedHeadlinePct = useMemo(() => {
      if (typeof headlinePct === "number" && Number.isFinite(headlinePct)) {
        return Math.round(headlinePct);
      }
      if (resolvedPeriodAverage !== null) {
        return Math.round(resolvedPeriodAverage);
      }
      return null;
    }, [headlinePct, resolvedPeriodAverage]);

    const hasSeriesData = safeSeries.some(
      (pt) => typeof pt.value === "number" && pt.value !== null
    );
    const isEmpty =
      !hasSeriesData &&
      safeBreakdown.length === 0 &&
      resolvedHeadlinePct === null;

    const showCommentRatio =
      typeof addressedCount === "number" &&
      typeof totalCount === "number" &&
      totalCount > 0;

    return (
      <AnalyticsPanelShell
        title="Addressed rate"
        icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
        tooltip="Nero comments counted as addressed when follow-up code changes resolve the feedback."
        onRetry={onRetry}
        empty={isEmpty}
        emptyMessage="No addressed rate data recorded for the selected filters."
        headline={
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono tabular-nums text-[var(--greptile-text-primary)]">
                {resolvedHeadlinePct !== null ? `${resolvedHeadlinePct}%` : "—"}
              </span>
              {showCommentRatio ? (
                <span className="text-xs font-mono text-[var(--greptile-text-muted)]">
                  ({addressedCount} of {totalCount} comments)
                </span>
              ) : null}
            </div>
            {deltaPts ? (
              <span className="px-1.5 py-0.5 rounded-[3px] text-[11px] font-mono font-medium border border-[var(--greptile-delta-border)] bg-[var(--greptile-delta-bg)] text-[var(--greptile-delta-text)]">
                {deltaPts}
              </span>
            ) : null}
          </div>
        }
        footer={
          safeBreakdown.length > 0 ? (
            <div className="space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--greptile-text-muted)]">
                Top repos by addressed rate
              </div>
              <div className="space-y-1">
                {safeBreakdown.map((item) => (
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
                    <div className="flex items-center gap-2 shrink-0 ml-2">
                      <div className="w-16 h-1.5 rounded-none bg-[var(--greptile-surface-2)] overflow-hidden hidden sm:block">
                        <div
                          className="h-full bg-[#FFFFFF] rounded-none"
                          style={{
                            width: `${Math.min(100, Math.max(0, item.value))}%`,
                          }}
                        />
                      </div>
                      <span className="font-mono text-xs text-[var(--greptile-text-primary)] font-medium tabular-nums">
                        {item.value}%
                      </span>
                    </div>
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
            ADDRESSED RATE
          </div>
          <div className="flex-1 h-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={safeSeries}
                margin={{ top: 10, right: 10, left: -16, bottom: 0 }}
              >
                <defs>
                  <linearGradient
                    id="addressedRateMonochrome"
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
                  domain={[0, 100]}
                  unit="%"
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
                            ? `${val}% comments addressed`
                            : "No comments"}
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
                      value: "AVERAGE",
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
                  fill="url(#addressedRateMonochrome)"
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

AddressedRatePanel.displayName = "AddressedRatePanel";
