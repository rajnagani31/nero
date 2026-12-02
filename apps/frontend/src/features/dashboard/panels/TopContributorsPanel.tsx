import React, { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { GitBranch, Users } from "lucide-react";
import { AnalyticsPanelShell } from "@/features/dashboard/components/AnalyticsPanelShell";
import { BarHoverCursor } from "@/features/dashboard/components/BarHoverCursor";
import type { ChartPoint, ContributorMetricItem } from "@/types/analytics";

interface TopContributorsPanelProps {
  series: ChartPoint[];
  breakdown: ContributorMetricItem[];
  onRetry?: () => void;
}

const BOT_HANDLE_PATTERN = /(\[bot\]|bot$|dependabot|renovate|github-actions|codecov|snyk)/i;

function isBotContributor(handle: string): boolean {
  return BOT_HANDLE_PATTERN.test(handle.trim());
}

export const TopContributorsPanel: React.FC<TopContributorsPanelProps> =
  React.memo(({ series, breakdown, onRetry }) => {
    const safeSeries = useMemo(() => {
      const raw = Array.isArray(series) ? series : [];
      return raw.map((pt) => ({
        ...pt,
        value:
          typeof pt.value === "number" && Number.isFinite(pt.value)
            ? pt.value
            : 0,
      }));
    }, [series]);

    const humanContributors = useMemo(() => {
      const raw = Array.isArray(breakdown) ? breakdown : [];
      return raw
        .filter((item) => item.handle && !isBotContributor(item.handle))
        .sort((a, b) => b.merged_prs - a.merged_prs);
    }, [breakdown]);

    const totalMerged = useMemo(() => {
      const numeric = safeSeries
        .map((pt) => pt.value)
        .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
      if (numeric.length > 0) {
        return numeric.reduce((sum, v) => sum + v, 0);
      }
      if (humanContributors.length > 0) {
        return humanContributors.reduce((sum, c) => sum + c.merged_prs, 0);
      }
      return null;
    }, [safeSeries, humanContributors]);

    const hasSeriesData = safeSeries.some(
      (pt) => typeof pt.value === "number" && pt.value !== null
    );
    const isEmpty = !hasSeriesData && humanContributors.length === 0;

    return (
      <AnalyticsPanelShell
        title="Top contributors"
        icon={<Users className="h-4 w-4" aria-hidden="true" />}
        tooltip="Merged PRs split by PR author."
        headerRight={
          <span className="font-mono text-xs px-2 py-0.5 rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-surface-2)] text-[var(--greptile-text-secondary)]">
            {humanContributors.length} Authors
          </span>
        }
        onRetry={onRetry}
        empty={isEmpty}
        emptyMessage="No merged PR contributions recorded for the selected filters."
        headline={
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-[var(--greptile-text-primary)]">
              {totalMerged ?? "—"}
            </span>
            <span className="text-xs font-mono text-[var(--greptile-text-muted)]">
              merged PRs
            </span>
          </div>
        }
        footer={
          humanContributors.length > 0 ? (
            <div className="space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--greptile-text-muted)]">
                Top contributors
              </div>
              <div className="space-y-1">
                {humanContributors.map((item, idx) => (
                  <div
                    key={item.handle}
                    className="flex items-center justify-between text-xs py-1 px-2 rounded-none hover:bg-[var(--greptile-card-hover)] transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] text-[var(--greptile-text-muted)] w-4 shrink-0">
                        #{idx + 1}
                      </span>
                      <GitBranch
                        className="h-3.5 w-3.5 text-[var(--greptile-text-muted)] shrink-0"
                        aria-hidden="true"
                      />
                      <span className="font-mono text-[var(--greptile-text-primary)] truncate">
                        @{item.handle}
                      </span>
                      {item.name ? (
                        <span className="text-[11px] text-[var(--greptile-text-muted)] truncate hidden sm:inline">
                          {item.name}
                        </span>
                      ) : null}
                    </div>
                    <span className="font-mono text-xs text-[var(--greptile-text-primary)] font-medium shrink-0 ml-2 tabular-nums">
                      {item.merged_prs} PRs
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
            MERGED PRS
          </div>
          <div className="flex-1 h-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={safeSeries}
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
                  allowDecimals={false}
                />
                <Tooltip
                  shared
                  cursor={<BarHoverCursor />}
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    return (
                      <div className="rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-card)] px-3 py-1.5 text-xs font-mono">
                        <div className="text-[var(--greptile-text-muted)]">
                          {label}
                        </div>
                        <div className="text-[var(--greptile-text-primary)] font-semibold tabular-nums">
                          {payload[0].value ?? 0} merged PRs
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
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </AnalyticsPanelShell>
    );
  });

TopContributorsPanel.displayName = "TopContributorsPanel";
