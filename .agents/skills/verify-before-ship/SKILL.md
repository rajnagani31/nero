---
name: verify-before-ship
description: >-
  Hard-enforced pre-ship validation gate. Runs all relevant tests, verifies changes against the Linear ticket, cross-checks Backend API responses against Frontend UI contracts (response structure, data mapping, key mismatches), and either produces a gap report for user guidance or ships cleanly via ship-and-sync-linear without generating a report.
---

# Verify Before Ship (Hard Validation Gate)

Use this skill before committing or pushing any ticket. It enforces end-to-end verification across tests, Linear requirements, and Backend <-> Frontend UI contracts.

---

## Step 1: Run Automated Tests & Builds

1. **Backend tests**:
   ```powershell
   .\.venv\Scripts\python.exe -m pytest <relevant-test-files> -v
   ```
   Record exact pass/fail/skip counts. If any test fails or cannot run, mark Step 1 as **FAILED**.
2. **Frontend checks** (when API contracts, types, or UI files are touched):
   ```powershell
   Set-Location apps\frontend; npm run typecheck; npm run build
   ```
   Confirm exit code `0`.

---

## Step 2: Verify Linear Ticket Requirements

1. Fetch the target Linear ticket via `get_issue`.
2. Check every `[ ]` / `[X]` requirement against the actual codebase and test output.
3. Flag any unimplemented requirement, partial implementation, or untested behavior.

---

## Step 3: Cross-Check Backend <-> Frontend UI Contract

Inspect the Backend schemas/routers and compare directly against Frontend TypeScript types and API services (for Analytics: `apps/backend/.../analytics/schema/` & `router/` vs. `apps/frontend/src/types/analytics.ts` & `apps/frontend/src/services/analyticsApi.ts`):

1. **Routes & Methods**: Exact URL path and HTTP method match.
2. **Query Parameters**: Parameter names, comma-separated multi-select formats (`repo_ids`, `team_ids`, `authors`, `severities`), enum values (`period`, `group_by`, `metric`, `aggregation`), and `"all"` resolution match.
3. **Response Structure & Keys**: Exact JSON keys (`snake_case`), nested object shapes, and array item fields match — zero key mismatches or missing required fields.
4. **Data Mapping & Edge Cases**:
   - Empty chart buckets / gaps map to `null` (`None` in Python), not synthetic `0`.
   - Nullable fields, units, and error payloads (`detail.error_code`, `detail.message`) align with frontend error parsers.

---

## Step 4: Decision Gate (Report vs. Direct Ship)

### Case A: Any Failure, Unrun Test, or Mismatch Found
1. **STOP** — do **NOT** commit or push.
2. Generate a concise **Verification Report** for the user covering:
   - Failing or unrun test cases (with exact error output)
   - Unmet Linear checklist items
   - Backend <-> Frontend UI structure, key, or data-mapping mismatches
3. Wait for the user's decision:
   - **If the user says "okay / no problem, push code"**:
     Proceed directly to **`ship-and-sync-linear`** without re-verifying.
   - **If the user asks to fix the issues**:
     Fix the reported issues, **re-run Steps 1–3 from scratch**, and once everything passes cleanly, proceed directly to **`ship-and-sync-linear`** **without generating any report**.

### Case B: All Checks Pass Cleanly
- Do **NOT** generate a gap report.
- Proceed directly to **`ship-and-sync-linear`** (or wait for the user's explicit commit/push instruction if ticket-by-ticket approval is required).
