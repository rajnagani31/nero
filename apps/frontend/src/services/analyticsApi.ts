import { authFetch } from "@/utils/auth";
import {
  AnalyticsCharts,
  AnalyticsChartsOptions,
  AnalyticsFilterState,
  AnalyticsStats,
  ChartPoint,
  ContributorMetricItem,
  PRCommentLeaderboardItem,
  RepoMetricItem,
  RepositoryItem,
  SeverityBreakdown,
  CommentRatingsData,
} from "@/types/analytics";

const MS_PER_DAY = 86_400_000;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class ApiError extends Error {
  readonly status: number;
  readonly detail?: unknown;

  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

export interface ResolvedUtcDateRange {
  backendPeriod: string;
  fromDateIso?: string;
  toDateIso?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function isValidIsoDateString(value: string | undefined): value is string {
  if (!value || !ISO_DATE_PATTERN.test(value)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = value.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

function startOfUtcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0)
  );
}

export function resolveUtcDateRange(
  filters: Pick<AnalyticsFilterState, "period" | "year" | "from_date" | "to_date">,
  now: Date = new Date()
): ResolvedUtcDateRange {
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth();

  switch (filters.period) {
    case "all":
      return { backendPeriod: "all" };

    case "last_7d": {
      const from = startOfUtcDay(new Date(now.getTime() - 6 * MS_PER_DAY));
      return {
        backendPeriod: "week",
        fromDateIso: from.toISOString(),
        toDateIso: now.toISOString(),
      };
    }

    case "last_30d": {
      const from = startOfUtcDay(new Date(now.getTime() - 29 * MS_PER_DAY));
      return {
        backendPeriod: "month",
        fromDateIso: from.toISOString(),
        toDateIso: now.toISOString(),
      };
    }

    case "last_90d": {
      const from = startOfUtcDay(new Date(now.getTime() - 89 * MS_PER_DAY));
      return {
        backendPeriod: "last_90d",
        fromDateIso: from.toISOString(),
        toDateIso: now.toISOString(),
      };
    }

    case "this_month": {
      const from = new Date(Date.UTC(currentYear, currentMonth, 1, 0, 0, 0, 0));
      return {
        backendPeriod: "this_month",
        fromDateIso: from.toISOString(),
        toDateIso: now.toISOString(),
      };
    }

    case "this_quarter": {
      const quarterStartMonth = Math.floor(currentMonth / 3) * 3;
      const from = new Date(Date.UTC(currentYear, quarterStartMonth, 1, 0, 0, 0, 0));
      return {
        backendPeriod: "this_quarter",
        fromDateIso: from.toISOString(),
        toDateIso: now.toISOString(),
      };
    }

    case "this_year": {
      const from = new Date(Date.UTC(currentYear, 0, 1, 0, 0, 0, 0));
      return {
        backendPeriod: "this_year",
        fromDateIso: from.toISOString(),
        toDateIso: now.toISOString(),
      };
    }

    case "specific_year": {
      const year =
        typeof filters.year === "number" && Number.isInteger(filters.year)
          ? filters.year
          : currentYear;
      const from = new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0));
      const to =
        year === currentYear
          ? now
          : new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
      return {
        backendPeriod: "specific_year",
        fromDateIso: from.toISOString(),
        toDateIso: to.toISOString(),
      };
    }

    case "custom": {
      if (
        !isValidIsoDateString(filters.from_date) ||
        !isValidIsoDateString(filters.to_date) ||
        filters.from_date > filters.to_date
      ) {
        throw new ApiError(400, "Invalid custom date range");
      }
      return {
        backendPeriod: "custom",
        fromDateIso: `${filters.from_date}T00:00:00.000Z`,
        toDateIso: `${filters.to_date}T23:59:59.999Z`,
      };
    }
  }
}

