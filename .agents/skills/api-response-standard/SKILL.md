---
name: api-response-standard
description: >-
  Enforces a single, consistent JSON API response envelope across all FastAPI backend services, agents, and React frontend clients (success, error, and pagination formats). Use whenever creating, refactoring, or migrating API endpoints, schemas, exception handlers, or frontend API services.
---

# Unified API Response Standard

Every JSON HTTP endpoint across all backend modules and agents MUST return the same response envelope, and every frontend API client MUST unwrap it consistently.

---

## 1. Canonical Response Formats

### Success (Single Resource / Object)
```json
{
  "success": true,
  "message": "Resource fetched successfully",
  "data": {
    "id": 101,
    "name": "Raj"
  },
  "error": null,
  "meta": null
}
```
*(Optional fields like `error` may be `null` or omitted on success; `meta` carries `request_id` when request tracing middleware is enabled.)*

### Pagination (List Endpoints)
```json
{
  "success": true,
  "message": "Items fetched successfully",
  "data": [
    { "id": 101, "name": "Raj" }
  ],
  "error": null,
  "meta": {
    "pagination": {
      "page": 1,
      "page_size": 10,
      "total": 100,
      "total_pages": 10
    }
  }
}
```

### Error (Domain, Validation, Auth, or Server Errors)
```json
{
  "success": false,
  "message": "User not found",
  "data": null,
  "error": {
    "code": "USER_NOT_FOUND",
    "details": null
  },
  "meta": {
    "request_id": "req_123"
  }
}
```

---

## 2. Endpoints Excluded from the JSON Envelope

Do **not** wrap non-JSON responses:
- File / CSV downloads (e.g., `GET /api/analytics/export` returning `text/csv`)
- Server-Sent Events (SSE) / streaming chat endpoints
- OAuth HTTP redirects (`RedirectResponse`)

---

## 3. Backend Implementation Pattern (FastAPI + Pydantic)

1. **Shared Envelope Models (`apps/backend/shared/responses.py`)**:
   - `PaginationMeta`: `page: int`, `page_size: int`, `total: int`, `total_pages: int`
   - `ResponseMeta`: `request_id: str | None = None`, `pagination: PaginationMeta | None = None`
   - `ErrorDetail`: `code: str`, `details: Any = None`
   - `ApiResponse(BaseModel, Generic[T])`:
     - `success: bool`
     - `message: str`
     - `data: T | None = None`
     - `error: ErrorDetail | None = None`
     - `meta: ResponseMeta | None = None`
   - Helper constructors: `success_response(data, message, meta=None)` and `paginated_response(data, page, page_size, total, message)`.

2. **Global Exception Handlers (`apps/backend/shared/exception_handlers.py`)**:
   - Generate a per-request `request_id` via middleware (`contextvars`).
   - Register handlers on FastAPI `app` for:
     - Domain exceptions (e.g., `AnalyticsError`) -> `exc.status_code`, `error.code = exc.error_code`
     - `HTTPException` -> `exc.status_code`, structured `error.code` + `message`
     - `RequestValidationError` -> `422`, `error.code = "VALIDATION_ERROR"`, `error.details = exc.errors()`
     - Unhandled `Exception` -> `500`, `error.code = "INTERNAL_SERVER_ERROR"` (log full traceback, never leak internals)

3. **Router Rule**:
   - Declare `response_model=ApiResponse[<YourPydanticModel>]` on every JSON route so OpenAPI stays strongly typed.
   - Never return raw untyped `dict`s (`{"status": "success", ...}` or `{"repositories": [...]}`).

---

## 4. Frontend Implementation Pattern (TypeScript)

1. **Shared Types & Unwrapper (`apps/frontend/src/utils/apiResponse.ts`)**:
   - Define `ApiEnvelope<T>`, `ApiErrorDetail`, `ApiPaginationMeta`, `ApiResponseMeta`.
   - In the shared `requestJson<T>()` helper:
     - Verify `json.success === true`; return `json.data as T` (or `{ data, pagination }` for paginated calls).
     - When `json.success === false`, throw `ApiError(res.status, json.message, json.error)`.
2. **No Per-Service Custom Parsers**:
   - All service files (`analyticsApi.ts`, `pullRequestApi.ts`, etc.) must use the shared unwrapper instead of ad-hoc response checks.

---

## 5. Verification Checklist

- [ ] Every JSON route uses `response_model=ApiResponse[...]`
- [ ] List endpoints return `data: [...]` + `meta.pagination` (`page`, `page_size`, `total`, `total_pages`)
- [ ] All error paths return `success: false`, `message`, `error: { code, details }`, `meta: { request_id }`
- [ ] Frontend clients unwrap `data` and `meta.pagination` via one shared helper
