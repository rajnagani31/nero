import pytest
from unittest.mock import MagicMock
from fastapi.testclient import TestClient
from fastapi import FastAPI

from apps.backend.agents.pr_reviewer_agent.apps.analytics.core.exceptions import (
    InvalidAnalyticsFilterError,
)
from apps.backend.agents.pr_reviewer_agent.apps.analytics.router import (
    router as analytics_router,
    get_analytics_service,
)
from apps.backend.agents.pr_reviewer_agent.apps.analytics.schema import (
    AddressedRatePanelData,
    AnalyticsChartsResponse,
    AnalyticsStatsResponse,
    AvgMergeTimePanelData,
    BugsCaughtPanelData,
    CommentRatingsData,
    PRsReviewedPanelData,
    TopContributorsPanelData,
)
from apps.backend.shared.auth import get_current_user_from_token, UserPrincipal

app = FastAPI()
app.include_router(analytics_router, prefix="/api")


def mock_get_current_user():
    return UserPrincipal(
        id=1,
        email="test@example.com",
        name="Test User",
        is_authenticated=True,
    )


app.dependency_overrides[get_current_user_from_token] = mock_get_current_user


@pytest.fixture
def client():
    return TestClient(app)


def test_get_analytics_stats(client):
    mock_service = MagicMock()
    mock_service.get_stats.return_value = AnalyticsStatsResponse(
        total_prs=2,
        total_reviews=5,
        avg_merge_time_days=11.6,
        avg_merge_time_display="11.6d",
        bugs_caught=17,
        bugs_caught_repos_count=2,
    )
    app.dependency_overrides[get_analytics_service] = lambda: mock_service

    response = client.get("/api/analytics/stats?period=month&repo_ids=1,2&authors=raj")
    assert response.status_code == 200
    data = response.json()
    assert data["total_prs"] == 2
    assert data["total_reviews"] == 5
    assert data["avg_merge_time_display"] == "11.6d"
    assert data["bugs_caught"] == 17


def test_get_analytics_stats_empty_returns_null(client):
    mock_service = MagicMock()
    mock_service.get_stats.return_value = None
    app.dependency_overrides[get_analytics_service] = lambda: mock_service

    response = client.get("/api/analytics/stats?period=month")
    assert response.status_code == 200
    assert response.json() is None


def test_get_analytics_stats_typed_filter_error(client):
    mock_service = MagicMock()
    mock_service.get_stats.side_effect = InvalidAnalyticsFilterError("Invalid repository ID")
    app.dependency_overrides[get_analytics_service] = lambda: mock_service

    response = client.get("/api/analytics/stats?repo_ids=bad")
    assert response.status_code == 400
    detail = response.json()["detail"]
    assert detail["error_code"] == "INVALID_ANALYTICS_FILTER"
    assert "Invalid repository ID" in detail["message"]


def test_get_analytics_charts(client):
    mock_service = MagicMock()
    mock_service.get_charts.return_value = AnalyticsChartsResponse(
        period="month",
        group_by="day",
        prs_reviewed=PRsReviewedPanelData(),
        bugs_caught=BugsCaughtPanelData(),
        avg_merge_time=AvgMergeTimePanelData(),
        top_contributors=TopContributorsPanelData(),
        addressed_rate=AddressedRatePanelData(),
        comment_ratings=CommentRatingsData(),
    )
    app.dependency_overrides[get_analytics_service] = lambda: mock_service

    response = client.get("/api/analytics/charts?period=month&group_by=day")
    assert response.status_code == 200
    data = response.json()
    assert data["period"] == "month"
    assert "prs_reviewed" in data
    assert "bugs_caught" in data


def test_export_analytics_csv(client):
    mock_service = MagicMock()
    mock_service.generate_csv_export.return_value = "PR ID,PR Number,Title\n1,10,Fix bug\n"
    app.dependency_overrides[get_analytics_service] = lambda: mock_service

    response = client.get("/api/analytics/export?period=month")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert "attachment; filename=analytics.csv" in response.headers["content-disposition"]
    assert "PR ID,PR Number,Title" in response.text


def test_openapi_documents_global_filter_params(client):
    schema = client.get("/openapi.json").json()
    stats_params = {
        p["name"] for p in schema["paths"]["/api/analytics/stats"]["get"]["parameters"]
    }
    assert {"repo_ids", "team_ids", "authors", "period", "group_by"}.issubset(stats_params)