export function buildAnalyticsQueryParams(
  filters: AnalyticsFilterState,
  extras?: AnalyticsChartsOptions
): URLSearchParams {
  const params = new URLSearchParams();

  if (filters.repos.length === 1) {
    params.set("repo_id", String(filters.repos[0]));
  } else if (filters.repos.length > 1) {
    params.set("repo_ids", filters.repos.join(","));
  }

  if (filters.teams.length === 1) {
    params.set("team_id", filters.teams[0]);
  } else if (filters.teams.length > 1) {
    params.set("team_ids", filters.teams.join(","));
  }

  if (filters.authors.length === 1) {
    params.set("author", filters.authors[0]);
  } else if (filters.authors.length > 1) {
    params.set("authors", filters.authors.join(","));
  }

  const resolvedRange = resolveUtcDateRange(filters);
  params.set("period", resolvedRange.backendPeriod);
  if (resolvedRange.fromDateIso) {
    params.set("from_date", resolvedRange.fromDateIso);
  }
  if (resolvedRange.toDateIso) {
    params.set("to_date", resolvedRange.toDateIso);
  }

  params.set("group_by", filters.group_by);
  params.set("tab", filters.tab);

  if (extras?.metric) {
    params.set("metric", extras.metric);
  }
  if (extras?.severities && extras.severities.length > 0) {
    params.set("severities", extras.severities.join(","));
  }
  if (extras?.aggregation) {
    params.set("aggregation", extras.aggregation);
  }

  return params;
}

function extractFastApiErrorMessage(detail: unknown, status: number): string {
  if (typeof detail === "string" && detail.trim()) {
    return detail.trim();
  }
  if (isRecord(detail) && typeof detail.message === "string" && detail.message.trim()) {
    return detail.message.trim();
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const messages = detail
      .map((entry) => {
        if (isRecord(entry) && typeof entry.msg === "string") {
          const loc = Array.isArray(entry.loc) ? entry.loc.join(".") : "";
          return loc ? `${loc}: ${entry.msg}` : entry.msg;
        }
        return null;
      })
      .filter((msg): msg is string => msg !== null);
    if (messages.length > 0) {
      return messages.join("; ");
    }
  }
  return `Request failed with status ${status}`;
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  let rawText = "";
  try {
    rawText = await res.text();
  } catch (readErr) {
    return new ApiError(
      res.status,
      `Request failed with status ${res.status}`,
      readErr
    );
  }

  if (!rawText) {
    return new ApiError(res.status, `Request failed with status ${res.status}`);
  }

  try {
    const parsed: unknown = JSON.parse(rawText);
    const detail = isRecord(parsed) && "detail" in parsed ? parsed.detail : parsed;
    return new ApiError(
      res.status,
      extractFastApiErrorMessage(detail, res.status),
      detail
    );
  } catch (parseErr) {
    return new ApiError(res.status, rawText, parseErr);
  }
}

async function requestJson<T>(
  input: string,
  signal?: AbortSignal
): Promise<T> {
  let res: Response;
  try {
    res = await authFetch(input, { signal });
  } catch (err) {
    if (isAbortError(err)) {
      throw err;
    }
    const message =
      err instanceof Error && err.message
        ? err.message
        : "Network error while contacting server";
    throw new ApiError(0, message, err);
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  try {
    return (await res.json()) as T;
  } catch (err) {
    throw new ApiError(res.status, "Invalid JSON response from server", err);
  }
}

function asChartPointArray(value: unknown): ChartPoint[] {
  return Array.isArray(value) ? (value as ChartPoint[]) : [];
}

function asRepoMetricArray(primary: unknown, secondary: unknown): RepoMetricItem[] {
  if (Array.isArray(primary)) {
    return primary as RepoMetricItem[];
  }
  if (Array.isArray(secondary)) {
    return secondary as RepoMetricItem[];
  }
  return [];
}

function asContributorArray(
  primary: unknown,
  secondary: unknown
): ContributorMetricItem[] {
  if (Array.isArray(primary)) {
    return primary as ContributorMetricItem[];
  }
  if (Array.isArray(secondary)) {
    return secondary as ContributorMetricItem[];
  }
  return [];
}

function parseFilenameFromContentDisposition(header: string | null): string | null {
  if (!header) return null;

  const utf8Match = header.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^"|"$/g, ""));
    } catch (err) {
      if (err instanceof URIError) {
        return utf8Match[1].trim().replace(/^"|"$/g, "");
      }
      throw err;
    }
  }

  const quotedMatch = header.match(/filename="([^"]+)"/i);
  if (quotedMatch?.[1]) {
    return quotedMatch[1].trim();
  }

  const plainMatch = header.match(/filename=([^;]+)/i);
  if (plainMatch?.[1]) {
    return plainMatch[1].trim();
  }

  return null;
}

