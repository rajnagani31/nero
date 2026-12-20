from typing import Any
from .filters import BaseWorkspaceFilter


def apply_workspace_scope(
    query: Any,
    model: Any,
    filters: BaseWorkspaceFilter,
    date_field: str = "created_at",
    repo_field: str = "repo_id",
    author_field: str = "author",
    team_field: str = "team_id",
) -> Any:
    """
    Applies Level 1 workspace scope filters (repositories, teams, authors, date range)
    to a SQLAlchemy query in a composable, safe way.
    """
    # 1. Repository filter (single or multi-select; empty = All)
    repo_ids = filters.resolved_repo_ids
    if repo_ids and hasattr(model, repo_field):
        col = getattr(model, repo_field)
        query = query.filter(col == repo_ids[0] if len(repo_ids) == 1 else col.in_(repo_ids))

    # 2. Team filter (empty = All)
    team_ids = filters.resolved_team_ids
    if team_ids and hasattr(model, team_field):
        col = getattr(model, team_field)
        query = query.filter(col == team_ids[0] if len(team_ids) == 1 else col.in_(team_ids))

    # 3. Author filter (single or multi-select; empty = All)
    authors = filters.resolved_authors
    if authors and hasattr(model, author_field):
        col = getattr(model, author_field)
        query = query.filter(col == authors[0] if len(authors) == 1 else col.in_(authors))

    # 4. Date range filter
    start_dt, end_dt = filters.resolve_date_range()
    if start_dt is not None and hasattr(model, date_field):
        query = query.filter(getattr(model, date_field) >= start_dt)
    if end_dt is not None and hasattr(model, date_field):
        query = query.filter(getattr(model, date_field) <= end_dt)

    return query
