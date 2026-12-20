import React, { useMemo } from "react";
import {
  ExternalLink,
  FolderGit2,
  Loader2,
  User,
  Users,
  X,
} from "lucide-react";
import { MultiSelectFilterPopover } from "@/components/ui/filters/MultiSelectFilterPopover";
import { TimeframePopover } from "@/components/ui/filters/TimeframePopover";
import { InfoTooltip } from "@/features/dashboard/components/InfoTooltip";
import {
  AnalyticsFilterState,
  AnalyticsGranularity,
  AnalyticsPeriod,
  AuthorItem,
  RepositoryItem,
  TeamItem,
} from "@/types/analytics";
import { cn } from "@/utils/cn";

export interface GlobalScopeToolbarProps {
  filters: AnalyticsFilterState;
  teams: TeamItem[];
  repositories: RepositoryItem[];
  repositoriesLoading: boolean;
  repositoriesError: Error | null;
  onRetryRepositories: () => void;
  authors: AuthorItem[];
  authorsLoading: boolean;
  authorsError: Error | null;
  onRetryAuthors: () => void;
  customRangeError: string | null;
  yearError: string | null;
  hasActiveFilters: boolean;
  onTeamsChange: (teams: string[]) => void;
  onReposChange: (repos: number[]) => void;
  onAuthorsChange: (authors: string[]) => void;
  onPeriodChange: (period: AnalyticsPeriod) => void;
  onYearChange: (year: number) => void;
  onCustomRangeChange: (fromDate: string, toDate: string) => void;
  onGranularityChange: (granularity: AnalyticsGranularity) => void;
  onClearFilters: () => void;
  onExport: () => void;
  isExporting?: boolean;
  className?: string;
}

export const GlobalScopeToolbar: React.FC<GlobalScopeToolbarProps> = ({
  filters,
  teams,
  repositories,
  repositoriesLoading,
  repositoriesError,
  onRetryRepositories,
  authors,
  authorsLoading,
  authorsError,
  onRetryAuthors,
  customRangeError,
  yearError,
  hasActiveFilters,
  onTeamsChange,
  onReposChange,
  onAuthorsChange,
  onPeriodChange,
  onYearChange,
  onCustomRangeChange,
  onGranularityChange,
  onClearFilters,
  onExport,
  isExporting = false,
  className,
}) => {
  const teamOptions = useMemo(
    () => teams.map((team) => ({ value: team.id, label: team.name })),
    [teams]
  );

  const repoOptions = useMemo(
    () =>
      repositories.map((repo) => ({
        value: repo.id,
        label: repo.full_name,
      })),
    [repositories]
  );

  const authorOptions = useMemo(
    () =>
      authors.map((author) => ({
        value: author.handle,
        label: `@${author.handle}`,
        badge: author.is_bot ? "bot" : undefined,
      })),
    [authors]
  );

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2 text-sm",
        className
      )}
    >
      <MultiSelectFilterPopover<string>
        sectionTitle="Teams"
        allLabel="All teams"
        pluralNoun="teams"
        emptyMessage="No teams configured"
        options={teamOptions}
        selected={filters.teams}
        onChange={onTeamsChange}
        triggerIcon={<Users className="h-3.5 w-3.5" aria-hidden="true" />}
        widthClass="w-60"
        triggerTestId="teams-filter-trigger"
      />

      <MultiSelectFilterPopover<number>
        sectionTitle="Repositories"
        allLabel="All repositories"
        pluralNoun="repositories"
        emptyMessage="No repositories connected"
        options={repoOptions}
        selected={filters.repos}
        onChange={onReposChange}
        triggerIcon={<FolderGit2 className="h-3.5 w-3.5" aria-hidden="true" />}
        searchable
        searchPlaceholder="Search repositories..."
        searchEmptyMessage="No matching repositories"
        loading={repositoriesLoading}
        error={repositoriesError}
        onRetry={onRetryRepositories}
        widthClass="w-72"
        triggerTestId="repos-filter-trigger"
      />

      <MultiSelectFilterPopover<string>
        sectionTitle="Authors"
        allLabel="All authors"
        pluralNoun="authors"
        emptyMessage="No authors found"
        options={authorOptions}
        selected={filters.authors}
        onChange={onAuthorsChange}
        triggerIcon={<User className="h-3.5 w-3.5" aria-hidden="true" />}
        searchable
        searchPlaceholder="Search authors..."
        searchEmptyMessage="No matching authors"
        loading={authorsLoading}
        error={authorsError}
        onRetry={onRetryAuthors}
        widthClass="w-64"
        triggerTestId="authors-filter-trigger"
      />

      <TimeframePopover
        period={filters.period}
        year={filters.year}
        fromDate={filters.from_date}
        toDate={filters.to_date}
        granularity={filters.group_by}
        granularityManual={filters.group_by_manual}
        customRangeError={customRangeError}
        yearError={yearError}
        onPeriodChange={onPeriodChange}
        onYearChange={onYearChange}
        onCustomRangeChange={onCustomRangeChange}
        onGranularityChange={onGranularityChange}
      />

      {hasActiveFilters ? (
        <button
          type="button"
          onClick={onClearFilters}
          className="inline-flex items-center gap-1 h-9 px-2.5 rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-surface-2)] text-xs font-medium text-[var(--greptile-text-muted)] hover:text-[var(--greptile-text-primary)] hover:border-[var(--greptile-text-muted)] transition-colors cursor-pointer"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Clear filters</span>
        </button>
      ) : null}

      <InfoTooltip
        text="Global filters apply simultaneously across the summary box and all six KPI panels. Granularity adapts automatically to the selected timeframe until overridden."
        label="Global filter behavior"
        align="right"
      />

      <button
        type="button"
        onClick={onExport}
        disabled={isExporting}
        data-testid="export-csv-button"
        className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-none border border-[var(--greptile-border)] bg-[#FFFFFF] text-[#000000] font-semibold text-xs hover:bg-[#E5E5E5] transition-colors disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--greptile-text-primary)]"
      >
        {isExporting ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#000000]" aria-hidden="true" />
        ) : (
          <ExternalLink className="h-3.5 w-3.5 text-[#000000]" aria-hidden="true" />
        )}
        <span>Export</span>
      </button>
    </div>
  );
};
