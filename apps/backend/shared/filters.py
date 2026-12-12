from datetime import datetime, timedelta, timezone
from typing import Optional
from pydantic import BaseModel, Field


def _parse_csv_strings(raw: Optional[str]) -> list[str]:
    if not raw:
        return []
    seen: list[str] = []
    for part in raw.split(","):
        trimmed = part.strip()
        if trimmed and trimmed.lower() != "all" and trimmed not in seen:
            seen.append(trimmed)
    return seen


class BaseWorkspaceFilter(BaseModel):
    """
    Reusable workspace scope filter (Level 1).
    Supports single and multi-select parameters with 'all' resolution.
    """

    repo_id: Optional[int] = Field(None, description="Filter by single repository ID")
    repo_ids: Optional[str] = Field(
        None, description="Comma-separated repository IDs, or 'all'"
    )
    team_id: Optional[str] = Field(None, description="Filter by single team identifier")
    team_ids: Optional[str] = Field(
        None, description="Comma-separated team identifiers, or 'all'"
    )
    author: Optional[str] = Field(None, description="Filter by single author username")
    authors: Optional[str] = Field(
        None, description="Comma-separated author usernames, or 'all'"
    )
    period: Optional[str] = Field(
        "month",
        description=(
            "Time period shortcut: all | week | last_7d | month | last_30d | "
            "last_month | last_90d | this_month | this_quarter | this_year | "
            "specific_year | custom"
        ),
    )
    year: Optional[int] = Field(
        None, description="Calendar year when period='specific_year'"
    )
    from_date: Optional[datetime] = Field(None, description="Explicit start datetime (UTC)")
    to_date: Optional[datetime] = Field(None, description="Explicit end datetime (UTC)")

    @property
    def resolved_repo_ids(self) -> list[int]:
        """Return deduplicated repository IDs, or empty list for 'all'."""
        ids: list[int] = []
        if self.repo_id is not None:
            ids.append(self.repo_id)
        for token in _parse_csv_strings(self.repo_ids):
            try:
                parsed = int(token)
            except ValueError as exc:
                raise ValueError(f"Invalid repository ID in repo_ids: '{token}'") from exc
            if parsed <= 0:
                raise ValueError(f"Repository ID must be positive, got: {parsed}")
            if parsed not in ids:
                ids.append(parsed)
        return ids

    @property
    def resolved_team_ids(self) -> list[str]:
        """Return deduplicated team IDs, or empty list for 'all'."""
        ids: list[str] = []
        if self.team_id and self.team_id.strip().lower() != "all":
            ids.append(self.team_id.strip())
        for token in _parse_csv_strings(self.team_ids):
            if token not in ids:
                ids.append(token)
        return ids

    @property
    def resolved_authors(self) -> list[str]:
        """Return deduplicated author handles, or empty list for 'all'."""
        handles: list[str] = []
        if self.author and self.author.strip().lower() != "all":
            handles.append(self.author.strip())
        for token in _parse_csv_strings(self.authors):
            if token not in handles:
                handles.append(token)
        return handles

    def resolve_date_range(
        self, now: Optional[datetime] = None
    ) -> tuple[Optional[datetime], Optional[datetime]]:
        """
        Compute concrete (start_datetime, end_datetime) in UTC based on explicit dates
        or period shortcut.
        """
        current = now or datetime.now(timezone.utc)
        if self.from_date or self.to_date:
            from_dt = (
                self.from_date.replace(tzinfo=timezone.utc)
                if self.from_date and self.from_date.tzinfo is None
                else self.from_date
            )
            to_dt = (
                self.to_date.replace(tzinfo=timezone.utc)
                if self.to_date and self.to_date.tzinfo is None
                else self.to_date
            )
            if from_dt and to_dt and from_dt > to_dt:
                raise ValueError("from_date must not be after to_date")
            return from_dt, to_dt

        period = (self.period or "month").lower()
        if period == "all":
            return None, None
        if period in ("week", "last_7d"):
            return current - timedelta(days=7), current
        if period in ("month", "last_30d"):
            return current - timedelta(days=30), current
        if period == "last_month":
            return current - timedelta(days=60), current - timedelta(days=30)
        if period == "last_90d":
            return current - timedelta(days=90), current
        if period == "this_month":
            start = datetime(current.year, current.month, 1, tzinfo=timezone.utc)
            return start, current
        if period == "this_quarter":
            quarter_start_month = ((current.month - 1) // 3) * 3 + 1
            start = datetime(current.year, quarter_start_month, 1, tzinfo=timezone.utc)
            return start, current
        if period == "this_year":
            start = datetime(current.year, 1, 1, tzinfo=timezone.utc)
            return start, current
        if period == "specific_year":
            target_year = self.year or current.year
            if target_year < 1970 or target_year > 2100:
                raise ValueError(f"Unsupported year filter: {target_year}")
            start = datetime(target_year, 1, 1, tzinfo=timezone.utc)
            end = (
                current
                if target_year == current.year
                else datetime(target_year, 12, 31, 23, 59, 59, 999999, tzinfo=timezone.utc)
            )
            return start, end
        if period == "custom":
            raise ValueError("Custom period requires from_date and/or to_date")

        raise ValueError(f"Unsupported period filter: '{self.period}'")
