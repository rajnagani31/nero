import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowRight, Bug, Check, FolderGit2 } from "lucide-react";
import { AnalyticsPanelShell } from "@/features/dashboard/components/AnalyticsPanelShell";
import { BarHoverCursor } from "@/features/dashboard/components/BarHoverCursor";
import { PanelDropdown } from "@/features/dashboard/components/PanelDropdown";
import { fetchAnalyticsCharts } from "@/services/analyticsApi";
import {
  DEFAULT_ACTIVE_SEVERITIES,
  type AnalyticsFilterState,
  type ChartPoint,
  type RepoMetricItem,
  type SeverityBreakdown,
  type SeverityLevel,
} from "@/types/analytics";
import { cn } from "@/utils/cn";

interface BugsCaughtPanelProps {
  filters: AnalyticsFilterState;
  series: ChartPoint[];
  breakdown: RepoMetricItem[];
  severityBreakdown?: SeverityBreakdown;
  onRetry?: () => void;
}

const SEVERITY_META: ReadonlyArray<{
  key: SeverityLevel;
  label: string;
  color: string;
}> = [
  { key: "critical", label: "Critical", color: "#FFFFFF" },
  { key: "high", label: "High", color: "#BDBDBD" },
  { key: "medium", label: "Medium", color: "#8A8A8A" },
  { key: "low", label: "Low", color: "#5A5A5A" },
  { key: "info", label: "Info", color: "#3A3A3A" },
] as const;

function isDefaultSeverities(severities: SeverityLevel[]): boolean {
  if (severities.length !== DEFAULT_ACTIVE_SEVERITIES.length) return false;
  return DEFAULT_ACTIVE_SEVERITIES.every((lvl) => severities.includes(lvl));
}

function formatSeverityTriggerLabel(severities: SeverityLevel[]): string {
  if (isDefaultSeverities(severities)) {
    return "All Severity";
  }
  if (severities.length === SEVERITY_META.length) {
    return "All + Info";
  }
  if (severities.length === 1) {
    const match = SEVERITY_META.find((m) => m.key === severities[0]);
    return match ? match.label : "1 Severity";
  }
  return `${severities.length} Severities`;
}

