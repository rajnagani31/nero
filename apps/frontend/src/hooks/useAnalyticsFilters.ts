import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ANALYTICS_GRANULARITIES,
  ANALYTICS_PERIODS,
  ANALYTICS_TABS,
  ANALYTICS_URL_KEYS,
  AnalyticsFilterState,
  AnalyticsGranularity,
  AnalyticsPeriod,
  AnalyticsTab,
  DEFAULT_ANALYTICS_PERIOD,
  DEFAULT_ANALYTICS_TAB,
} from "@/types/analytics";
import { isValidIsoDateString } from "@/services/analyticsApi";

const MS_PER_DAY = 86_400_000;
const MIN_SPECIFIC_YEAR = 2000;

function parseIsoDateUtcMs(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function formatUtcDateInput(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function resolveAutoGranularity(
  period: AnalyticsPeriod,
  fromDate?: string,
  toDate?: string
): AnalyticsGranularity {
  switch (period) {
    case "all":
    case "this_year":
    case "specific_year":
      return "month";
    case "last_7d":
    case "last_30d":
    case "this_month":
      return "day";
    case "last_90d":
    case "this_quarter":
      return "week";
    case "custom": {
      if (
        isValidIsoDateString(fromDate) &&
        isValidIsoDateString(toDate) &&
        fromDate <= toDate
      ) {
        const inclusiveDays =
          Math.floor(
            (parseIsoDateUtcMs(toDate) - parseIsoDateUtcMs(fromDate)) / MS_PER_DAY
          ) + 1;
        if (inclusiveDays <= 30) return "day";
        if (inclusiveDays <= 180) return "week";
        return "month";
      }
      return "day";
    }
  }
}

export function toggleMultiSelectOption<T extends string | number>(
  selected: readonly T[],
  option: T | "all",
  allOptions: readonly T[]
): T[] {
  if (option === "all" || allOptions.length === 0) {
    return [];
  }

  const selectedSet = new Set<T>(selected);
  const isCurrentlyAll =
    selected.length === 0 ||
    allOptions.every((item) => selectedSet.has(item));
  const next = new Set<T>(isCurrentlyAll ? allOptions : selected);

  if (next.has(option)) {
    next.delete(option);
  } else {
    next.add(option);
  }

  if (
    next.size === 0 ||
    allOptions.every((item) => next.has(item))
  ) {
    return [];
  }

  return Array.from(next);
}

function parseCsvStrings(raw: string | null): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (trimmed) {
      seen.add(trimmed);
    }
  }
  return Array.from(seen);
}

function parseCsvPositiveInts(raw: string | null): number[] {
  if (!raw) return [];
  const seen = new Set<number>();
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const parsed = Number(trimmed);
    if (Number.isInteger(parsed) && parsed > 0) {
      seen.add(parsed);
    }
  }
  return Array.from(seen);
}

function isAnalyticsPeriod(val: string | null): val is AnalyticsPeriod {
  return (
    val !== null &&
    (ANALYTICS_PERIODS as readonly string[]).includes(val)
  );
}

function isAnalyticsGranularity(
  val: string | null
): val is AnalyticsGranularity {
  return (
    val !== null &&
    (ANALYTICS_GRANULARITIES as readonly string[]).includes(val)
  );
}

function isAnalyticsTab(val: string | null): val is AnalyticsTab {
  return val !== null && (ANALYTICS_TABS as readonly string[]).includes(val);
}

export interface UseAnalyticsFiltersResult {
  filters: AnalyticsFilterState;
  customRangeError: string | null;
  yearError: string | null;
  hasActiveFilters: boolean;
  setTeams: (teams: string[]) => void;
  setRepos: (repos: number[]) => void;
  setAuthors: (authors: string[]) => void;
  setPeriod: (period: AnalyticsPeriod) => void;
  setSpecificYear: (year: number) => void;
  setCustomRange: (fromDate: string, toDate: string) => void;
  setGranularity: (granularity: AnalyticsGranularity) => void;
  setTab: (tab: AnalyticsTab) => void;
  clearFilters: () => void;
}

