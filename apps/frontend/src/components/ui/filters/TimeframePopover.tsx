import React, { useMemo } from "react";
import { Calendar, Check } from "lucide-react";
import { FilterPopover } from "@/components/ui/filters/FilterPopover";
import {
  ANALYTICS_GRANULARITIES,
  ANALYTICS_GRANULARITY_LABELS,
  ANALYTICS_PERIODS,
  ANALYTICS_PERIOD_LABELS,
  AnalyticsGranularity,
  AnalyticsPeriod,
  DEFAULT_ANALYTICS_PERIOD,
} from "@/types/analytics";
import { isValidIsoDateString } from "@/services/analyticsApi";
import { cn } from "@/utils/cn";

export interface TimeframePopoverProps {
  period: AnalyticsPeriod;
  year?: number;
  fromDate?: string;
  toDate?: string;
  granularity: AnalyticsGranularity;
  granularityManual: boolean;
  customRangeError: string | null;
  yearError: string | null;
  onPeriodChange: (period: AnalyticsPeriod) => void;
  onYearChange: (year: number) => void;
  onCustomRangeChange: (fromDate: string, toDate: string) => void;
  onGranularityChange: (granularity: AnalyticsGranularity) => void;
}

function formatShortDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

export const TimeframePopover: React.FC<TimeframePopoverProps> = ({
  period,
  year,
  fromDate,
  toDate,
  granularity,
  granularityManual,
  customRangeError,
  yearError,
  onPeriodChange,
  onYearChange,
  onCustomRangeChange,
  onGranularityChange,
}) => {
  const currentUtcYear = new Date().getUTCFullYear();

  const availableYears = useMemo(() => {
    const years: number[] = [];
    for (let y = currentUtcYear; y >= 2020; y -= 1) {
      years.push(y);
    }
    return years;
  }, [currentUtcYear]);

  const triggerLabel = useMemo(() => {
    let base: string;
    if (period === "specific_year") {
      base = `Year ${year ?? currentUtcYear}`;
    } else if (
      period === "custom" &&
      isValidIsoDateString(fromDate) &&
      isValidIsoDateString(toDate) &&
      fromDate <= toDate
    ) {
      base = `${formatShortDate(fromDate)} – ${formatShortDate(toDate)}`;
    } else {
      base = ANALYTICS_PERIOD_LABELS[period];
    }

    return `${base} · ${ANALYTICS_GRANULARITY_LABELS[granularity]}`;
  }, [period, year, currentUtcYear, fromDate, toDate, granularity]);

  const isNonDefault = period !== DEFAULT_ANALYTICS_PERIOD || granularityManual;

  return (
    <FilterPopover
      triggerLabel={triggerLabel}
      triggerIcon={<Calendar className="h-3.5 w-3.5" aria-hidden="true" />}
      ariaLabel="Timeframe and granularity"
      isActive={isNonDefault}
      align="right"
      widthClass="w-72"
      triggerTestId="timeframe-filter-trigger"
    >
      <div className="p-2.5 border-b border-[var(--greptile-border)] flex items-center justify-between">
        <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--greptile-text-muted)]">
          Timeframe
        </span>
        {granularityManual ? (
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-[3px] border border-[var(--greptile-border)] bg-[var(--greptile-surface-2)] text-[var(--greptile-text-muted)]">
            Custom bucket
          </span>
        ) : null}
      </div>

      <div className="py-1" role="radiogroup" aria-label="Timeframe presets">
        {ANALYTICS_PERIODS.map((option) => {
          const isSelected = period === option;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => onPeriodChange(option)}
              className={cn(
                "w-full flex items-center justify-between px-3 py-1.5 text-left text-xs transition-colors cursor-pointer",
                isSelected
                  ? "bg-[var(--greptile-surface-2)] text-[var(--greptile-text-primary)] font-medium"
                  : "text-[var(--greptile-text-secondary)] hover:bg-[var(--greptile-card-hover)]"
              )}
            >
              <span>{ANALYTICS_PERIOD_LABELS[option]}</span>
              {isSelected ? (
                <Check
                  className="h-3.5 w-3.5 text-[var(--greptile-text-primary)]"
                  aria-hidden="true"
                />
              ) : null}
            </button>
          );
        })}
      </div>

      {period === "specific_year" ? (
        <div className="px-3 py-2.5 border-t border-[var(--greptile-border)] bg-[var(--greptile-canvas)] space-y-1.5">
          <label
            htmlFor="analytics-specific-year"
            className="block font-mono text-[10px] uppercase tracking-wider text-[var(--greptile-text-muted)]"
          >
            Select Year
          </label>
          <select
            id="analytics-specific-year"
            value={year ?? currentUtcYear}
            onChange={(event) => onYearChange(Number(event.target.value))}
            className="w-full h-8 px-2 rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-surface-2)] text-xs font-mono text-[var(--greptile-text-primary)] focus:outline-none focus:border-[var(--greptile-text-muted)]"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          {yearError ? (
            <p className="text-[11px] text-[var(--nero-red)]" role="alert">
              {yearError}
            </p>
          ) : null}
        </div>
      ) : null}

      {period === "custom" ? (
        <div className="px-3 py-2.5 border-t border-[var(--greptile-border)] bg-[var(--greptile-canvas)] space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0">
              <label
                htmlFor="analytics-custom-from"
                className="block font-mono text-[10px] uppercase tracking-wider text-[var(--greptile-text-muted)] mb-1"
              >
                From
              </label>
              <input
                id="analytics-custom-from"
                type="date"
                value={fromDate ?? ""}
                onChange={(event) =>
                  onCustomRangeChange(event.target.value, toDate ?? "")
                }
                className="w-full min-w-0 h-8 px-2 rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-surface-2)] text-[11px] font-mono text-[var(--greptile-text-primary)] focus:outline-none focus:border-[var(--greptile-text-muted)]"
              />
            </div>
            <div className="min-w-0">
              <label
                htmlFor="analytics-custom-to"
                className="block font-mono text-[10px] uppercase tracking-wider text-[var(--greptile-text-muted)] mb-1"
              >
                To
              </label>
              <input
                id="analytics-custom-to"
                type="date"
                value={toDate ?? ""}
                onChange={(event) =>
                  onCustomRangeChange(fromDate ?? "", event.target.value)
                }
                className="w-full min-w-0 h-8 px-2 rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-surface-2)] text-[11px] font-mono text-[var(--greptile-text-primary)] focus:outline-none focus:border-[var(--greptile-text-muted)]"
              />
            </div>
          </div>
          {customRangeError ? (
            <p className="text-[11px] text-[var(--nero-red)]" role="alert">
              {customRangeError}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="p-2.5 border-t border-[var(--greptile-border)] space-y-2">
        <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--greptile-text-muted)]">
          Granularity
        </div>
        <div
          role="radiogroup"
          aria-label="Chart granularity"
          className="grid grid-cols-3 border border-[var(--greptile-border)] bg-[var(--greptile-canvas)] p-0.5 rounded-none"
        >
          {ANALYTICS_GRANULARITIES.map((option) => {
            const isSelected = granularity === option;
            return (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => onGranularityChange(option)}
                className={cn(
                  "h-7 text-xs font-medium rounded-none transition-colors cursor-pointer",
                  isSelected
                    ? "bg-[var(--greptile-surface-2)] text-[var(--greptile-text-primary)] border border-[var(--greptile-border)]"
                    : "text-[var(--greptile-text-muted)] hover:text-[var(--greptile-text-secondary)] border border-transparent"
                )}
              >
                {ANALYTICS_GRANULARITY_LABELS[option]}
              </button>
            );
          })}
        </div>
      </div>
    </FilterPopover>
  );
};