export async function fetchRepositories(
  signal?: AbortSignal
): Promise<RepositoryItem[]> {
  const data = await requestJson<unknown>("/api/repositories", signal);
  if (!isRecord(data) || !Array.isArray(data.repositories)) {
    throw new ApiError(500, "Invalid repositories response from server", data);
  }
  return data.repositories as RepositoryItem[];
}

export async function fetchAnalyticsStats(
  filters: AnalyticsFilterState,
  signal?: AbortSignal
): Promise<AnalyticsStats | null> {
  const query = buildAnalyticsQueryParams(filters);
  const data = await requestJson<unknown>(
    `/api/analytics/stats?${query.toString()}`,
    signal
  );

  if (data === null || data === undefined) {
    return null;
  }

  if (!isRecord(data) || typeof data.total_prs !== "number") {
    throw new ApiError(500, "Invalid analytics stats response from server", data);
  }

  const stats = data as unknown as AnalyticsStats;
  const hasAnyActivity =
    stats.total_prs > 0 ||
    stats.total_reviews > 0 ||
    stats.bugs_caught > 0;

  return hasAnyActivity ? stats : null;
}

export async function fetchAnalyticsCharts(
  filters: AnalyticsFilterState,
  options?: AnalyticsChartsOptions,
  signal?: AbortSignal
): Promise<AnalyticsCharts> {
  const query = buildAnalyticsQueryParams(filters, options);
  const data = await requestJson<unknown>(
    `/api/analytics/charts?${query.toString()}`,
    signal
  );

  if (
    !isRecord(data) ||
    !isRecord(data.prs_reviewed) ||
    !isRecord(data.bugs_caught) ||
    !isRecord(data.avg_merge_time) ||
    !isRecord(data.top_contributors) ||
    !isRecord(data.addressed_rate) ||
    !isRecord(data.comment_ratings)
  ) {
    throw new ApiError(500, "Invalid analytics charts response from server", data);
  }

  const prsReviewed = data.prs_reviewed;
  const bugsCaught = data.bugs_caught;
  const avgMergeTime = data.avg_merge_time;
  const topContributors = data.top_contributors;
  const addressedRate = data.addressed_rate;
  const commentRatings = data.comment_ratings;

  const severityBreakdown = (
    isRecord(bugsCaught.severity_breakdown)
      ? bugsCaught.severity_breakdown
      : isRecord(bugsCaught.severity)
        ? bugsCaught.severity
        : undefined
  ) as SeverityBreakdown | undefined;

  return {
    period: typeof data.period === "string" ? data.period : filters.period,
    group_by: typeof data.group_by === "string" ? data.group_by : filters.group_by,
    prs_reviewed: {
      series: asChartPointArray(prsReviewed.series),
      breakdown: asRepoMetricArray(prsReviewed.breakdown, prsReviewed.top_repos),
      top_repos: Array.isArray(prsReviewed.top_repos)
        ? (prsReviewed.top_repos as RepoMetricItem[])
        : undefined,
      prs_with_most_comments: Array.isArray(prsReviewed.prs_with_most_comments)
        ? (prsReviewed.prs_with_most_comments as PRCommentLeaderboardItem[])
        : undefined,
      headline_value:
        typeof prsReviewed.headline_value === "number" ||
        prsReviewed.headline_value === null
          ? prsReviewed.headline_value
          : undefined,
    },
    bugs_caught: {
      series: asChartPointArray(bugsCaught.series),
      breakdown: asRepoMetricArray(bugsCaught.breakdown, bugsCaught.top_repos),
      top_repos: Array.isArray(bugsCaught.top_repos)
        ? (bugsCaught.top_repos as RepoMetricItem[])
        : undefined,
      severity_breakdown: severityBreakdown,
      severity: isRecord(bugsCaught.severity)
        ? (bugsCaught.severity as unknown as SeverityBreakdown)
        : undefined,
    },
    avg_merge_time: {
      series: asChartPointArray(avgMergeTime.series),
      breakdown: asRepoMetricArray(avgMergeTime.breakdown, avgMergeTime.top_repos),
      top_repos: Array.isArray(avgMergeTime.top_repos)
        ? (avgMergeTime.top_repos as RepoMetricItem[])
        : undefined,
      period_average:
        typeof avgMergeTime.period_average === "number" ||
        avgMergeTime.period_average === null
          ? avgMergeTime.period_average
          : undefined,
      delta_pct:
        typeof avgMergeTime.delta_pct === "string" || avgMergeTime.delta_pct === null
          ? avgMergeTime.delta_pct
          : undefined,
    },
    top_contributors: {
      series: asChartPointArray(topContributors.series),
      breakdown: asContributorArray(
        topContributors.breakdown,
        topContributors.contributors
      ),
      contributors: Array.isArray(topContributors.contributors)
        ? (topContributors.contributors as ContributorMetricItem[])
        : undefined,
    },
    addressed_rate: {
      series: asChartPointArray(addressedRate.series),
      breakdown: asRepoMetricArray(addressedRate.breakdown, addressedRate.top_repos),
      top_repos: Array.isArray(addressedRate.top_repos)
        ? (addressedRate.top_repos as RepoMetricItem[])
        : undefined,
      headline_pct:
        typeof addressedRate.headline_pct === "number" ||
        addressedRate.headline_pct === null
          ? addressedRate.headline_pct
          : undefined,
      addressed_count:
        typeof addressedRate.addressed_count === "number" ||
        addressedRate.addressed_count === null
          ? addressedRate.addressed_count
          : undefined,
      total_count:
        typeof addressedRate.total_count === "number" ||
        addressedRate.total_count === null
          ? addressedRate.total_count
          : undefined,
      delta_pts:
        typeof addressedRate.delta_pts === "string" ||
        addressedRate.delta_pts === null
          ? addressedRate.delta_pts
          : undefined,
      period_average:
        typeof addressedRate.period_average === "number" ||
        addressedRate.period_average === null
          ? addressedRate.period_average
          : undefined,
    },
    comment_ratings: commentRatings as unknown as CommentRatingsData,
  };
}