export function useAnalyticsFilters(): UseAnalyticsFiltersResult {
  const [searchParams, setSearchParams] = useSearchParams();
  const currentUtcYear = new Date().getUTCFullYear();

  const parsed = useMemo(() => {
    const teams = parseCsvStrings(searchParams.get(ANALYTICS_URL_KEYS.TEAMS));
    const repos = parseCsvPositiveInts(searchParams.get(ANALYTICS_URL_KEYS.REPOS));
    const authors = parseCsvStrings(searchParams.get(ANALYTICS_URL_KEYS.AUTHORS));

    const rawPeriod = searchParams.get(ANALYTICS_URL_KEYS.PERIOD);
    const period: AnalyticsPeriod = isAnalyticsPeriod(rawPeriod)
      ? rawPeriod
      : DEFAULT_ANALYTICS_PERIOD;

    const rawYear = searchParams.get(ANALYTICS_URL_KEYS.YEAR);
    let year: number | undefined;
    let yearError: string | null = null;
    if (period === "specific_year") {
      if (rawYear === null || rawYear.trim() === "") {
        year = currentUtcYear;
      } else {
        const numericYear = Number(rawYear);
        if (
          Number.isInteger(numericYear) &&
          numericYear >= MIN_SPECIFIC_YEAR &&
          numericYear <= currentUtcYear + 1
        ) {
          year = numericYear;
        } else {
          year = currentUtcYear;
          yearError = `Enter a valid year between ${MIN_SPECIFIC_YEAR} and ${currentUtcYear + 1}.`;
        }
      }
    }

    const rawFrom = searchParams.get(ANALYTICS_URL_KEYS.FROM_DATE) ?? undefined;
    const rawTo = searchParams.get(ANALYTICS_URL_KEYS.TO_DATE) ?? undefined;
    const from_date = period === "custom" ? rawFrom : undefined;
    const to_date = period === "custom" ? rawTo : undefined;

    let customRangeError: string | null = null;
    if (period === "custom") {
      if (!from_date || !to_date) {
        customRangeError = "Select both start and end dates.";
      } else if (!isValidIsoDateString(from_date) || !isValidIsoDateString(to_date)) {
        customRangeError = "Enter valid dates (YYYY-MM-DD).";
      } else if (from_date > to_date) {
        customRangeError = "Start date must be on or before end date.";
      }
    }

    const rawManual =
      searchParams.get(ANALYTICS_URL_KEYS.GROUP_BY_MANUAL) === "1";
    const rawGroupBy = searchParams.get(ANALYTICS_URL_KEYS.GROUP_BY);
    const group_by_manual = rawManual && isAnalyticsGranularity(rawGroupBy);
    const group_by: AnalyticsGranularity = group_by_manual
      ? (rawGroupBy as AnalyticsGranularity)
      : resolveAutoGranularity(period, from_date, to_date);

    const rawTab = searchParams.get(ANALYTICS_URL_KEYS.TAB);
    const tab: AnalyticsTab = isAnalyticsTab(rawTab)
      ? rawTab
      : DEFAULT_ANALYTICS_TAB;

    const filters: AnalyticsFilterState = {
      teams,
      repos,
      authors,
      period,
      year,
      from_date,
      to_date,
      group_by,
      group_by_manual,
      tab,
    };

    const hasActiveFilters =
      teams.length > 0 ||
      repos.length > 0 ||
      authors.length > 0 ||
      period !== DEFAULT_ANALYTICS_PERIOD ||
      group_by_manual;

    return { filters, customRangeError, yearError, hasActiveFilters };
  }, [searchParams, currentUtcYear]);

  const setTeams = useCallback(
    (teams: string[]) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (teams.length === 0) {
            next.delete(ANALYTICS_URL_KEYS.TEAMS);
          } else {
            next.set(ANALYTICS_URL_KEYS.TEAMS, teams.join(","));
          }
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const setRepos = useCallback(
    (repos: number[]) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (repos.length === 0) {
            next.delete(ANALYTICS_URL_KEYS.REPOS);
          } else {
            next.set(ANALYTICS_URL_KEYS.REPOS, repos.join(","));
          }
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const setAuthors = useCallback(
    (authors: string[]) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (authors.length === 0) {
            next.delete(ANALYTICS_URL_KEYS.AUTHORS);
          } else {
            next.set(ANALYTICS_URL_KEYS.AUTHORS, authors.join(","));
          }
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const setPeriod = useCallback(
    (period: AnalyticsPeriod) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (period === DEFAULT_ANALYTICS_PERIOD) {
            next.delete(ANALYTICS_URL_KEYS.PERIOD);
          } else {
            next.set(ANALYTICS_URL_KEYS.PERIOD, period);
          }

          if (period === "specific_year") {
            const existingYear = prev.get(ANALYTICS_URL_KEYS.YEAR);
            if (!existingYear) {
              next.set(ANALYTICS_URL_KEYS.YEAR, String(new Date().getUTCFullYear()));
            }
          } else {
            next.delete(ANALYTICS_URL_KEYS.YEAR);
          }

          if (period === "custom") {
            const existingFrom = prev.get(ANALYTICS_URL_KEYS.FROM_DATE);
            const existingTo = prev.get(ANALYTICS_URL_KEYS.TO_DATE);
            if (!existingFrom || !existingTo) {
              const now = new Date();
              const startOfMonth = new Date(
                Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
              );
              next.set(
                ANALYTICS_URL_KEYS.FROM_DATE,
                formatUtcDateInput(startOfMonth)
              );
              next.set(ANALYTICS_URL_KEYS.TO_DATE, formatUtcDateInput(now));
            }
          } else {
            next.delete(ANALYTICS_URL_KEYS.FROM_DATE);
            next.delete(ANALYTICS_URL_KEYS.TO_DATE);
          }

          next.delete(ANALYTICS_URL_KEYS.GROUP_BY_MANUAL);
          next.delete(ANALYTICS_URL_KEYS.GROUP_BY);
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const setSpecificYear = useCallback(
    (year: number) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set(ANALYTICS_URL_KEYS.PERIOD, "specific_year");
          next.set(ANALYTICS_URL_KEYS.YEAR, String(year));
          next.delete(ANALYTICS_URL_KEYS.FROM_DATE);
          next.delete(ANALYTICS_URL_KEYS.TO_DATE);
          next.delete(ANALYTICS_URL_KEYS.GROUP_BY_MANUAL);
          next.delete(ANALYTICS_URL_KEYS.GROUP_BY);
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const setCustomRange = useCallback(
    (fromDate: string, toDate: string) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set(ANALYTICS_URL_KEYS.PERIOD, "custom");
          next.delete(ANALYTICS_URL_KEYS.YEAR);
          if (fromDate) {
            next.set(ANALYTICS_URL_KEYS.FROM_DATE, fromDate);
          } else {
            next.delete(ANALYTICS_URL_KEYS.FROM_DATE);
          }
          if (toDate) {
            next.set(ANALYTICS_URL_KEYS.TO_DATE, toDate);
          } else {
            next.delete(ANALYTICS_URL_KEYS.TO_DATE);
          }
          next.delete(ANALYTICS_URL_KEYS.GROUP_BY_MANUAL);
          next.delete(ANALYTICS_URL_KEYS.GROUP_BY);
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const setGranularity = useCallback(
    (granularity: AnalyticsGranularity) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set(ANALYTICS_URL_KEYS.GROUP_BY, granularity);
          next.set(ANALYTICS_URL_KEYS.GROUP_BY_MANUAL, "1");
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const setTab = useCallback(
    (tab: AnalyticsTab) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (tab === DEFAULT_ANALYTICS_TAB) {
            next.delete(ANALYTICS_URL_KEYS.TAB);
          } else {
            next.set(ANALYTICS_URL_KEYS.TAB, tab);
          }
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const clearFilters = useCallback(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(ANALYTICS_URL_KEYS.TEAMS);
        next.delete(ANALYTICS_URL_KEYS.REPOS);
        next.delete(ANALYTICS_URL_KEYS.AUTHORS);
        next.delete(ANALYTICS_URL_KEYS.PERIOD);
        next.delete(ANALYTICS_URL_KEYS.YEAR);
        next.delete(ANALYTICS_URL_KEYS.FROM_DATE);
        next.delete(ANALYTICS_URL_KEYS.TO_DATE);
        next.delete(ANALYTICS_URL_KEYS.GROUP_BY);
        next.delete(ANALYTICS_URL_KEYS.GROUP_BY_MANUAL);
        return next;
      },
      { replace: true }
    );
  }, [setSearchParams]);

  return {
    filters: parsed.filters,
    customRangeError: parsed.customRangeError,
    yearError: parsed.yearError,
    hasActiveFilters: parsed.hasActiveFilters,
    setTeams,
    setRepos,
    setAuthors,
    setPeriod,
    setSpecificYear,
    setCustomRange,
    setGranularity,
    setTab,
    clearFilters,
  };
}
