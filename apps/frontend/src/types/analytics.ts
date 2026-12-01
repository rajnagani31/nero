export const ANALYTICS_PERIODS = [
  "all",
  "last_7d",
  "last_30d",
  "last_90d",
  "this_month",
  "this_quarter",
  "this_year",
  "specific_year",
  "custom",
] as const;

export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number];

export const ANALYTICS_PERIOD_LABELS: Record<AnalyticsPeriod, string> = {
  all: "All Time",
  last_7d: "Last 7 Days",
  last_30d: "Last 30 Days",
  last_90d: "Last 90 Days",
  this_month: "This Month",
  this_quarter: "This Quarter",
  this_year: "This Year",
  specific_year: "Specific Year",
  custom: "Custom Range",
} as const;

export const ANALYTICS_GRANULARITIES = ["day", "week", "month"] as const;
export type AnalyticsGranularity = (typeof ANALYTICS_GRANULARITIES)[number];

export const ANALYTICS_GRANULARITY_LABELS: Record<AnalyticsGranularity, string> = {
  day: "Day",
  week: "Week",
  month: "Month",
} as const;

export const ANALYTICS_TABS = ["pr", "bug"] as const;
export type AnalyticsTab = (typeof ANALYTICS_TABS)[number];
export type AnalyticsSubTab = AnalyticsTab;

export const KPI1_METRICS = [
  "prs_reviewed",
  "total_reviews",
  "avg_reviews_per_pr",
  "median_comments_per_pr",
  "mean_comments_per_pr",
] as const;
export type Kpi1Metric = (typeof KPI1_METRICS)[number];

export const SEVERITY_LEVELS = [
  "critical",
  "high",
  "medium",
  "low",
  "info",
] as const;
export type SeverityLevel = (typeof SEVERITY_LEVELS)[number];

export const DEFAULT_ACTIVE_SEVERITIES = [
  "critical",
  "high",
  "medium",
  "low",
] as const satisfies readonly SeverityLevel[];

export const MERGE_TIME_AGGREGATIONS = ["median", "mean"] as const;
export type MergeTimeAggregation = (typeof MERGE_TIME_AGGREGATIONS)[number];

export const DEFAULT_ANALYTICS_PERIOD: AnalyticsPeriod = "this_month";
export const DEFAULT_ANALYTICS_TAB: AnalyticsTab = "pr";

export const ANALYTICS_URL_KEYS = {
  TEAMS: "teams",
  REPOS: "repos",
  AUTHORS: "authors",
  PERIOD: "period",
  YEAR: "year",
  FROM_DATE: "from_date",
  TO_DATE: "to_date",
  GROUP_BY: "group_by",
  GROUP_BY_MANUAL: "group_by_manual",
  TAB: "tab",
} as const;

export interface AnalyticsFilterState {
  teams: string[];
  repos: number[];
  authors: string[];
  period: AnalyticsPeriod;
  year?: number;
  from_date?: string;
  to_date?: string;
  group_by: AnalyticsGranularity;
  group_by_manual: boolean;
  tab: AnalyticsTab;
}

export interface RepositoryItem {
  id: number;
  repo_id: number;
  installation_id?: number | null;
  github_account_id?: number | null;
  user_id?: number | null;
  full_name: string;
  owner?: string | null;
  default_branch?: string | null;
  is_private?: boolean;
  is_active?: boolean;
}

export interface TeamItem {
  id: string;
  name: string;
}

export interface AuthorItem {
  handle: string;
  name?: string | null;
  is_bot?: boolean;
}

export interface AnalyticsStats {
  total_prs: number;
  total_reviews: number;
  avg_merge_time_days: number;
  avg_merge_time_display: string;
  bugs_caught: number;
  bugs_caught_repos_count: number;
  prs_delta_pct: string;
  reviews_delta_pct: string;
  merge_time_delta_pct: string;
  addressed_rate_pct: number;
  avg_reviews_per_pr?: number | null;
  median_comments_per_pr?: number | null;
  mean_comments_per_pr?: number | null;
  avg_reviews_delta_pct?: string | null;
  median_comments_delta_pct?: string | null;
  mean_comments_delta_pct?: string | null;
  bugs_delta_pct?: string | null;
  addressed_rate_delta_pct?: string | null;
  is_small_sample?: boolean;
}

export interface ChartPoint {
  date: string;
  label: string;
  value: number | null;
  critical?: number;
  high?: number;
  medium?: number;
  low?: number;
  info?: number;
}

export interface RepoMetricItem {
  repo_name: string;
  value: number;
  unit?: string;
}

export interface PRCommentLeaderboardItem {
  pr_number: number;
  title: string;
  repo_name: string;
  comment_count: number;
  url?: string;
}

export interface ContributorMetricItem {
  name: string;
  handle: string;
  merged_prs: number;
}

export interface SeverityBreakdown {
  critical: number;
  high: number;
  medium: number;
  low: number;
  info?: number;
}

export interface CommentRatingItem {
  id: number;
  title: string;
  file_path: string;
  upvotes: number;
  downvotes?: number;
  repo_name?: string;
  pr_number?: number;
}

export interface CommentRatingsData {
  upvotes: number;
  downvotes: number;
  most_upvoted_comments?: CommentRatingItem[];
}

export interface AnalyticsCharts {
  period: string;
  group_by: string;
  prs_reviewed: {
    series: ChartPoint[];
    breakdown: RepoMetricItem[];
    top_repos?: RepoMetricItem[];
    prs_with_most_comments?: PRCommentLeaderboardItem[];
    headline_value?: number | null;
  };
  bugs_caught: {
    series: ChartPoint[];
    breakdown: RepoMetricItem[];
    top_repos?: RepoMetricItem[];
    severity_breakdown?: SeverityBreakdown;
    severity?: SeverityBreakdown;
  };
  avg_merge_time: {
    series: ChartPoint[];
    breakdown: RepoMetricItem[];
    top_repos?: RepoMetricItem[];
    period_average?: number | null;
    delta_pct?: string | null;
  };
  top_contributors: {
    series: ChartPoint[];
    breakdown: ContributorMetricItem[];
    contributors?: ContributorMetricItem[];
  };
  addressed_rate: {
    series: ChartPoint[];
    breakdown: RepoMetricItem[];
    top_repos?: RepoMetricItem[];
    headline_pct?: number | null;
    addressed_count?: number | null;
    total_count?: number | null;
    delta_pts?: string | null;
    period_average?: number | null;
  };
  comment_ratings: CommentRatingsData;
}

export type AnalyticsChartsData = AnalyticsCharts;

export interface AnalyticsChartsOptions {
  metric?: Kpi1Metric;
  severities?: SeverityLevel[];
  aggregation?: MergeTimeAggregation;
}