export async function fetchPullRequestAuthors(
  signal?: AbortSignal
): Promise<string[]> {
  const data = await requestJson<unknown>(
    "/api/pull-requests?state=all&page=1&limit=100",
    signal
  );

  if (!isRecord(data) || !Array.isArray(data.pull_requests)) {
    throw new ApiError(500, "Invalid pull requests response from server", data);
  }

  const authors = new Set<string>();
  for (const item of data.pull_requests) {
    if (isRecord(item) && typeof item.author === "string") {
      const trimmed = item.author.trim();
      if (trimmed) {
        authors.add(trimmed);
      }
    }
  }

  return Array.from(authors).sort((a, b) => a.localeCompare(b));
}

export async function exportAnalyticsCsv(
  filters: AnalyticsFilterState,
  signal?: AbortSignal
): Promise<void> {
  const query = buildAnalyticsQueryParams(filters);
  let res: Response;
  try {
    res = await authFetch(`/api/analytics/export?${query.toString()}`, {
      signal,
      headers: {
        Accept: "text/csv, application/json",
      },
    });
  } catch (err) {
    if (isAbortError(err)) {
      throw err;
    }
    const message =
      err instanceof Error && err.message
        ? err.message
        : "Network error while exporting CSV";
    throw new ApiError(0, message, err);
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const blob = await res.blob();
  const contentDisposition = res.headers.get("Content-Disposition");
  const filename =
    parseFilenameFromContentDisposition(contentDisposition) ??
    `analytics-${filters.period}.csv`;

  const objectUrl = window.URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  try {
    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    if (anchor.parentNode) {
      anchor.parentNode.removeChild(anchor);
    }
    window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1000);
  }
}
