import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ApiError,
  fetchAnalyticsCharts,
  fetchAnalyticsStats,
  fetchPullRequestAuthors,
  fetchRepositories,
  isAbortError,
} from "@/services/analyticsApi";
import {
  AnalyticsCharts,
  AnalyticsFilterState,
  AnalyticsStats,
  AuthorItem,
  RepositoryItem,
  TeamItem,
} from "@/types/analytics";

export function isBotAuthorHandle(handle: string): boolean {
  const normalized = handle.trim().toLowerCase();
  if (!normalized) return false;
  return normalized.endsWith("[bot]");
}

function toError(reason: unknown): ApiError | Error {
  if (reason instanceof ApiError || reason instanceof Error) {
    return reason;
  }
  return new Error(String(reason));
}

export interface UseAnalyticsDataOptions {
  customRangeError?: string | null;
  yearError?: string | null;
}

export interface UseAnalyticsDataResult {
  teams: TeamItem[];
  repositories: RepositoryItem[];
  repositoriesLoading: boolean;
  repositoriesError: ApiError | Error | null;
  retryRepositories: () => void;

  authors: AuthorItem[];
  authorsLoading: boolean;
  authorsError: ApiError | Error | null;
  retryAuthors: () => void;

  stats: AnalyticsStats | null;
  statsLoading: boolean;
  statsError: ApiError | Error | null;

  charts: AnalyticsCharts | null;
  chartsLoading: boolean;
  chartsError: ApiError | Error | null;

  retryAnalytics: () => void;
}

export function useAnalyticsData(
  filters: AnalyticsFilterState,
  options: UseAnalyticsDataOptions = {}
): UseAnalyticsDataResult {
  const { customRangeError = null, yearError = null } = options;

  const [repositories, setRepositories] = useState<RepositoryItem[]>([]);
  const [repositoriesLoading, setRepositoriesLoading] = useState(true);
  const [repositoriesError, setRepositoriesError] = useState<ApiError | Error | null>(null);
  const [repoRetryToken, setRepoRetryToken] = useState(0);

  const [prAuthors, setPrAuthors] = useState<string[]>([]);
  const [authorsLoading, setAuthorsLoading] = useState(true);
  const [authorsError, setAuthorsError] = useState<ApiError | Error | null>(null);
  const [authorsRetryToken, setAuthorsRetryToken] = useState(0);

  const [stats, setStats] = useState<AnalyticsStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState<ApiError | Error | null>(null);

  const [charts, setCharts] = useState<AnalyticsCharts | null>(null);
  const [chartsLoading, setChartsLoading] = useState(true);
  const [chartsError, setChartsError] = useState<ApiError | Error | null>(null);
  const [analyticsRetryToken, setAnalyticsRetryToken] = useState(0);

  // Teams endpoint is not yet exposed by backend; keep empty list (never hardcoded).
  const teams = useMemo<TeamItem[]>(() => [], []);

  const retryRepositories = useCallback(() => {
    setRepoRetryToken((prev) => prev + 1);
  }, []);

  const retryAuthors = useCallback(() => {
    setAuthorsRetryToken((prev) => prev + 1);
  }, []);

  const retryAnalytics = useCallback(() => {
    setAnalyticsRetryToken((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setRepositoriesLoading(true);
    setRepositoriesError(null);

    fetchRepositories(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setRepositories(items);
          setRepositoriesLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (isAbortError(err) || controller.signal.aborted) {
          return;
        }
        setRepositories([]);
        setRepositoriesError(toError(err));
        setRepositoriesLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [repoRetryToken]);

  useEffect(() => {
    const controller = new AbortController();
    setAuthorsLoading(true);
    setAuthorsError(null);

    fetchPullRequestAuthors(controller.signal)
      .then((handles) => {
        if (!controller.signal.aborted) {
          setPrAuthors(handles);
          setAuthorsLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (isAbortError(err) || controller.signal.aborted) {
          return;
        }
        setPrAuthors([]);
        setAuthorsError(toError(err));
        setAuthorsLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [authorsRetryToken]);

  const hasValidationError = Boolean(customRangeError || yearError);

  useEffect(() => {
    if (hasValidationError) {
      setStats(null);
      setCharts(null);
      setStatsError(null);
      setChartsError(null);
      setStatsLoading(false);
      setChartsLoading(false);
      return;
    }

    const controller = new AbortController();
    setStatsLoading(true);
    setChartsLoading(true);
    setStatsError(null);
    setChartsError(null);

    Promise.allSettled([
      fetchAnalyticsStats(filters, controller.signal),
      fetchAnalyticsCharts(filters, undefined, controller.signal),
    ]).then(([statsResult, chartsResult]) => {
      if (controller.signal.aborted) {
        return;
      }

      if (statsResult.status === "fulfilled") {
        setStats(statsResult.value);
        setStatsError(null);
        setStatsLoading(false);
      } else if (!isAbortError(statsResult.reason)) {
        setStats(null);
        setStatsError(toError(statsResult.reason));
        setStatsLoading(false);
      }

      if (chartsResult.status === "fulfilled") {
        setCharts(chartsResult.value);
        setChartsError(null);
        setChartsLoading(false);
      } else if (!isAbortError(chartsResult.reason)) {
        setCharts(null);
        setChartsError(toError(chartsResult.reason));
        setChartsLoading(false);
      }
    });

    return () => {
      controller.abort();
    };
  }, [filters, hasValidationError, analyticsRetryToken]);

  const authors = useMemo<AuthorItem[]>(() => {
    const merged = new Map<string, AuthorItem>();

    const contributorItems =
      charts?.top_contributors?.breakdown ??
      charts?.top_contributors?.contributors ??
      [];
    for (const contributor of contributorItems) {
      const handle = contributor.handle?.trim();
      if (!handle) continue;
      merged.set(handle, {
        handle,
        name: contributor.name?.trim() || null,
        is_bot: isBotAuthorHandle(handle),
      });
    }

    for (const handle of prAuthors) {
      const trimmed = handle.trim();
      if (!trimmed) continue;
      if (!merged.has(trimmed)) {
        merged.set(trimmed, {
          handle: trimmed,
          name: null,
          is_bot: isBotAuthorHandle(trimmed),
        });
      }
    }

    return Array.from(merged.values()).sort((a, b) =>
      a.handle.localeCompare(b.handle)
    );
  }, [charts, prAuthors]);

  return {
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
  };
}