export const BugsCaughtPanel: React.FC<BugsCaughtPanelProps> = React.memo(
  ({ filters, series, breakdown, severityBreakdown, onRetry }) => {
    const [selectedSeverities, setSelectedSeverities] = useState<
      SeverityLevel[]
    >([...DEFAULT_ACTIVE_SEVERITIES]);
    const [customData, setCustomData] = useState<{
      series: ChartPoint[];
      breakdown: RepoMetricItem[];
      severityBreakdown?: SeverityBreakdown;
    } | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<Error | null>(null);
    const [retryToken, setRetryToken] = useState(0);

    const usingDefault = isDefaultSeverities(selectedSeverities);

    useEffect(() => {
      if (usingDefault) {
        setCustomData(null);
        setError(null);
        setLoading(false);
        return;
      }

      const controller = new AbortController();
      setLoading(true);
      setError(null);

      fetchAnalyticsCharts(
        filters,
        { severities: selectedSeverities },
        controller.signal
      )
        .then((charts) => {
          if (controller.signal.aborted) return;
          setCustomData({
            series: charts.bugs_caught.series,
            breakdown: charts.bugs_caught.breakdown,
            severityBreakdown:
              charts.bugs_caught.severity_breakdown ??
              charts.bugs_caught.severity,
          });
          setLoading(false);
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          setError(
            err instanceof Error ? err : new Error("Failed to load bugs caught")
          );
          setLoading(false);
        });

      return () => {
        controller.abort();
      };
    }, [filters, selectedSeverities, usingDefault, retryToken]);

    const activeSeries = useMemo(() => {
      const raw = usingDefault
        ? Array.isArray(series)
          ? series
          : []
        : customData?.series ?? [];
      return raw.map((pt) => ({
        ...pt,
        value:
          typeof pt.value === "number" && Number.isFinite(pt.value)
            ? pt.value
            : 0,
      }));
    }, [usingDefault, series, customData]);

    const activeBreakdown = useMemo(
      () =>
        usingDefault
          ? Array.isArray(breakdown)
            ? breakdown
            : []
          : customData?.breakdown ?? [],
      [usingDefault, breakdown, customData]
    );

    const activeSeverityTotals = usingDefault
      ? severityBreakdown
      : customData?.severityBreakdown;

    const hasStackedFields = useMemo(
      () =>
        activeSeries.some(
          (pt) =>
            typeof pt.critical === "number" ||
            typeof pt.high === "number" ||
            typeof pt.medium === "number" ||
            typeof pt.low === "number" ||
            typeof pt.info === "number"
        ),
      [activeSeries]
    );

    const totalBugs = useMemo(() => {
      if (activeSeverityTotals) {
        return selectedSeverities.reduce((sum, key) => {
          const count = activeSeverityTotals[key];
          return sum + (typeof count === "number" ? count : 0);
        }, 0);
      }
      const numericValues = activeSeries
        .map((pt) => pt.value)
        .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
      return numericValues.length > 0
        ? numericValues.reduce((sum, v) => sum + v, 0)
        : null;
    }, [activeSeverityTotals, selectedSeverities, activeSeries]);

    const hasChartData = activeSeries.some(
      (pt) =>
        (typeof pt.value === "number" && pt.value !== null) ||
        typeof pt.critical === "number" ||
        typeof pt.high === "number" ||
        typeof pt.medium === "number" ||
        typeof pt.low === "number" ||
        typeof pt.info === "number"
    );

    const isEmpty = !hasChartData && activeBreakdown.length === 0;

    const toggleSeverity = (key: SeverityLevel) => {
      setSelectedSeverities((prev) => {
        if (prev.includes(key)) {
          if (prev.length === 1) return prev;
          return prev.filter((item) => item !== key);
        }
        return [...prev, key];
      });
    };

    const handleRetry = () => {
      if (usingDefault) {
        onRetry?.();
      } else {
        setRetryToken((prev) => prev + 1);
      }
    };

    const severitySelector = (
      <PanelDropdown
        label={formatSeverityTriggerLabel(selectedSeverities)}
        ariaLabel="Filter bugs by severity"
        align="right"
        widthClass="w-52"
      >
        {(close) => (
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                setSelectedSeverities([...DEFAULT_ACTIVE_SEVERITIES]);
                close();
              }}
              className={cn(
                "w-full flex items-center justify-between px-2.5 py-1.5 text-xs font-mono text-left rounded-none transition-colors cursor-pointer border-b border-[var(--greptile-border)] mb-1",
                usingDefault
                  ? "text-[var(--greptile-text-primary)] bg-[var(--greptile-card-hover)]"
                  : "text-[var(--greptile-text-secondary)] hover:bg-[var(--greptile-card-hover)]"
              )}
            >
              <span>All Severity (excl. Info)</span>
              {usingDefault ? (
                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : null}
            </button>

            {SEVERITY_META.map((item) => {
              const checked = selectedSeverities.includes(item.key);
              return (
                <button
                  key={item.key}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => toggleSeverity(item.key)}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs font-mono text-left rounded-none text-[var(--greptile-text-secondary)] hover:bg-[var(--greptile-card-hover)] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 inline-block border border-[var(--greptile-border)]"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </span>
                  <span
                    className={cn(
                      "h-3.5 w-3.5 flex items-center justify-center border",
                      checked
                        ? "border-[var(--greptile-text-primary)] bg-[var(--greptile-text-primary)] text-[var(--greptile-canvas)]"
                        : "border-[var(--greptile-border)]"
                    )}
                  >
                    {checked ? (
                      <Check className="h-2.5 w-2.5" aria-hidden="true" />
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </PanelDropdown>
    );

    return (
      <AnalyticsPanelShell
        title="Bugs caught"
        icon={<Bug className="h-4 w-4" aria-hidden="true" />}
        tooltip="Unique bugs flagged by Nero across selected severities. Info is excluded by default unless selected."
        headerRight={severitySelector}
        loading={loading}
        error={error}
        onRetry={handleRetry}
        empty={isEmpty}
        emptyMessage="No bugs caught for the selected filters and severities."
        headline={
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-[var(--greptile-text-primary)]">
              {totalBugs ?? "—"}
            </span>
            <span className="text-xs font-mono text-[var(--greptile-text-muted)]">
              unique bugs
            </span>
          </div>
        }
        footer={
          <div className="space-y-3">
            {activeBreakdown.length > 0 ? (
              <div className="space-y-2">
                <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--greptile-text-muted)]">
                  Repos with most bugs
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
                        {item.value} {item.unit ?? "bugs"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="flex justify-end">
              <Link
                to="/nero/pull-requests"
                className="inline-flex items-center gap-1 text-xs font-mono text-[var(--greptile-text-secondary)] hover:text-[var(--greptile-text-primary)] transition-colors"
              >
                <span>See all bugs caught</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        }
      >
        <div className="h-[180px] w-full flex items-center gap-2">
          <div
            className="text-[10px] font-mono uppercase tracking-widest text-[var(--greptile-text-muted)] whitespace-nowrap select-none"
            style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
          >
            BUGS CAUGHT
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
                  allowDecimals={false}
                />
                <Tooltip
                  shared
                  cursor={<BarHoverCursor />}
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    return (
                      <div className="rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-card)] px-3 py-1.5 text-xs font-mono space-y-0.5">
                        <div className="text-[var(--greptile-text-muted)]">
                          {label}
                        </div>
                        {payload.map((entry) => (
                          <div
                            key={String(entry.dataKey)}
                            className="text-[var(--greptile-text-primary)] flex items-center justify-between gap-3"
                          >
                            <span className="capitalize">
                              {entry.name === "value" ? "Bugs" : entry.name}
                            </span>
                            <span className="font-semibold tabular-nums">
                              {entry.value ?? 0}
                            </span>
                          </div>
                        ))}
                      </div>
                    );
                  }}
                />
                {hasStackedFields ? (
                  SEVERITY_META.filter((sev) =>
                    selectedSeverities.includes(sev.key)
                  ).map((sev) => (
                    <Bar
                      key={sev.key}
                      dataKey={sev.key}
                      name={sev.label}
                      stackId="bugs"
                      fill={sev.color}
                      radius={[0, 0, 0, 0]}
                      barSize={10}
                    />
                  ))
                ) : (
                  <Bar
                    dataKey="value"
                    fill="#FFFFFF"
                    radius={[0, 0, 0, 0]}
                    barSize={10}
                  />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </AnalyticsPanelShell>
    );
  }
);

BugsCaughtPanel.displayName = "BugsCaughtPanel";
